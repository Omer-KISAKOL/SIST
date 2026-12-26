import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:terminal_ssh_mobile/models/server_profile.dart';
import 'package:terminal_ssh_mobile/services/terminal_settings.dart';
import 'package:terminal_ssh_mobile/services/workspace_controller.dart';
import 'package:terminal_ssh_mobile/widgets/close_tab_dialog.dart';

ServerProfile _profile(String name) => ServerProfile(
      id: name,
      name: name,
      host: 'localhost',
      port: 22,
      username: 'root',
      authType: 'password',
      savePassword: false,
      savePassphrase: false,
      hasSavedPassword: false,
      hasSavedPassphrase: false,
      hasSavedPrivateKey: false,
    );

void main() {
  test('sekmeler taşınır, uçlarda yerinde kalır ve yeniden adlandırılır', () {
    final workspace = WorkspaceController();
    final a = workspace.open(_profile('a'));
    final b = workspace.open(_profile('b'));
    String order() => workspace.sessions.map((s) => s.title).join();

    workspace.move(b.id, -1);
    expect(order(), 'ba');
    workspace.move(b.id, -1);
    expect(order(), 'ba');
    expect(workspace.activeId, b.id);

    workspace.rename(a.id, ' web ');
    workspace.rename(b.id, '  ');
    expect(order(), 'bweb');
  });

  test('bozuk kayıtlı ayarlar varsayılana döner', () {
    final settings = TerminalSettings.fromJson({'fontSize': 900, 'scrollback': 7, 'confirmClose': 'x'});
    expect(settings.fontSize, TerminalSettings.maxFontSize);
    expect(settings.scrollback, TerminalSettings.defaultScrollback);
    expect(settings.confirmClose, isTrue);
    expect(TerminalSettings.fromJson(null).fontSize, TerminalSettings.defaultFontSize);
  });

  group('kapatma onayı', () {
    final controller = TerminalSettingsController.instance;
    late Future<bool> result;

    Future<void> open(WidgetTester tester) async {
      await tester.pumpWidget(MaterialApp(
        home: Builder(
          builder: (context) => TextButton(
            onPressed: () => result = confirmCloseTab(context, 'web'),
            child: const Text('aç'),
          ),
        ),
      ));
      await tester.tap(find.text('aç'));
      await tester.pumpAndSettle();
    }

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      await controller.load();
    });

    testWidgets('"Bir daha sorma" kapatınca kaydedilir ve sonraki kapatma sormaz', (tester) async {
      await open(tester);
      await tester.tap(find.text('Bir daha sorma'));
      await tester.tap(find.text('Kapat'));
      await tester.pumpAndSettle();
      expect(await result, isTrue);

      await controller.load();
      expect(controller.value.confirmClose, isFalse);
      await open(tester);
      expect(find.byType(AlertDialog), findsNothing);
      expect(await result, isTrue);
    });

    testWidgets('iptal edilirse seçim kaydedilmez', (tester) async {
      await open(tester);
      await tester.tap(find.text('Bir daha sorma'));
      await tester.tap(find.text('İptal'));
      await tester.pumpAndSettle();
      expect(await result, isFalse);
      expect(controller.value.confirmClose, isTrue);
    });
  });
}
