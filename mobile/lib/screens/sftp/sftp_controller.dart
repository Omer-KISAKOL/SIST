import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../../i18n/i18n.dart';
import '../../models/server_profile.dart';
import '../../services/sftp_service.dart';
import 'sftp_utils.dart';

enum SftpPhase { connecting, ready, failed }

/// Yükleme için seçilen yerel dosya.
class SftpUploadItem {
  const SftpUploadItem({required this.name, required this.size, required this.open});

  final String name;
  final int size;
  final Stream<List<int>> Function() open;
}

/// İlerleme çubuğunun gösterdiği aktarım durumu.
class SftpTransferInfo {
  const SftpTransferInfo({
    required this.title,
    required this.currentName,
    required this.index,
    required this.count,
    required this.doneBytes,
    required this.totalBytes,
  });

  final String title;
  final String currentName;
  final int index;
  final int count;
  final int doneBytes;
  final int totalBytes;

  double? get fraction => totalBytes > 0 ? (doneBytes / totalBytes).clamp(0.0, 1.0) : null;
}

class SftpDownloadResult {
  const SftpDownloadResult({required this.paths, required this.failures});

  final List<String> paths;
  final List<String> failures;
}

/// SFTP ekranının durumu: bağlantı, gezinme, seçim, sıralama ve işlemler.
class SftpController extends ChangeNotifier {
  SftpController(this.profile);

  final ServerProfile profile;

  /// Kullanıcıya kısa bildirim göstermek için ekran tarafından bağlanır.
  void Function(String message, {bool error})? onMessage;

  SftpPhase phase = SftpPhase.connecting;
  String? connectError;

  SftpService? _service;
  bool _disposed = false;

  String path = '/';
  bool loading = false;
  String? listError;
  bool _hasListed = false;
  int _loadToken = 0;

  List<SftpEntry> _entries = const [];
  List<SftpEntry>? _visibleCache;

  SftpSort _sort = SftpSort.initial;
  bool _showHidden = false;

  final Set<String> _selected = <String>{};

  final List<String> _history = [];
  int _historyIndex = -1;

  bool busy = false;
  String? busyLabel;

  /// Süren işlem yarıda durdurulabiliyor mu (ör. klasör silme).
  bool busyCancellable = false;
  final ValueNotifier<SftpTransferInfo?> transfer = ValueNotifier(null);
  SftpCancelToken? _activeCancel;

  SftpService get service => _service!;
  SftpSort get sort => _sort;
  bool get showHidden => _showHidden;
  bool get canGoBack => _historyIndex > 0;
  bool get canGoForward => _historyIndex >= 0 && _historyIndex < _history.length - 1;
  bool get canGoUp => path != '/';
  bool get inSelectionMode => _selected.isNotEmpty;
  int get selectedCount => _selected.length;
  bool get operating => busy || transfer.value != null;

  List<SftpEntry> get visibleEntries {
    return _visibleCache ??= sortSftpEntries(
      _showHidden ? _entries : _entries.where((e) => !e.isHidden),
      _sort,
    );
  }

  List<SftpEntry> get selectedEntries => visibleEntries.where((e) => _selected.contains(e.path)).toList();

  bool isSelected(SftpEntry entry) => _selected.contains(entry.path);

  bool hasEntryNamed(String name) => _entries.any((e) => e.name == name);

  // ---- Bağlantı -----------------------------------------------------------

  Future<void> connect() async {
    _service?.close();
    _service = null;
    phase = SftpPhase.connecting;
    connectError = null;
    _hasListed = false;
    _history.clear();
    _historyIndex = -1;
    _entries = const [];
    _visibleCache = null;
    _selected.clear();
    _notify();

    try {
      final svc = await SftpService.connect(profile);
      if (_disposed) {
        svc.close();
        return;
      }
      _service = svc;
      unawaited(svc.closed.then((_) => _handleConnectionClosed(svc), onError: (_) => _handleConnectionClosed(svc)));
      phase = SftpPhase.ready;
      path = svc.homePath;
      _notify();
      await _load(svc.homePath, record: true);
    } catch (error) {
      if (_disposed) return;
      phase = SftpPhase.failed;
      connectError = describeSftpError(error);
      _notify();
    }
  }

