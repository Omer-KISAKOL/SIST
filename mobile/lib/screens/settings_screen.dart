import 'package:flutter/material.dart';

import '../i18n/i18n.dart';
import '../i18n/language_section.dart';
import '../services/auth_service.dart';
import '../services/profiles_controller.dart';
import '../services/snippet_service.dart';
import '../theme/appearance_themes.dart';
import '../theme/app_theme.dart';
import 'server_ops/server_ops_features_settings_section.dart';
import 'settings_pages.dart';
import 'terminal_settings_page.dart';

/// Masaüstündeki ayarlar penceresindeki bölümlerin menü olarak karşılığı.
class SettingsScreen extends StatelessWidget {
  const SettingsScreen({
    super.key,
    required this.authService,
    required this.profiles,
    required this.snippetService,
    required this.onLogout,
  });

  final AuthService authService;
  final ProfilesController profiles;
  final SnippetService snippetService;
  final VoidCallback onLogout;

  void _open(BuildContext context, Widget page) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(tr('Ayarlar'), style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 16),
            SettingsTile(
              icon: Icons.palette_outlined,
              title: tr('Temalar'),
              subtitle: ThemeController.instance.theme.name,
              onTap: () => _open(context, const ThemesSettingsPage()),
            ),
            SettingsTile(
              icon: Icons.terminal,
              title: tr('Terminal'),
              subtitle: tr('Yazı tipi ve boyutu, geçmiş, kapatma onayı'),
              onTap: () => _open(context, const TerminalSettingsPage()),
            ),
            SettingsTile(
              icon: Icons.swap_vert,
              title: tr('Sunucu profilleri'),
              subtitle: tr('JSON olarak içe veya dışa aktar'),
              onTap: () => _open(context, ProfilesSettingsPage(profiles: profiles)),
            ),
            SettingsTile(
              icon: Icons.data_object,
              title: tr('Snippet\'ler'),
              subtitle: tr('Tüm sunucularda paylaşılan komutlar'),
              onTap: () => _open(context, SnippetsSettingsPage(snippetService: snippetService)),
            ),
            const SizedBox(height: 4),
            const LanguageSection(),
            Padding(
              padding: const EdgeInsets.fromLTRB(4, 16, 4, 4),
              child: Text(tr('Sunucu araçları'), style: Theme.of(context).textTheme.titleMedium),
            ),
            const ServerOpsFeaturesSettingsSection(),
            const SizedBox(height: 16),
            AccountSection(authService: authService, onLogout: onLogout),
          ],
        ),
      ),
    );
  }
}
