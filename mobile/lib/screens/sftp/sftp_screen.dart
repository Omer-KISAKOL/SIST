import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../../i18n/i18n.dart';
import '../../models/server_profile.dart';
import '../../services/sftp_service.dart';
import '../../theme/app_theme.dart';
import 'sftp_controller.dart';
import 'sftp_dialogs.dart';
import 'sftp_entry_tile.dart';
import 'sftp_path_bar.dart';
import 'sftp_sheets.dart';
import 'sftp_text_editor_screen.dart';
import 'sftp_transfer_bar.dart';
import 'sftp_utils.dart';

/// Sunucudaki dosyalara göz atmak için tam ekran SFTP dosya yöneticisi.
class SftpScreen extends StatefulWidget {
  const SftpScreen({super.key, required this.profile});

  final ServerProfile profile;

  @override
  State<SftpScreen> createState() => _SftpScreenState();
}

class _SftpScreenState extends State<SftpScreen> {
  late final SftpController _c;

  @override
  void initState() {
    super.initState();
    _c = SftpController(widget.profile)..onMessage = _toast;
    _c.connect();
  }

  @override
  void dispose() {
    _c.onMessage = null;
    _c.dispose();
    super.dispose();
  }

  void _toast(String message, {bool error = false}) {
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          behavior: SnackBarBehavior.floating,
          backgroundColor: error ? AppColors.danger.withValues(alpha: 0.92) : null,
          duration: Duration(seconds: error ? 5 : 3),
        ),
      );
  }

  // ---- Eylemler -----------------------------------------------------------

  Future<void> _runEntryAction(SftpEntry entry, SftpEntryAction action) async {
    switch (action) {
      case SftpEntryAction.open:
        await _c.openEntry(entry);
      case SftpEntryAction.edit:
        await Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => SftpTextEditorScreen(controller: _c, entry: entry),
          ),
        );
        if (mounted) await _c.refresh();
      case SftpEntryAction.download:
        await _download([entry]);
      case SftpEntryAction.rename:
        await _rename(entry);
      case SftpEntryAction.chmod:
        await _chmod([entry]);
      case SftpEntryAction.copyPath:
        await Clipboard.setData(ClipboardData(text: entry.path));
        _toast(tr('Yol panoya kopyalandı.'));
      case SftpEntryAction.select:
        _c.selectOnly(entry);
      case SftpEntryAction.delete:
        await _delete([entry]);
    }
  }

  Future<void> _showEntrySheet(SftpEntry entry) async {
    final action = await showSftpEntrySheet(context, entry);
    if (action == null || !mounted) return;
    await _runEntryAction(entry, action);
  }

  Future<void> _onTap(SftpEntry entry) async {
    if (_c.inSelectionMode) {
      _c.toggleSelection(entry);
    } else if (entry.isNavigable) {
      await _c.openEntry(entry);
    } else {
      await _showEntrySheet(entry);
    }
  }

  Future<void> _newFolder() async {
    final name = await promptSftpName(context, title: tr('Yeni klasör'), confirmLabel: tr('Oluştur'));
    if (name == null || !mounted) return;
    await _c.createFolder(name);
  }

  Future<void> _rename(SftpEntry entry) async {
    final name = await promptSftpName(
      context,
      title: tr('Yeniden adlandır'),
      initial: entry.name,
      confirmLabel: tr('Kaydet'),
      selectStemOnly: !entry.isNavigable,
    );
    if (name == null || name == entry.name || !mounted) return;
    await _c.rename(entry, name);
  }

  Future<void> _delete(List<SftpEntry> entries) async {
    if (entries.isEmpty) return;
    final hasDir = entries.any((e) => e.isDirectory);
    final head = entries.length == 1
        ? tr('"{name}" silinecek.', {'name': entries.first.name})
        : tr('{count} öğe silinecek.', {'count': entries.length});
    final dirNote = !hasDir
        ? ''
        : ' ${entries.length == 1 ? tr('Klasörün içindeki her şey de silinir.') : tr('Klasörlerin içindeki her şey de silinir.')}';
    final message = '$head$dirNote';
    final ok = await confirmSftp(
      context,
      title: tr('Silinsin mi?'),
      message: '$message ${tr('Bu işlem geri alınamaz.')}',
      confirmLabel: tr('Sil'),
      destructive: true,
    );
    if (!ok || !mounted) return;
    await _c.deleteEntries(entries);
  }

  Future<void> _chmod(List<SftpEntry> entries) async {
    if (entries.isEmpty) return;
    final bits = await showSftpChmodDialog(
      context,
      initialBits: entries.first.permissionBits ?? 420, // 0644
      subject: entries.length == 1 ? entries.first.name : tr('{count} öğe', {'count': entries.length}),
    );
    if (bits == null || !mounted) return;
    await _c.chmod(entries, bits);
  }

  Future<void> _upload() async {
    if (_c.operating) return;
    FilePickerResult? result;
    try {
      result = await FilePicker.platform.pickFiles(allowMultiple: true, withReadStream: true);
    } catch (error) {
      _toast(tr('Dosya seçici açılamadı: {error}', {'error': error}), error: true);
      return;
    }
    if (result == null || result.files.isEmpty || !mounted) return;

    final items = <SftpUploadItem>[];
    for (final file in result.files) {
      final path = file.path;
      final stream = file.readStream;
      if (path == null && stream == null) continue;
      items.add(SftpUploadItem(
        name: file.name,
        size: file.size,
        open: () => path != null ? File(path).openRead() : stream!,
      ));
    }
    if (items.isEmpty) {
      _toast(tr('Seçilen dosyalar okunamadı.'), error: true);
      return;
    }

    final conflicts = items.where((i) => _c.hasEntryNamed(i.name)).map((i) => i.name).toList();
    if (conflicts.isNotEmpty) {
      final names = conflicts.take(3).join(', ');
      final preview = conflicts.length > 3
          ? tr('{files} ve {count} dosya daha', {'files': names, 'count': conflicts.length - 3})
          : names;
      final ok = await confirmSftp(
        context,
        title: tr('Üzerine yazılsın mı?'),
        message: tr('Bu klasörde zaten var: {files}. Yüklemeye devam ederseniz üzerine yazılır.', {'files': preview}),
        confirmLabel: tr('Üzerine yaz'),
        destructive: true,
      );
      if (!ok || !mounted) return;
    }

    await _c.upload(items);
  }

  Future<void> _download(List<SftpEntry> entries) async {
    final result = await _c.download(entries);
    if (result == null || result.paths.isEmpty || !mounted) return;

    final shareable = result.paths.where((p) => FileSystemEntity.typeSync(p) == FileSystemEntityType.file).toList();
    final folder = File(result.paths.first).parent.path;
    final message = result.paths.length == 1
        ? tr('İndirildi: {path}', {'path': result.paths.first})
        : tr('{count} öğe indirildi: {folder}', {'count': result.paths.length, 'folder': folder});

    final messenger = ScaffoldMessenger.of(context);
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 10),
          action: shareable.isEmpty
              ? null
              : SnackBarAction(
                  label: tr('Paylaş / Kaydet'),
                  onPressed: () => _share(shareable),
                ),
        ),
      );
  }

  Future<void> _share(List<String> paths) async {
    try {
      final box = context.findRenderObject() as RenderBox?;
      final origin = box == null ? null : box.localToGlobal(Offset.zero) & box.size;
      await SharePlus.instance.share(
        ShareParams(files: [for (final p in paths) XFile(p)], sharePositionOrigin: origin),
      );
    } catch (error) {
      _toast(tr('Paylaşım açılamadı: {error}', {'error': error}), error: true);
    }
  }

  Future<void> _goToPath() async {
    final target = await promptSftpText(
      context,
      title: tr('Yola git'),
      label: tr('Klasör yolu'),
      initial: _c.path,
      confirmLabel: tr('Git'),
      validator: (v) => v.trim().isEmpty ? tr('Yol boş olamaz.') : null,
    );
    if (target == null || !mounted) return;
    await _c.navigate(target);
  }

  Future<void> _create(SftpCreateAction action) async {
    switch (action) {
      case SftpCreateAction.newFolder:
        await _newFolder();
      case SftpCreateAction.upload:
        await _upload();
    }
  }

  /// Geri tuşu önce seçimi kapatır; süren aktarım varsa çıkmadan önce sorar.
  Future<void> _onBack() async {
    if (_c.inSelectionMode && !_c.operating) {
      _c.clearSelection();
      return;
    }
    if (_c.operating) {
      final leave = await confirmSftp(
        context,
        title: tr('Aktarım sürüyor'),
        message: tr('Çıkarsanız devam eden işlem yarıda kesilir.'),
        confirmLabel: tr('Çık'),
        destructive: true,
      );
      if (!leave || !mounted) return;
    }
    Navigator.of(context).pop();
  }

  // ---- Arayüz -------------------------------------------------------------

  PreferredSizeWidget _buildAppBar() {
    if (_c.inSelectionMode) {
      final selected = _c.selectedEntries;
      return AppBar(
        leading: IconButton(
          tooltip: tr('Seçimi kapat'),
          icon: const Icon(Icons.close),
          onPressed: _c.clearSelection,
        ),
        title: Text(tr('{count} seçili', {'count': _c.selectedCount})),
        actions: [
          IconButton(
            tooltip: tr('Tümünü seç'),
            icon: const Icon(Icons.select_all),
            onPressed: _c.selectAll,
          ),
          IconButton(
            tooltip: tr('İndir'),
            icon: const Icon(Icons.download),
            onPressed: _c.operating ? null : () => _download(selected),
          ),
          IconButton(
            tooltip: tr('Sil'),
            icon: Icon(Icons.delete_outline, color: AppColors.danger),
            onPressed: _c.operating ? null : () => _delete(selected),
          ),
          PopupMenuButton<String>(
            onSelected: (value) {
              if (value == 'chmod') _chmod(selected);
              if (value == 'rename' && selected.length == 1) _rename(selected.first);
            },
            itemBuilder: (_) => [
              PopupMenuItem(value: 'chmod', child: Text(tr('İzinleri değiştir'))),
              if (selected.length == 1) PopupMenuItem(value: 'rename', child: Text(tr('Yeniden adlandır'))),
            ],
          ),
        ],
      );
    }

    final ready = _c.phase == SftpPhase.ready;
    return AppBar(
      titleSpacing: 0,
      title: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(widget.profile.name, style: const TextStyle(fontSize: 17), overflow: TextOverflow.ellipsis),
          Text(
            '${widget.profile.username}@${widget.profile.host}',
            style: TextStyle(fontSize: 12, color: AppColors.textMuted, fontWeight: FontWeight.w400),
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
      actions: ready
          ? [
              PopupMenuButton<SftpSortKey>(
                tooltip: tr('Sırala'),
                icon: const Icon(Icons.sort),
                onSelected: _c.setSortKey,
                itemBuilder: (_) => [
                  for (final key in SftpSortKey.values)
                    PopupMenuItem(
                      value: key,
                      child: Row(
                        children: [
                          SizedBox(
                            width: 24,
                            child: _c.sort.key == key
                                ? Icon(_c.sort.ascending ? Icons.arrow_upward : Icons.arrow_downward, size: 18)
                                : null,
                          ),
                          Text(sftpSortLabel(key)),
                        ],
                      ),
                    ),
                ],
              ),
              PopupMenuButton<String>(
                onSelected: (value) {
                  switch (value) {
                    case 'refresh':
                      _c.refresh();
                    case 'hidden':
                      _c.setShowHidden(!_c.showHidden);
                    case 'goto':
                      _goToPath();
                    case 'select':
                      if (_c.visibleEntries.isNotEmpty) _c.selectAll();
                  }
                },
                itemBuilder: (_) => [
                  PopupMenuItem(value: 'refresh', child: Text(tr('Yenile'))),
                  PopupMenuItem(
                    value: 'hidden',
                    child: Text(_c.showHidden ? tr('Gizli dosyaları gizle') : tr('Gizli dosyaları göster')),
                  ),
                  PopupMenuItem(value: 'goto', child: Text(tr('Yola git…'))),
                  PopupMenuItem(value: 'select', child: Text(tr('Tümünü seç'))),
                ],
              ),
            ]
          : null,
    );
  }

  Widget _buildBody() {
    switch (_c.phase) {
      case SftpPhase.connecting:
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const CircularProgressIndicator(),
              const SizedBox(height: 16),
              Text(tr('{host} sunucusuna bağlanılıyor…', {'host': widget.profile.host}),
                  style: TextStyle(color: AppColors.textMuted)),
            ],
          ),
        );
      case SftpPhase.failed:
        return _ErrorState(
          message: _c.connectError ?? tr('Bağlantı kurulamadı.'),
          actionLabel: tr('Yeniden bağlan'),
          onAction: _c.connect,
        );
      case SftpPhase.ready:
        return _buildBrowser();
    }
  }

  Widget _buildBrowser() {
    final entries = _c.visibleEntries;
    final folderCount = entries.where((e) => e.isNavigable).length;

    Widget list;
    if (_c.listError != null && entries.isEmpty) {
      list = _ErrorState(
        message: _c.listError!,
        actionLabel: tr('Tekrar dene'),
        onAction: _c.refresh,
      );
    } else if (entries.isEmpty) {
      list = ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          const SizedBox(height: 120),
          Icon(Icons.folder_open, size: 48, color: AppColors.textMuted),
          const SizedBox(height: 12),
          Center(
            child: Text(
              _c.loading ? tr('Yükleniyor…') : tr('Bu klasör boş.'),
              style: TextStyle(color: AppColors.textMuted),
            ),
          ),
        ],
      );
    } else {
      list = ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(bottom: 88),
        itemCount: entries.length,
        separatorBuilder: (context, index) => Divider(height: 1, color: AppColors.border.withValues(alpha: 0.6)),
        itemBuilder: (context, index) {
          final entry = entries[index];
          return SftpEntryTile(
            key: ValueKey(entry.path),
            entry: entry,
            selected: _c.isSelected(entry),
            selectionMode: _c.inSelectionMode,
            onTap: () => _onTap(entry),
            onLongPress: () {
              HapticFeedback.selectionClick();
              _c.toggleSelection(entry);
            },
            onMore: () => _showEntrySheet(entry),
          );
        },
      );
    }

    return Column(
      children: [
        SftpPathBar(
          path: _c.path,
          canGoBack: _c.canGoBack,
          canGoForward: _c.canGoForward,
          canGoUp: _c.canGoUp,
          onBack: _c.goBack,
          onForward: _c.goForward,
          onUp: _c.goUp,
          onNavigate: _c.navigate,
          onEditPath: _goToPath,
        ),
        SizedBox(
          height: 3,
          child: (_c.loading || _c.busy) ? const LinearProgressIndicator(minHeight: 3) : null,
        ),
        if (_c.busyLabel != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Row(
              children: [
                Expanded(child: Text(_c.busyLabel!, style: Theme.of(context).textTheme.bodySmall)),
                if (_c.busyCancellable) TextButton(onPressed: _c.cancelTransfer, child: Text(tr('İptal'))),
              ],
            ),
          ),
        if (_c.listError != null && entries.isNotEmpty)
          Container(
            width: double.infinity,
            color: AppColors.danger.withValues(alpha: 0.12),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Text(_c.listError!, style: TextStyle(color: AppColors.danger, fontSize: 13)),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 4),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Text(
              _c.showHidden
                  ? tr('{folders} klasör, {files} dosya',
                      {'folders': folderCount, 'files': entries.length - folderCount})
                  : tr('{folders} klasör, {files} dosya (gizli dosyalar kapalı)', {
                      'folders': folderCount,
                      'files': entries.length - folderCount,
                    }),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _c.refresh,
            child: list,
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _c,
      builder: (context, child) {
        return PopScope(
          canPop: false,
          onPopInvokedWithResult: (didPop, result) {
            if (!didPop) _onBack();
          },
          child: Scaffold(
            appBar: _buildAppBar(),
            body: _buildBody(),
            floatingActionButton: _c.phase == SftpPhase.ready && !_c.inSelectionMode
                ? FloatingActionButton(
                    tooltip: tr('Ekle'),
                    onPressed: _c.operating
                        ? null
                        : () async {
                            final action = await showSftpCreateSheet(context);
                            if (action != null && mounted) await _create(action);
                          },
                    child: const Icon(Icons.add),
                  )
                : null,
            bottomNavigationBar: ValueListenableBuilder<SftpTransferInfo?>(
              valueListenable: _c.transfer,
              builder: (context, info, child) {
                if (info == null) return const SizedBox.shrink();
                return SftpTransferBar(info: info, onCancel: _c.cancelTransfer);
              },
            ),
          ),
        );
      },
    );
  }
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({required this.message, required this.actionLabel, required this.onAction});

  final String message;
  final String actionLabel;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline, size: 44, color: AppColors.danger),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center, style: TextStyle(color: AppColors.text)),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: onAction,
              icon: const Icon(Icons.refresh),
              label: Text(actionLabel),
            ),
          ],
        ),
      ),
    );
  }
}