  void _handleConnectionClosed(SftpService svc) {
    if (_disposed || !identical(_service, svc)) return;
    _service = null;
    phase = SftpPhase.failed;
    connectError = tr('Bağlantı koptu.');
    _activeCancel?.cancel();
    _notify();
  }

  // ---- Gezinme ------------------------------------------------------------

  Future<void> navigate(String target) async {
    final normalized = normalizeRemotePath(target, base: path);
    await _load(normalized, record: true);
  }

  Future<void> openEntry(SftpEntry entry) => navigate(entry.path);

  Future<void> goUp() => navigate(parentRemotePath(path));

  Future<void> goBack() async {
    if (!canGoBack) return;
    final target = _history[_historyIndex - 1];
    if (await _load(target, record: false)) {
      _historyIndex -= 1;
      _notify();
    }
  }

  Future<void> goForward() async {
    if (!canGoForward) return;
    final target = _history[_historyIndex + 1];
    if (await _load(target, record: false)) {
      _historyIndex += 1;
      _notify();
    }
  }

  Future<void> refresh() => _load(path, record: false, keepSelection: true);

  Future<bool> _load(String target, {required bool record, bool keepSelection = false}) async {
    if (_service == null) return false;
    final token = ++_loadToken;
    loading = true;
    _notify();

    try {
      final result = await _service!.list(target);
      if (token != _loadToken || _disposed) return false;

      final navigated = target != path || !_hasListed;
      _entries = result;
      _visibleCache = null;
      path = target;
      listError = null;
      _hasListed = true;

      if (keepSelection && !navigated) {
        final names = result.map((e) => e.path).toSet();
        _selected.removeWhere((p) => !names.contains(p));
      } else {
        _selected.clear();
      }

      if ((record || _history.isEmpty) && (_historyIndex < 0 || _history[_historyIndex] != target)) {
        if (_historyIndex < _history.length - 1) {
          _history.removeRange(_historyIndex + 1, _history.length);
        }
        _history.add(target);
        _historyIndex = _history.length - 1;
      }
      return true;
    } catch (error) {
      if (token != _loadToken || _disposed) return false;
      final message = describeSftpError(error);
      if (_hasListed) {
        onMessage?.call(tr('"{path}" açılamadı: {message}', {'path': target, 'message': message}), error: true);
      } else {
        path = target;
        listError = message;
      }
      return false;
    } finally {
      if (token == _loadToken && !_disposed) {
        loading = false;
        _notify();
      }
    }
  }

  // ---- Sıralama / görünüm -------------------------------------------------

  void setSortKey(SftpSortKey key) {
    _sort = _sort.toggled(key);
    _visibleCache = null;
    _notify();
  }

  void setShowHidden(bool value) {
    _showHidden = value;
    _visibleCache = null;
    final visible = visibleEntries.map((e) => e.path).toSet();
    _selected.removeWhere((p) => !visible.contains(p));
    _notify();
  }

  // ---- Seçim --------------------------------------------------------------

  void toggleSelection(SftpEntry entry) {
    if (!_selected.remove(entry.path)) _selected.add(entry.path);
    _notify();
  }

  void selectOnly(SftpEntry entry) {
    _selected
      ..clear()
      ..add(entry.path);
    _notify();
  }

  void selectAll() {
    _selected
      ..clear()
      ..addAll(visibleEntries.map((e) => e.path));
    _notify();
  }

  void clearSelection() {
    if (_selected.isEmpty) return;
    _selected.clear();
    _notify();
  }

  // ---- Dosya işlemleri ----------------------------------------------------

  Future<T?> _guard<T>(String label, Future<T> Function() action, {bool cancellable = false}) async {
    if (operating) {
      onMessage?.call(tr('Devam eden bir işlem var, bitmesini bekleyin.'), error: true);
      return null;
    }
    busy = true;
    busyLabel = label;
    busyCancellable = cancellable;
    _notify();
    try {
      return await action();
    } catch (error) {
      onMessage?.call(describeSftpError(error), error: true);
      return null;
    } finally {
      busy = false;
      busyLabel = null;
      busyCancellable = false;
      _activeCancel = null;
      _notify();
    }
  }

