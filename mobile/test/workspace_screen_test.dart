import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:terminal_ssh_mobile/models/server_profile.dart';
import 'package:terminal_ssh_mobile/screens/terminal_screen.dart';
import 'package:terminal_ssh_mobile/screens/workspace_screen.dart';
import 'package:terminal_ssh_mobile/services/api_service.dart';
import 'package:terminal_ssh_mobile/services/snippet_service.dart';
import 'package:terminal_ssh_mobile/services/workspace_controller.dart';

// Anahtar kayıtlı olmadığı için ağa çıkmadan hata ekranında kalır.
ServerProfile _profile(String name) => ServerProfile(
      id: name,
      name: name,
      host: 'localhost',
      port: 22,
      username: 'root',
      authType: 'privateKey',
      savePassword: false,
      savePassphrase: false,
      hasSavedPassword: false,
      hasSavedPassphrase: false,
      hasSavedPrivateKey: false,
    );

void main() {
  testWidgets('sekme taşınınca ve soldaki sekme kapanınca diğer oturum korunur', (tester) async {
    final workspace = WorkspaceController();
    final a = workspace.open(_profile('a'));
    final b = workspace.open(_profile('b'));
    await tester.pumpWidget(MaterialApp(
      home: WorkspaceScreen(
        workspace: workspace,
        snippetService: SnippetService(api: ApiService()),
        onPickServer: () {},
      ),
    ));
    await tester.pumpAndSettle();

    State panelOf(String name) => tester.state(find.byWidgetPredicate(
          (w) => w is TerminalPanel && w.profile.name == name,
          skipOffstage: false,
        ));
    final before = panelOf('b');

    workspace.move(b.id, -1);
    await tester.pumpAndSettle();
    expect(panelOf('b'), same(before));

    workspace.move(b.id, 1);
    workspace.close(a.id);
    await tester.pumpAndSettle();
    expect(panelOf('b'), same(before));
  });
}
