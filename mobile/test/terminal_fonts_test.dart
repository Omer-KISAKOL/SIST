import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:terminal_ssh_mobile/screens/terminal_settings_page.dart';
import 'package:terminal_ssh_mobile/services/terminal_settings.dart';
import 'package:terminal_ssh_mobile/theme/terminal_fonts.dart';
import 'package:terminal_ssh_mobile/theme/terminal_theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('listedeki her yazı tipi uygulamaya paketlenir', () async {
    final manifest = jsonDecode(await rootBundle.loadString('FontManifest.json')) as List;
    final families = {for (final entry in manifest) (entry as Map)['family']};
    expect(families, containsAll(terminalFonts));
  });

  test('bilinmeyen yazı tipi varsayılana döner', () {
    expect(TerminalSettings.fromJson({'fontFamily': 'Yok'}).fontFamily, '');
    expect(TerminalSettings.fromJson({'fontFamily': 'Fira Code'}).fontFamily, 'Fira Code');
  });

  testWidgets('seçilen yazı tipi terminale uygulanır ve saklanır', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final controller = TerminalSettingsController.instance;
    await controller.reset();
    expect(buildTerminalStyle(controller.value).fontFamily, 'monospace');

    await tester.pumpWidget(const MaterialApp(home: TerminalSettingsPage()));
    await tester.tap(find.text('Fira Code'));
    await tester.pump();

    expect(buildTerminalStyle(controller.value).fontFamily, 'Fira Code');
    await controller.load();
    expect(controller.value.fontFamily, 'Fira Code');
    await controller.reset();
  });
}
