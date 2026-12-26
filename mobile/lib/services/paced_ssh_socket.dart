import 'dart:async';
import 'dart:typed_data';

import 'package:dartssh2/dartssh2.dart';

/// Gelen veriyi küçük dilimler halinde ileten soket.
///
/// Yoğun çıktıda işletim sistemi megabaytlarca veriyi tek parçada verebiliyor;
/// dartssh2 bunu hiç ara vermeden çözdüğü için ekran saniyelerce donuyordu.
/// Burada her dilimden sonra çizim ve girdi için olay döngüsüne dönülür. Bekleyen
/// dilim varken soket okunmaz, böylece sunucu da TCP üzerinden yavaşlatılır.
class PacedSshSocket implements SSHSocket {
  PacedSshSocket(this._inner);

  static const sliceSize = 8 * 1024;
  static const _gap = Duration(milliseconds: 1);

  final SSHSocket _inner;
  StreamSubscription<Uint8List>? _subscription;
  Uint8List _pending = Uint8List(0);
  int _offset = 0;
  Timer? _timer;

  late final StreamController<Uint8List> _controller = StreamController<Uint8List>(
    sync: true,
    onListen: () {
      _subscription = _inner.stream.listen(
        _onData,
        onError: _controller.addError,
        onDone: _controller.close,
      );
    },
    onCancel: () {
      _timer?.cancel();
      return _subscription?.cancel();
    },
  );

  void _onData(Uint8List data) {
    if (data.length <= sliceSize) {
      _controller.add(data);
      return;
    }
    _pending = data;
    _offset = 0;
    // Bitiş ve hata olayları da duraklamadan sonra, sırasıyla gelir.
    _subscription?.pause();
    _deliver();
  }

  void _deliver() {
    if (_controller.isClosed) return;
    final end = _offset + sliceSize < _pending.length ? _offset + sliceSize : _pending.length;
    final part = Uint8List.sublistView(_pending, _offset, end);
    _offset = end;
    _controller.add(part);

    _timer = Timer(_gap, () {
      if (_offset < _pending.length) {
        _deliver();
      } else {
        _pending = Uint8List(0);
        _subscription?.resume();
      }
    });
  }

  @override
  Stream<Uint8List> get stream => _controller.stream;

  @override
  StreamSink<List<int>> get sink => _inner.sink;

  @override
  Future<void> get done => _inner.done;

  @override
  Future<void> close() => _inner.close();

  @override
  Future<void> flush() => _inner.flush();

  @override
  void destroy() => _inner.destroy();
}
