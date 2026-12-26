import 'dart:convert';
import 'dart:typed_data';

import 'package:dartssh2/dartssh2.dart';

import '../models/server_profile.dart';
import 'paced_ssh_socket.dart';
import 'ssh_connector.dart';

class SshService {
  SSHClient? _client;
  SSHSession? _session;

  Future<void> connect({
    required ServerProfile profile,
    required void Function(String data) onOutput,
    void Function()? onDone,
    void Function(int width, int height, int pixelWidth, int pixelHeight)? onResize,
    int cols = 120,
    int rows = 32,
  }) async {
    _client = await SshConnector.connect(profile, wrapSocket: PacedSshSocket.new);
    _session = await _client!.shell(
      pty: SSHPtyConfig(width: cols, height: rows),
    );

    // Geçersiz bayt (ör. ikili dosyaya `cat`) akışı durdurmamalı.
    _session!.stdout
        .cast<List<int>>()
        .transform(const Utf8Decoder(allowMalformed: true))
        .listen(onOutput);

    _session!.stderr
        .cast<List<int>>()
        .transform(const Utf8Decoder(allowMalformed: true))
        .listen(onOutput);

    _session!.done.then((_) {
      if (_session != null) onDone?.call();
    }, onError: (_) {
      if (_session != null) onDone?.call();
    });

    if (onResize != null) {
      onResize(cols, rows, 0, 0);
    }
  }

  void resizeTerminal(int width, int height, int pixelWidth, int pixelHeight) {
    _session?.resizeTerminal(width, height, pixelWidth, pixelHeight);
  }

  void write(String data) {
    _session?.write(Uint8List.fromList(utf8.encode(data)));
  }

  Future<void> disconnect() async {
    _session?.close();
    _client?.close();
    _session = null;
    _client = null;
  }
}
