import 'package:flutter/material.dart';

import '../i18n/i18n.dart';
import '../services/terminal_settings.dart';
import '../theme/app_theme.dart';

/// Bağlı sekmeyi kapatmadan önce onay ister. "Bir daha sorma" yalnızca
/// kapatma onaylanınca kaydedilir.
Future<bool> confirmCloseTab(BuildContext context, String title) async {
  final settings = TerminalSettingsController.instance;
  if (!settings.value.confirmClose) return true;

  var dontAskAgain = false;
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (context) => StatefulBuilder(
      builder: (context, setState) => AlertDialog(
        title: Text(tr('Sekme kapatılsın mı?')),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(tr('"{name}" bağlı. Kapatırsanız oturum sonlanır.', {'name': title})),
              const SizedBox(height: 8),
              CheckboxListTile(
                value: dontAskAgain,
                onChanged: (value) => setState(() => dontAskAgain = value ?? false),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Text(tr('Bir daha sorma')),
                subtitle: Text(tr('Ayarlar > Terminal bölümünden yeniden açabilirsiniz.')),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('İptal'))),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger, foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(context, true),
            child: Text(tr('Kapat')),
          ),
        ],
      ),
    ),
  );

  if (confirmed != true) return false;
  if (dontAskAgain) await settings.update(settings.value.copyWith(confirmClose: false));
  return true;
}
