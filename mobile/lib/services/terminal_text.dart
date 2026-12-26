import 'package:xterm/xterm.dart';

/// Terminal tamponundaki hücre aralığı; [end] dahil değildir.
class TerminalMatch {
  const TerminalMatch(this.start, this.end);

  final CellOffset start;
  final CellOffset end;
}

/// Sarılmış satırları birleştirilmiş tek bir mantıksal satır. Her kod birimi
/// için geldiği hücre tutulur; böylece metindeki konum ekrana geri çevrilebilir.
class _LogicalLine {
  final text = StringBuffer();
  final starts = <CellOffset>[];
  final ends = <CellOffset>[];

  TerminalMatch range(int from, int to) => TerminalMatch(starts[from], ends[to - 1]);
}

_LogicalLine _readLogicalLine(Buffer buffer, int first, int last, {bool lowerCase = false}) {
  final result = _LogicalLine();

  for (var y = first; y <= last; y += 1) {
    final line = buffer.lines[y];
    // Son satır dışındakiler sarıldığı için tam genişliktedir.
    final length = line.getTrimmedLength(buffer.viewWidth);

    for (var x = 0; x < length; x += 1) {
      final codePoint = line.getCodePoint(x);
      final width = line.getWidth(x);
      // Geniş karakterin ikinci hücresi boştur.
      if (codePoint == 0 && x > 0 && line.getWidth(x - 1) == 2) continue;

      var char = codePoint == 0 ? ' ' : String.fromCharCode(codePoint);
      if (lowerCase) char = foldCase(char);
      result.text.write(char);
      for (var i = 0; i < char.length; i += 1) {
        result.starts.add(CellOffset(x, y));
        result.ends.add(CellOffset(x + (width == 2 ? 2 : 1), y));
      }
    }
  }

  return result;
}

/// Büyük/küçük harf ayrımını kaldırır; Türkçe `I/ı/İ/i` aynı sayılır.
String foldCase(String value) => value.replaceAll('İ', 'i').replaceAll('ı', 'i').toLowerCase();

/// Tamponda [query] metnini arar. Çok eşleşme varsa en yeni [limit] tanesi döner.
List<TerminalMatch> findInTerminal(Buffer buffer, String query, {int limit = 1000}) {
  final needle = foldCase(query);
  if (needle.isEmpty) return const [];

  // Alttan yukarı taranır; sınıra ulaşınca eski satırlar okunmaz.
  final reversed = <TerminalMatch>[];
  var last = buffer.lines.length - 1;

  while (last >= 0 && reversed.length < limit) {
    var first = last;
    while (first > 0 && buffer.lines[first].isWrapped) {
      first -= 1;
    }

    final line = _readLogicalLine(buffer, first, last, lowerCase: true);
    final text = line.text.toString();
    final found = <TerminalMatch>[];
    var index = text.indexOf(needle);
    while (index >= 0) {
      found.add(line.range(index, index + needle.length));
      index = text.indexOf(needle, index + needle.length);
    }
    reversed.addAll(found.reversed);
    last = first - 1;
  }

  return reversed.take(limit).toList().reversed.toList();
}

final _linkPattern = RegExp(r'''https?://[^\s<>"'`{}|\\^]+''', caseSensitive: false);

/// Metindeki bağlantının sonuna yapışan noktalama işaretlerini ayıklar.
String trimLink(String link) {
  var end = link.length;
  while (end > 0) {
    final char = link[end - 1];
    if ('.,;:!?'.contains(char)) {
      end -= 1;
    } else if (char == ')' && !link.substring(0, end).contains('(') ||
        char == ']' && !link.substring(0, end).contains('[')) {
      end -= 1;
    } else {
      break;
    }
  }
  return link.substring(0, end);
}

/// [cell] konumundaki web bağlantısını döndürür; yoksa null.
String? linkAt(Buffer buffer, CellOffset cell) {
  if (cell.y < 0 || cell.y >= buffer.lines.length) return null;

  var first = cell.y;
  while (first > 0 && buffer.lines[first].isWrapped) {
    first -= 1;
  }
  var last = cell.y;
  while (last + 1 < buffer.lines.length && buffer.lines[last + 1].isWrapped) {
    last += 1;
  }

  final line = _readLogicalLine(buffer, first, last);
  for (final match in _linkPattern.allMatches(line.text.toString())) {
    final link = trimLink(match.group(0)!);
    if (Uri.tryParse(link)?.host.isEmpty ?? true) continue;
    for (var i = match.start; i < match.start + link.length; i += 1) {
      if (line.starts[i].y == cell.y && cell.x >= line.starts[i].x && cell.x < line.ends[i].x) return link;
    }
  }
  return null;
}
