import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:terminal_ssh_mobile/services/terminal_search.dart';
import 'package:terminal_ssh_mobile/services/terminal_text.dart';
import 'package:xterm/xterm.dart';

Terminal _terminal(String text, {int cols = 20, int rows = 5, int maxLines = 1000}) =>
    Terminal(maxLines: maxLines)
      ..resize(cols, rows)
      ..write(text);

void main() {
  group('findInTerminal', () {
    test('büyük/küçük harf ve Türkçe I/İ ayrımı yapmaz', () {
      final terminal = _terminal('IŞIK ışık İzmir');
      expect(findInTerminal(terminal.buffer, 'ışık'), hasLength(2));
      final izmir = findInTerminal(terminal.buffer, 'izmir').single;
      expect(izmir.start.x, 10);
      expect(izmir.end.x, 15);
    });

    test('sarılmış satırdaki eşleşmeyi bulur', () {
      final terminal = _terminal('aaaaaaaahedef', cols: 10);
      final match = findInTerminal(terminal.buffer, 'hedef').single;
      expect((match.start.x, match.start.y), (8, 0));
      expect((match.end.x, match.end.y), (3, 1));
    });

    test('geniş karakterlerden sonra hücre konumu doğru kalır', () {
      final match = findInTerminal(_terminal('日本 ok').buffer, 'ok').single;
      expect((match.start.x, match.end.x), (5, 7));
    });

    test('sınır aşılınca en yeni eşleşmeleri eskiden yeniye döndürür', () {
      final terminal = _terminal(List.generate(50, (i) => 'satır $i').join('\r\n'));
      final matches = findInTerminal(terminal.buffer, 'satır', limit: 3);
      expect(matches.map((m) => m.start.y), [47, 48, 49]);
    });

    test('boş arama eşleşmez', () => expect(findInTerminal(_terminal('abc').buffer, ''), isEmpty));
  });

  group('linkAt', () {
    test('dokunulan bağlantıyı sondaki noktalama olmadan verir', () {
      final terminal = _terminal('bkz (https://a.io/x). son', cols: 40);
      expect(linkAt(terminal.buffer, const CellOffset(8, 0)), 'https://a.io/x');
      expect(linkAt(terminal.buffer, const CellOffset(1, 0)), isNull);
      expect(linkAt(terminal.buffer, const CellOffset(19, 0)), isNull);
      expect(linkAt(terminal.buffer, const CellOffset(30, 0)), isNull);
    });

    test('satıra sığmayan bağlantı her iki satırdan da bütün alınır', () {
      final terminal = _terminal('https://ornek.com/uzun/yol', cols: 12);
      expect(linkAt(terminal.buffer, const CellOffset(3, 0)), 'https://ornek.com/uzun/yol');
      expect(linkAt(terminal.buffer, const CellOffset(1, 2)), 'https://ornek.com/uzun/yol');
    });

    test('parantezli yol korunur', () {
      expect(trimLink('https://a.io/x_(y)'), 'https://a.io/x_(y)');
    });
  });

  group('TerminalSearch', () {
    late List<int> revealed;
    TerminalSearch build(Terminal terminal) {
      revealed = [];
      return TerminalSearch(
        terminal: terminal,
        controller: TerminalController(),
        reveal: revealed.add,
        color: () => Colors.green,
        activeColor: () => Colors.orange,
      );
    }

    test('en yeni eşleşmeden başlar ve döngüsel gezer', () {
      final search = build(_terminal('x1\r\nx2\r\nx3'))..search('x');
      expect((search.position, search.count), (3, 3));
      search.next();
      expect(search.position, 1);
      search.previous();
      search.previous();
      expect(search.position, 2);
      expect(revealed, [2, 0, 2, 1]);
    });

    test('kapatılınca vurgular kalkar', () {
      final search = build(_terminal('x x'))..search('x');
      expect(search.controller.highlights, hasLength(2));
      search.clear();
      expect(search.controller.highlights, isEmpty);
    });

    test('geçmişten düşen eşleşmelerden sonra yeniden arar', () {
      final terminal = _terminal('eski x', maxLines: 30);
      final search = build(terminal)..search('x');
      terminal.write('\r\nx\r\n${List.filled(28, 'dolgu').join('\r\n')}');
      search.next();
      expect(search.count, 1);
      expect(search.position, 1);
    });
  });
}
