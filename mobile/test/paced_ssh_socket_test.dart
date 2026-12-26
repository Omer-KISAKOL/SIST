import 'dart:async';
import 'dart:typed_data';

import 'package:dartssh2/dartssh2.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:terminal_ssh_mobile/services/paced_ssh_socket.dart';

class _FakeSocket implements SSHSocket {
  final controller = StreamController<Uint8List>();

  @override
  Stream<Uint8List> get stream => controller.stream;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('büyük veri sırası bozulmadan dilimlenir, arada olay döngüsüne dönülür', () async {
    final inner = _FakeSocket();
    final parts = <Uint8List>[];
    var turns = 0;
    final done = Completer<void>();
    PacedSshSocket(inner).stream.listen((part) {
      parts.add(part);
      Timer.run(() => turns += 1);
    }, onDone: done.complete);

    final big = Uint8List.fromList(List.generate(PacedSshSocket.sliceSize * 3 + 5, (i) => i % 251));
    inner.controller
      ..add(big)
      ..add(Uint8List.fromList([1, 2, 3]));
    unawaited(inner.controller.close());
    await done.future;

    expect(parts.map((p) => p.length), [8192, 8192, 8192, 5, 3]);
    expect(parts.expand((p) => p), [...big, 1, 2, 3]);
    expect(turns, greaterThanOrEqualTo(3));
  });

  test('dilimler bitene kadar kaynak okunmaz', () async {
    final inner = _FakeSocket();
    final subscription = PacedSshSocket(inner).stream.listen((_) {});
    inner.controller.add(Uint8List(PacedSshSocket.sliceSize * 4));
    await Future<void>.delayed(Duration.zero);
    expect(inner.controller.isPaused, isTrue);
    await Future<void>.delayed(const Duration(milliseconds: 100));
    expect(inner.controller.isPaused, isFalse);
    await subscription.cancel();
  });
}
