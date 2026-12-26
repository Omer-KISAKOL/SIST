import 'package:flutter/material.dart';
import 'package:xterm/xterm.dart';

import 'terminal_text.dart';

class _Hit {
  _Hit(this.start, this.end);

  final CellAnchor start;
  final CellAnchor end;
  TerminalHighlight? highlight;

  void dispose() {
    highlight?.dispose();
    start.dispose();
    end.dispose();
  }
}

/// Terminal içi arama: eşleşmeleri vurgular ve aralarında gezer.
class TerminalSearch extends ChangeNotifier {
  TerminalSearch({
    required this.terminal,
    required this.controller,
    required this.reveal,
    required this.color,
    required this.activeColor,
  });

  static const limit = 1000;

  final Terminal terminal;
  final TerminalController controller;

  /// Verilen tampon satırını görünür alana kaydırır.
  final void Function(int line) reveal;
  final Color Function() color;
  final Color Function() activeColor;

  final List<_Hit> _hits = [];
  String _query = '';
  int _active = -1;

  String get query => _query;
  int get count => _hits.length;

  /// Etkin eşleşmenin 1'den başlayan sırası; eşleşme yoksa 0.
  int get position => _active + 1;

  /// Arama başlatır; en yeni (en alttaki) eşleşme etkin olur.
  void search(String query) {
    _clearHits();
    _query = query;

    final buffer = terminal.buffer;
    for (final match in findInTerminal(buffer, query, limit: limit)) {
      _hits.add(_Hit(
        buffer.lines[match.start.y].createAnchor(match.start.x),
        buffer.lines[match.end.y].createAnchor(match.end.x),
      ));
    }
    for (final hit in _hits) {
      _paint(hit, color());
    }
    _activate(_hits.length - 1);
    notifyListeners();
  }

  void next() => _step(1);

  void previous() => _step(-1);

  void _step(int delta) {
    // Geçmişten düşen satırlardaki eşleşmeler artık gösterilemez.
    if (_hits.any((hit) => !hit.start.attached || !hit.end.attached)) {
      search(_query);
      return;
    }
    if (_hits.isEmpty) {
      // Aramadan sonra gelen çıktıda eşleşme olabilir.
      if (_query.isNotEmpty) search(_query);
      return;
    }
    _activate((_active + delta) % _hits.length);
    notifyListeners();
  }

  void _activate(int index) {
    if (_active >= 0 && _active < _hits.length) _paint(_hits[_active], color());
    _active = index;
    if (index < 0) return;
    final hit = _hits[index];
    _paint(hit, activeColor());
    reveal(hit.start.y);
  }

  void _paint(_Hit hit, Color color) {
    hit.highlight?.dispose();
    hit.highlight = controller.highlight(p1: hit.start, p2: hit.end, color: color);
  }

  void clear() {
    _clearHits();
    _query = '';
    notifyListeners();
  }

  void _clearHits() {
    for (final hit in _hits) {
      hit.dispose();
    }
    _hits.clear();
    _active = -1;
  }
}