  Future<bool> createFolder(String name) async {
    final ok = await _guard(tr('Klasör oluşturuluyor…'), () async {
      await service.mkdir(joinRemote(path, name));
      return true;
    });
    if (ok == true) {
      onMessage?.call(tr('Klasör oluşturuldu.'), error: false);
      await refresh();
      return true;
    }
    return false;
  }

  Future<bool> rename(SftpEntry entry, String newName) async {
    final target = joinRemote(parentRemotePath(entry.path), newName);
    final ok = await _guard(tr('Yeniden adlandırılıyor…'), () async {
      if (await service.exists(target)) {
        throw SftpUserException(tr('"{name}" adlı bir öğe zaten var.', {'name': newName}));
      }
      await service.rename(entry.path, target);
      return true;
    });
    if (ok == true) {
      _selected.remove(entry.path);
      await refresh();
      return true;
    }
    return false;
  }

  Future<bool> deleteEntries(List<SftpEntry> entries) async {
    final failures = <String>[];
    final token = SftpCancelToken();
    final deleted = await _guard(tr('Siliniyor…'), () async {
      _activeCancel = token;
      var count = 0;
      for (final entry in entries) {
        try {
          await service.delete(entry, cancel: token);
          count++;
        } on SftpCancelledException {
          break;
        } catch (error) {
          failures.add('${entry.name}: ${describeSftpError(error)}');
        }
      }
      return count;
    }, cancellable: true);

    _selected.clear();
    if (deleted != null && token.isCancelled) onMessage?.call(tr('Silme durduruldu.'), error: true);
    if (deleted != null && deleted > 0 && !token.isCancelled) {
      onMessage?.call(
        deleted == 1 ? tr('Öğe silindi.') : tr('{count} öğe silindi.', {'count': deleted}),
        error: false,
      );
    }
    if (failures.isNotEmpty) {
      onMessage?.call(failures.take(2).join('\n'), error: true);
    }
    await refresh();
    return failures.isEmpty && deleted != null;
  }

  Future<bool> chmod(List<SftpEntry> entries, int bits) async {
    final failures = <String>[];
    final done = await _guard(tr('İzinler değiştiriliyor…'), () async {
      var count = 0;
      for (final entry in entries) {
        try {
          // Özel bitleri (setuid/setgid/sticky) koruyarak sadece rwx bitlerini değiştir.
          final special = (entry.permissionBits ?? 0) & 0xE00;
          final value = bits > 0x1FF ? bits : (bits & 0x1FF) | special;
          await service.chmod(entry.path, value);
          count++;
        } catch (error) {
          failures.add('${entry.name}: ${describeSftpError(error)}');
        }
      }
      return count;
    });

    if (done != null && done > 0) onMessage?.call(tr('İzinler güncellendi.'), error: false);
    if (failures.isNotEmpty) onMessage?.call(failures.take(2).join('\n'), error: true);
    await refresh();
    return failures.isEmpty && done != null;
  }

  Future<String> readText(String remotePath) => service.readText(remotePath);

  Future<void> writeText(String remotePath, String content) => service.writeText(remotePath, content);

  // ---- Aktarımlar ---------------------------------------------------------

  void cancelTransfer() => _activeCancel?.cancel();

  void _publish(SftpTransferInfo? info) {
    if (_disposed) return;
    transfer.value = info;
  }

