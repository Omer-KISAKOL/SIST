import 'package:flutter/material.dart';

import '../i18n/i18n.dart';
import '../services/terminal_settings.dart';
import '../theme/app_theme.dart';
import '../theme/terminal_fonts.dart';
import '../theme/terminal_theme.dart';

class TerminalSettingsPage extends StatelessWidget {
  const TerminalSettingsPage({super.key});

  @override
  Widget build(BuildContext context) {
    final controller = TerminalSettingsController.instance;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text(tr('Terminal'))),
      body: SafeArea(
        child: ListenableBuilder(
          listenable: controller,
          builder: (context, _) {
            final settings = controller.value;
            final theme = Theme.of(context).textTheme;

            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text(tr('Yazı boyutu'), style: theme.titleMedium),
                const SizedBox(height: 8),
                Row(
                  children: [
                    IconButton.outlined(
                      tooltip: tr('Yazıyı küçült'),
                      onPressed: settings.fontSize <= TerminalSettings.minFontSize
                          ? null
                          : () => controller.changeFontSize(-1),
                      icon: const Icon(Icons.remove),
                    ),
                    SizedBox(
                      width: 72,
                      child: Text('${settings.fontSize}', textAlign: TextAlign.center, style: theme.titleMedium),
                    ),
                    IconButton.outlined(
                      tooltip: tr('Yazıyı büyüt'),
                      onPressed: settings.fontSize >= TerminalSettings.maxFontSize
                          ? null
                          : () => controller.changeFontSize(1),
                      icon: const Icon(Icons.add),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.terminalBg,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Text(
                    'root@sunucu:~# ls -la  0O 1lI ğüşiöç',
                    maxLines: 1,
                    overflow: TextOverflow.clip,
                    softWrap: false,
                    style: buildTerminalStyle(settings).toTextStyle(color: AppColors.greenSoft),
                  ),
                ),
                const SizedBox(height: 24),
                Text(tr('Yazı tipi'), style: theme.titleMedium),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    for (final font in ['', ...terminalFonts])
                      ChoiceChip(
                        label: Text(
                          font.isEmpty ? tr('Varsayılan') : font,
                          style: TextStyle(fontFamily: font.isEmpty ? 'monospace' : font),
                        ),
                        selected: settings.fontFamily == font,
                        onSelected: (_) => controller.update(settings.copyWith(fontFamily: font)),
                      ),
                  ],
                ),
                const SizedBox(height: 24),
                Text(tr('Geçmiş satırı'), style: theme.titleMedium),
                const SizedBox(height: 4),
                Text(tr('Geriye kaydırılabilen satır sayısı. Yeni açılan sekmelerde geçerli olur.'),
                    style: theme.bodySmall),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    for (final lines in TerminalSettings.scrollbackOptions)
                      ChoiceChip(
                        label: Text('$lines'),
                        selected: settings.scrollback == lines,
                        onSelected: (_) => controller.update(settings.copyWith(scrollback: lines)),
                      ),
                  ],
                ),
                const SizedBox(height: 16),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(tr('Bağlı sekmeyi kapatırken sor')),
                  subtitle: Text(tr('Kapalıyken bağlı terminal sekmeleri onay istemeden kapanır.')),
                  value: settings.confirmClose,
                  onChanged: (value) => controller.update(settings.copyWith(confirmClose: value)),
                ),
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(onPressed: controller.reset, child: Text(tr('Varsayılanlara dön'))),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
