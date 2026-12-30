import 'dart:async';
import 'dart:convert';

import 'package:dartssh2/dartssh2.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../i18n/i18n.dart';
import '../models/server_profile.dart';

enum HostVerifyKind { unknown, mismatch }

class HostVerifyRequest {
  const HostVerifyRequest({
    required this.host,
    required this.port,
    required this.fingerprint,
    required this.kind,
    this.expectedFingerprint,
  });

  final String host;
  final int port;
  final String fingerprint;
  final HostVerifyKind kind;
  final String? expectedFingerprint;
}

/// Bilinen sunucu parmak izlerini (known_hosts) cihazda saklar. Masaüstü ile aynı
/// anahtar biçimi: `host:port` (küçük harf) → `SHA256:...`.
class KnownHostsStore {
  KnownHostsStore._();
  static final KnownHostsStore instance = KnownHostsStore._();

  static const _prefsKey = 'known_hosts_v1';

  static String keyFor(String host, int port) => '${host.trim().toLowerCase()}:$port';

  Future<Map<String, String>> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_prefsKey);
    if (raw == null) return {};
    try {
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      return decoded.map((k, v) => MapEntry(k, v as String));
    } catch (_) {
      return {};
    }
  }

  Future<String?> get(String host, int port) async => (await _load())[keyFor(host, port)];

  Future<void> save(String host, int port, String fingerprint) async {
    final all = await _load();
    all[keyFor(host, port)] = fingerprint;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefsKey, jsonEncode(all));
  }

  Future<void> remove(String host, int port) async {
    final all = await _load();
    if (all.remove(keyFor(host, port)) == null) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefsKey, jsonEncode(all));
  }
}

/// Parmak izi onayı için kullanıcıya soru soran işleyici. [TerminalSshApp] kurar.
typedef HostVerifyPrompt = Future<bool> Function(HostVerifyRequest request);

class SshConnectException implements Exception {
  SshConnectException(this.message, {this.passwordMayHelp = false});
  final String message;

  /// Parolasız deneme reddedildi; parola girilirse bağlantı mümkün olabilir.
  final bool passwordMayHelp;

  @override
  String toString() => message;
}

/// SSH, SFTP ve sunucu operasyonları için ortak bağlantı üreticisi:
/// parola / özel anahtar kimlik doğrulaması ve host parmak izi doğrulaması.
class SshConnector {
  SshConnector._();

  static HostVerifyPrompt? hostVerifyPrompt;

  /// [wrapSocket] ile soket araya girilerek sarılabilir (ör. akış denetimi).
  static Future<SSHClient> connect(
    ServerProfile profile, {
    SSHSocket Function(SSHSocket socket)? wrapSocket,
  }) async {
    final isKey = profile.authType == 'privateKey';
    List<SSHKeyPair>? identities;

    if (isKey) {
      final pem = profile.privateKey;
      if (pem == null || pem.trim().isEmpty) {
        throw SshConnectException(tr('Bu profil için kayıtlı özel anahtar yok.'));
      }
      try {
        identities = SSHKeyPair.fromPem(pem, profile.passphrase);
      } catch (_) {
        throw SshConnectException(
          SSHKeyPair.isEncryptedPem(pem)
              ? tr('Özel anahtar çözülemedi. Parola (passphrase) yanlış olabilir.')
              : tr('Özel anahtar okunamadı.'),
        );
      }
    }

    // Parola boşsa parolasız bağlanılır (VPN / güvenilir ağ): istemci önce SSH `none`
    // yöntemini dener; reddedilirse kullanıcıdan parola istenir.
    final passwordless = !isKey && (profile.password ?? '').isEmpty;

    final socket = await SSHSocket.connect(
      profile.host,
      profile.port,
      timeout: const Duration(seconds: 15),
    );

    String? rejectReason;

    final client = SSHClient(
      wrapSocket?.call(socket) ?? socket,
      username: profile.username,
      identities: identities,
      onPasswordRequest: isKey || passwordless ? null : () => profile.password ?? '',
      onVerifyHostKey: (type, fingerprintBytes) async {
        final fingerprint = utf8.decode(fingerprintBytes);
        final known = await KnownHostsStore.instance.get(profile.host, profile.port);
        final prompt = hostVerifyPrompt;

        if (known != null) {
          if (known == fingerprint) return true;
          rejectReason = tr('Sunucu parmak izi kayıtlı olandan farklı. Bağlantı engellendi.');
          await prompt?.call(HostVerifyRequest(
            host: profile.host,
            port: profile.port,
            fingerprint: fingerprint,
            kind: HostVerifyKind.mismatch,
            expectedFingerprint: known,
          ));
          return false;
        }

        // Onay arayüzü yoksa (ör. arka plan) bilinmeyen sunucuya bağlanılmaz.
        final approved = prompt == null
            ? false
            : await prompt(HostVerifyRequest(
                host: profile.host,
                port: profile.port,
                fingerprint: fingerprint,
                kind: HostVerifyKind.unknown,
              ));

        if (!approved) {
          rejectReason = tr('Sunucu parmak izi reddedildi.');
          return false;
        }

        await KnownHostsStore.instance.save(profile.host, profile.port, fingerprint);
        return true;
      },
    );

    try {
      await client.authenticated;
    } catch (error) {
      client.close();
      if (rejectReason != null) throw SshConnectException(rejectReason!);
      if (error is SSHAuthFailError && passwordless) {
        throw SshConnectException(
          tr('Parolasız kimlik doğrulama başarısız. Sunucu parola istiyor olabilir; parola girerek tekrar deneyin.'),
          passwordMayHelp: true,
        );
      }
      if (error is SSHAuthFailError) {
        throw SshConnectException(tr('Kimlik doğrulama başarısız. Kullanıcı adı veya parolayı kontrol edin.'));
      }
      rethrow;
    }

    return client;
  }
}

/// Parmak izi onay/uyarı diyaloğu.
Future<bool> showHostVerifyDialog(BuildContext context, HostVerifyRequest request) async {
  final mismatch = request.kind == HostVerifyKind.mismatch;

  final result = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (context) => AlertDialog(
      title: Text(mismatch ? tr('Sunucu parmak izi değişti') : tr('Bilinmeyen sunucu')),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              mismatch
                  ? tr('Bu sunucunun parmak izi daha önce kaydedilenden farklı. Ortadaki bir saldırgan olabilir; bağlantı engellendi.')
                  : tr('Bu sunucuya ilk kez bağlanıyorsunuz. Parmak izini doğrulayıp güveniyorsanız devam edin.'),
            ),
            const SizedBox(height: 12),
            Text(tr('Sunucu'), style: TextStyle(fontWeight: FontWeight.w600)),
            SelectableText('${request.host}:${request.port}', style: const TextStyle(fontFamily: 'monospace')),
            const SizedBox(height: 8),
            Text(tr('Parmak izi'), style: TextStyle(fontWeight: FontWeight.w600)),
            SelectableText(request.fingerprint, style: const TextStyle(fontFamily: 'monospace')),
            if (mismatch && request.expectedFingerprint != null) ...[
              const SizedBox(height: 8),
              Text(tr('Kayıtlı parmak izi'), style: TextStyle(fontWeight: FontWeight.w600)),
              SelectableText(request.expectedFingerprint!, style: const TextStyle(fontFamily: 'monospace')),
            ],
          ],
        ),
      ),
      actions: mismatch
          ? [TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Kapat')))]
          : [
              TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Reddet'))),
              FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Güven ve bağlan'))),
            ],
    ),
  );

  return result ?? false;
}