  /// Seçilen yerel dosyaları geçerli dizine yükler.
  Future<void> upload(List<SftpUploadItem> items) async {
    if (items.isEmpty || operating) return;
    final cancel = _activeCancel = SftpCancelToken();
    final total = items.fold<int>(0, (sum, item) => sum + item.size);
    final targetDir = path;
    var done = 0;
    var uploaded = 0;
    final failures = <String>[];
    var cancelled = false;
    final clock = Stopwatch()..start();
    var lastPublish = -1000;

    try {
      for (var i = 0; i < items.length; i++) {
        final item = items[i];

        void publish({bool force = false}) {
          if (!force && clock.elapsedMilliseconds - lastPublish < 120) return;
          lastPublish = clock.elapsedMilliseconds;
          _publish(SftpTransferInfo(
            title: tr('Yükleniyor'),
            currentName: item.name,
            index: i + 1,
            count: items.length,
            doneBytes: done,
            totalBytes: total,
          ));
        }

        publish(force: true);
        try {
          await service.upload(
            item.open(),
            joinRemote(targetDir, item.name),
            cancel: cancel,
            onBytes: (n) {
              done += n;
              publish();
            },
          );
          uploaded++;
        } on SftpCancelledException {
          cancelled = true;
          break;
        } catch (error) {
          failures.add('${item.name}: ${describeSftpError(error)}');
        }
      }
    } finally {
      _activeCancel = null;
      _publish(null);
    }

    if (uploaded > 0) {
      onMessage?.call(
        uploaded == 1 ? tr('Dosya yüklendi.') : tr('{count} dosya yüklendi.', {'count': uploaded}),
        error: false,
      );
    }
    if (cancelled) onMessage?.call(tr('Yükleme iptal edildi.'), error: true);
    if (failures.isNotEmpty)
      onMessage?.call(tr('Yüklenemedi: {details}', {'details': failures.take(2).join('; ')}), error: true);
    if (!_disposed && path == targetDir) await refresh();
  }

  /// Öğeleri cihaza indirir; indirilen yerel yolları döndürür.
  Future<SftpDownloadResult?> download(List<SftpEntry> entries) async {
    if (entries.isEmpty || operating) return null;
    final cancel = _activeCancel = SftpCancelToken();
    final paths = <String>[];
    final failures = <String>[];
    var done = 0;
    var cancelled = false;
    final clock = Stopwatch()..start();
    var lastPublish = -1000;

    try {
      final destination = await _downloadDirectory();

      _publish(SftpTransferInfo(
        title: tr('Hazırlanıyor'),
        currentName: entries.first.name,
        index: 1,
        count: entries.length,
        doneBytes: 0,
        totalBytes: 0,
      ));
      var total = 0;
      for (final entry in entries) {
        try {
          total += await service.measure(entry);
        } catch (_) {
          // Boyut hesaplanamazsa ilerleme belirsiz gösterilir.
        }
      }

      for (var i = 0; i < entries.length; i++) {
        final entry = entries[i];

        void publish({bool force = false}) {
          if (!force && clock.elapsedMilliseconds - lastPublish < 120) return;
          lastPublish = clock.elapsedMilliseconds;
          _publish(SftpTransferInfo(
            title: tr('İndiriliyor'),
            currentName: entry.name,
            index: i + 1,
            count: entries.length,
            doneBytes: done,
            totalBytes: total,
          ));
        }

        publish(force: true);
        try {
          final local = await service.downloadEntry(
            entry,
            destination,
            cancel: cancel,
            onBytes: (n) {
              done += n;
              publish();
            },
          );
          paths.add(local);
        } on SftpCancelledException {
          cancelled = true;
          break;
        } catch (error) {
          failures.add('${entry.name}: ${describeSftpError(error)}');
        }
      }
    } catch (error) {
      failures.add(describeSftpError(error));
    } finally {
      _activeCancel = null;
      _publish(null);
    }

    if (cancelled) onMessage?.call(tr('İndirme iptal edildi.'), error: true);
    if (failures.isNotEmpty)
      onMessage?.call(tr('İndirilemedi: {details}', {'details': failures.take(2).join('; ')}), error: true);
    return SftpDownloadResult(paths: paths, failures: failures);
  }

  Future<Directory> _downloadDirectory() async {
    Directory? base;
    if (Platform.isAndroid) {
      base = await getExternalStorageDirectory();
    } else if (Platform.isIOS) {
      base = await getApplicationDocumentsDirectory();
    } else {
      base = await getDownloadsDirectory();
    }
    base ??= await getApplicationDocumentsDirectory();

    final dir = Directory('${base.path}${Platform.pathSeparator}SIST');
    await dir.create(recursive: true);
    return dir;
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _activeCancel?.cancel();
    _service?.close();
    _service = null;
    transfer.dispose();
    super.dispose();
  }
}
