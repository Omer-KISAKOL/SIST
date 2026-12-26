import 'package:flutter/material.dart';

import '../i18n/i18n.dart';
import '../services/snippet_service.dart';
import '../services/workspace_controller.dart';
import '../theme/app_theme.dart';
import '../models/server_profile.dart';
import 'server_ops/server_ops_screen.dart';
import '../widgets/close_tab_dialog.dart';
import 'sftp/sftp_dialogs.dart';
import 'sftp/sftp_screen.dart';
import 'terminal_screen.dart';

/// Açık sunucu oturumlarını masaüstündeki gibi sekmeler halinde gösterir.
class WorkspaceScreen extends StatelessWidget {
  const WorkspaceScreen({
    super.key,
    required this.workspace,
    required this.snippetService,
    required this.onPickServer,
  });

  final WorkspaceController workspace;
  final SnippetService snippetService;

  /// Yeni sekme için Sunucular ekranına geçer.
  final VoidCallback onPickServer;

  void _openFiles(BuildContext context, ServerProfile profile) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => SftpScreen(profile: profile)));
  }

  void _openServerOps(BuildContext context, ServerProfile profile, void Function(String) run) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => ServerOpsScreen(profile: profile, onRunCommand: run)),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: workspace,
      builder: (context, _) {
        final sessions = workspace.sessions;

        if (sessions.isEmpty) {
          return Scaffold(
            backgroundColor: AppColors.background,
            body: SafeArea(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.terminal, size: 48, color: AppColors.greenMuted),
                      const SizedBox(height: 12),
                      Text(tr('Açık oturum yok'), style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 4),
                      Text(
                        tr('Bir sunucuya bağlandığınızda burada sekme olarak açılır.'),
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        onPressed: onPickServer,
                        icon: const Icon(Icons.dns_outlined),
                        label: Text(tr('Sunucu seç')),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        }

        final activeIndex = workspace.activeIndex < 0 ? 0 : workspace.activeIndex;

        return Scaffold(
          backgroundColor: AppColors.terminalBg,
          body: SafeArea(
            child: Column(
              children: [
                _TabBar(workspace: workspace, onAdd: onPickServer),
                Expanded(
                  child: IndexedStack(
                    index: activeIndex,
                    children: [
                      for (final session in sessions)
                        TerminalPanel(
                          // IndexedStack çocuklarını anahtarsız sardığı için yerel anahtar, sıra
                          // değişince ya da soldaki sekme kapanınca oturumu sıfırlardı.
                          key: GlobalObjectKey(session),
                          profile: session.profile,
                          snippetService: snippetService,
                          onConnectionChanged: (connected) => session.connected = connected,
                          onOpenFiles: (profile) => _openFiles(context, profile),
                          onOpenServerOps: (profile, run) => _openServerOps(context, profile, run),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar({required this.workspace, required this.onAdd});

  final WorkspaceController workspace;
  final VoidCallback onAdd;

  Future<void> _close(BuildContext context, TerminalSession session) async {
    if (session.connected && !await confirmCloseTab(context, session.title)) return;
    workspace.close(session.id);
  }

  Future<void> _showMenu(BuildContext context, TerminalSession session) async {
    final index = workspace.sessions.indexOf(session);
    final action = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: AppColors.card,
      showDragHandle: true,
      builder: (context) {
        Widget item(String value, IconData icon, String label, {bool danger = false}) => ListTile(
              leading: Icon(icon, color: danger ? AppColors.danger : AppColors.textMuted),
              title: Text(label, style: TextStyle(color: danger ? AppColors.danger : AppColors.text)),
              onTap: () => Navigator.pop(context, value),
            );

        return SafeArea(
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                item('rename', Icons.drive_file_rename_outline, tr('Sekmeyi yeniden adlandır')),
                if (index > 0) item('left', Icons.arrow_back, tr('Sola taşı')),
                if (index < workspace.sessions.length - 1) item('right', Icons.arrow_forward, tr('Sağa taşı')),
                item('close', Icons.close, tr('Sekmeyi kapat'), danger: true),
              ],
            ),
          ),
        );
      },
    );
    if (!context.mounted) return;

    switch (action) {
      case 'rename':
        final name = await promptSftpText(
          context,
          title: tr('Sekmeyi yeniden adlandır'),
          label: tr('Sekme adı'),
          initial: session.title,
          confirmLabel: tr('Kaydet'),
        );
        if (name != null) workspace.rename(session.id, name);
      case 'left':
        workspace.move(session.id, -1);
      case 'right':
        workspace.move(session.id, 1);
      case 'close':
        await _close(context, session);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppColors.terminalTabBg,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final session in workspace.sessions)
                    _Tab(
                      title: session.title,
                      active: session.id == workspace.activeId,
                      onTap: () => workspace.select(session.id),
                      onLongPress: () => _showMenu(context, session),
                      onClose: () => _close(context, session),
                    ),
                ],
              ),
            ),
          ),
          IconButton(
            tooltip: tr('Yeni sekme'),
            onPressed: onAdd,
            icon: Icon(Icons.add, color: AppColors.green),
          ),
        ],
      ),
    );
  }
}

class _Tab extends StatelessWidget {
  const _Tab({
    required this.title,
    required this.active,
    required this.onTap,
    required this.onLongPress,
    required this.onClose,
  });

  final String title;
  final bool active;
  final VoidCallback onTap;
  final VoidCallback onLongPress;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: Material(
        color: active ? AppColors.terminalBg : Colors.transparent,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          onTap: onTap,
          onLongPress: onLongPress,
          borderRadius: BorderRadius.circular(10),
          child: Container(
            constraints: const BoxConstraints(maxWidth: 180),
            padding: const EdgeInsets.only(left: 12, right: 2),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: active ? AppColors.green.withValues(alpha: 0.6) : AppColors.border),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: active ? AppColors.green : AppColors.textMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: tr('Sekmeyi kapat'),
                  onPressed: onClose,
                  icon: Icon(Icons.close, size: 16, color: AppColors.textMuted),
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(minWidth: 32, minHeight: 36),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
