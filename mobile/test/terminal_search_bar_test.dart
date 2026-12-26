import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:terminal_ssh_mobile/services/terminal_search.dart';
import 'package:terminal_ssh_mobile/widgets/terminal_search_bar.dart';
import 'package:xterm/xterm.dart';

void main() {
  testWidgets('arama açılınca odak terminalden arama kutusuna geçer', (tester) async {
    final terminalFocus = FocusNode();
    final open = ValueNotifier(false);
    final search = TerminalSearch(
      terminal: Terminal(),
      controller: TerminalController(),
      reveal: (_) {},
      color: () => Colors.green,
      activeColor: () => Colors.orange,
    );
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Column(
          children: [
            ValueListenableBuilder(
              valueListenable: open,
              builder: (_, value, __) =>
                  value ? TerminalSearchBar(search: search, onClose: () {}) : const SizedBox(),
            ),
            Focus(focusNode: terminalFocus, child: const SizedBox(height: 10)),
          ],
        ),
      ),
    ));
    terminalFocus.requestFocus();
    await tester.pump();
    expect(terminalFocus.hasFocus, isTrue);

    open.value = true;
    await tester.pumpAndSettle();
    expect(terminalFocus.hasFocus, isFalse);
    expect(tester.widget<EditableText>(find.byType(EditableText)).focusNode.hasFocus, isTrue);
  });
}
