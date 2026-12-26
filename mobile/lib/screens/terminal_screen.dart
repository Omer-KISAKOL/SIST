import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:xterm/xterm.dart';

import '../i18n/i18n.dart';
import '../models/server_profile.dart';
import '../services/command_queue.dart';
import '../services/snippet_service.dart';
import '../services/ssh_connector.dart';
import '../services/ssh_service.dart';
import '../services/terminal_search.dart';
import '../services/terminal_settings.dart';
import '../services/terminal_text.dart';
import '../theme/app_theme.dart';
import '../theme/terminal_theme.dart';
import '../widgets/snippet_panel.dart';
import '../widgets/terminal_keys_bar.dart';
import '../widgets/terminal_search_bar.dart';

/// Tek bir SSH oturumunun terminal içeriği. Sekme çubuğunu çalışma alanı çizer;
/// bu widget sekme gizlendiğinde de bağlı kalır (IndexedStack içinde).
class TerminalPanel extends StatefulWidget {
  const TerminalPanel({
    super.key,
    required this.profile,
    this.snippetService,
    this.onConnectionChanged,
    this.onOpenFiles,
    this.onOpenServerOps,
  });

  final ServerProfile profile;
  final SnippetService? snippetService;

  /// Oturum bağlandığında ya da koptuğunda çağrılır.
  final void Function(bool connected)? onConnectionChanged;

  /// SFTP dosya yöneticisini açar.
  final void Function(ServerProfile profile)? onOpenFiles;

  /// Sunucu operasyonları ekranını açar; `runCommand` terminale komut yazar.
  final void Function(ServerProfile profile, void Function(String command) runCommand)? onOpenServerOps;

  @override
  State<TerminalPanel> createState() => _TerminalPanelState();
}

class _TerminalPanelState extends State<TerminalPanel> {
  final _terminal = Terminal(maxLines: TerminalSettingsController.instance.value.scrollback);
  final _terminalController = TerminalController();
  final _terminalFocus = FocusNode();
  final _terminalScroll = ScrollController();
  final _terminalViewKey = GlobalKey<TerminalViewState>();
  late final _search = TerminalSearch(
    terminal: _terminal,
    controller: _terminalController,
    reveal: _revealLine,
    color: () => AppColors.green.withValues(alpha: 0.3),
    activeColor: () => Colors.orange.withValues(alpha: 0.6),
  );
  SshService _sshService = SshService();
  late final CommandQueue _queue;
  bool _connecting = true;
  bool _disconnected = false;
  bool _snippetPanelOpen = false;
  bool _ctrlActive = false;
  bool _searchOpen = false;
  Offset? _tapOrigin;
  Duration _tapStart = Duration.zero;
  String? _error;
  bool _passwordMayHelp = false;
  late ServerProfile _profile = widget.profile;

  @override
  void initState() {
    super.initState();
    _queue = CommandQueue(
      // nano/vim gibi alternatif ekran kullanan uygulamalarda girdi kuyruğa alınmaz.
      shouldBypass: () => _terminal.isUsingAltBuffer,
      // Toplu komutlar takip/onay penceresi olmadan sırayla çalışır.
      autoRun: true,
    );
    _queue.bindSend((data) => _sshService.write(data));
    _terminalFocus.addListener(_onTerminalFocusChanged);
    _connect();
  }

  Future<void> _connect() async {
    try {
      _terminal.write('${tr('Bağlanılıyor...')}\r\n');

      await _sshService.connect(
        profile: _profile,
        onOutput: (data) {
          _queue.observeOutput(data);
          _terminal.write(data);
        },
        onDone: () {
          if (!mounted) return;
          _queue.cancel();
          widget.onConnectionChanged?.call(false);
          setState(() => _disconnected = true);
        },
        cols: _terminal.viewWidth,
        rows: _terminal.viewHeight,
      );

      _terminal.buffer.clear();
      _terminal.buffer.setCursor(0, 0);

      _terminal.onResize = (width, height, pixelWidth, pixelHeight) {
        _sshService.resizeTerminal(width, height, pixelWidth, pixelHeight);
      };

      _terminal.onOutput = _onTerminalOutput;

      if (mounted) {
        widget.onConnectionChanged?.call(true);
        setState(() => _connecting = false);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _connecting = false;
        _passwordMayHelp = error is SshConnectException && error.passwordMayHelp;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  /// Ctrl tuşu çubuktan "yapışkan" olarak açıldıysa bir sonraki harf kontrol koduna çevrilir.
  void _onTerminalOutput(String data) {
    if (_ctrlActive && data.length == 1) {
      final code = data.toLowerCase().codeUnitAt(0);
      if (code >= 97 && code <= 122) {
        data = String.fromCharCode(code - 96);
      } else if (data == '[') {
        data = '\u001b';
      }
      setState(() => _ctrlActive = false);
    }
    _queue.handleInput(data);
  }

  Future<void> _reconnect() async {
    widget.onConnectionChanged?.call(false);
    await _sshService.disconnect();
    _sshService = SshService();
    _queue.cancel();
    _terminal.buffer.clear();
    _terminal.buffer.setCursor(0, 0);

    setState(() {
      _connecting = true;
      _disconnected = false;
      _error = null;
    });

    await _connect();
  }

  /// Parolasız deneme reddedilince parola sorup yeniden bağlanır.
  Future<void> _connectWithPassword() async {
    final controller = TextEditingController();
    final password = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Parola gerekli')),
        content: TextField(
          controller: controller,
          obscureText: true,
          autofocus: true,
          decoration: InputDecoration(labelText: tr('SSH parolası')),
          onSubmitted: (value) => Navigator.pop(context, value),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('İptal'))),
          FilledButton(
            onPressed: () => Navigator.pop(context, controller.text),
            child: Text(tr('Bağlan')),
          ),
        ],
      ),
    );
    controller.dispose();
    if (password == null || password.isEmpty || !mounted) return;
    _profile = _profile.withPassword(password);
    await _reconnect();
  }

  Future<void> _disconnect() async {
    _queue.cancel();
    widget.onConnectionChanged?.call(false);
    await _sshService.disconnect();
    if (mounted) setState(() => _disconnected = true);
  }

  void _applySnippet(String content, {required bool appendNewline}) {
    _queue.handleInput(appendNewline ? '$content\n' : content, autoStart: appendNewline);
  }

  /// Sunucu operasyonlarından seçilen komut terminale yazılır ve çalıştırılır.
  void _runCommand(String command) {
    _queue.handleInput('$command\n', autoStart: true);
  }

  /// Terminale dokunulup klavye açıldığında snippet paneli kapanır; ikisi aynı anda
  /// ekranı kaplamasın.
  void _onTerminalFocusChanged() {
    if (_terminalFocus.hasFocus && _snippetPanelOpen && mounted) {
      setState(() => _snippetPanelOpen = false);
    }
  }

  void _toggleSnippets() {
    if (widget.snippetService == null) return;
    final open = !_snippetPanelOpen;
    // Panel açılırken klavyeyi kapat.
    if (open) {
      _terminalFocus.unfocus();
      FocusManager.instance.primaryFocus?.unfocus();
    }
    setState(() => _snippetPanelOpen = open);
  }

  void _sendKey(String name) {
    const keys = {
      'esc': TerminalKey.escape,
      'tab': TerminalKey.tab,
      'up': TerminalKey.arrowUp,
      'down': TerminalKey.arrowDown,
      'left': TerminalKey.arrowLeft,
      'right': TerminalKey.arrowRight,
      'home': TerminalKey.home,
      'end': TerminalKey.end,
      'pageUp': TerminalKey.pageUp,
      'pageDown': TerminalKey.pageDown,
    };
    final key = keys[name];
    if (key != null) _terminal.keyInput(key, ctrl: _ctrlActive);
    if (_ctrlActive) setState(() => _ctrlActive = false);
  }

  void _sendText(String text) {
    _onTerminalOutput(text);
  }

  void _copy() {
    final selection = _terminalController.selection;
    if (selection == null) {
      _toast(tr('Kopyalamak için terminalde metni uzun basarak seçin.'));
      return;
    }
    final text = _terminal.buffer.getText(selection);
    Clipboard.setData(ClipboardData(text: text));
    _terminalController.clearSelection();
    _toast(tr('Kopyalandı.'));
  }

  Future<void> _paste() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final text = data?.text;
    if (text == null || text.isEmpty) return;
    _terminal.paste(text);
  }

  void _clear() {
    // Ekranı ve imleç satırını temizleyip kabuğa yeni bir istem çizdirir.
    _terminal.write('\u001b[2J\u001b[3J\u001b[H');
    _queue.handleInput('\u000c');
  }

  void _selectAll() {
    final lines = _terminal.buffer.lines;
    // İmlecin altındaki boş satırlar seçime katılmaz.
    var last = lines.length - 1;
    while (last > 0 && lines[last].getTrimmedLength() == 0) {
      last -= 1;
    }
    _terminalController.setSelection(
      lines[0].createAnchor(0),
      lines[last].createAnchor(lines[last].getTrimmedLength()),
      mode: SelectionMode.line,
    );
  }

  void _toggleSearch() {
    if (_searchOpen) _search.clear();
    setState(() => _searchOpen = !_searchOpen);
  }

  void _revealLine(int line) {
    // Klavye açılıp alan daraldıysa konum yeni ölçülerle hesaplanır.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final view = _terminalViewKey.currentState;
      if (!mounted || view == null || !_terminalScroll.hasClients) return;
      final position = _terminalScroll.position;
      final lineHeight = view.renderTerminal.lineHeight;
      final top = line * lineHeight;
      if (top >= position.pixels && top + lineHeight <= position.pixels + position.viewportDimension) return;
      _terminalScroll.jumpTo(
        (top - position.viewportDimension / 2).clamp(0.0, position.maxScrollExtent),
      );
    });
    WidgetsBinding.instance.scheduleFrame();
  }

  // xterm 4.0.0 `onTapUp` geri çağrısını hiç tetiklemediği için dokunma ham olaylardan algılanır.
  void _onPointerDown(PointerDownEvent event) {
    final selecting = _terminalController.selection != null;
    _tapOrigin = selecting || _tapOrigin != null ? null : event.position;
    _tapStart = event.timeStamp;
  }

  void _onPointerUp(PointerUpEvent event) {
    final origin = _tapOrigin;
    _tapOrigin = null;
    if (origin == null) return;
    if ((event.position - origin).distance > kTouchSlop) return;
    if (event.timeStamp - _tapStart > const Duration(milliseconds: 300)) return;
    // Fareyi kendisi yöneten uygulamalarda (htop, vim) dokunma uygulamaya aittir.
    if (_terminal.mouseMode != MouseMode.none) return;

    final view = _terminalViewKey.currentState;
    if (view == null) return;
    final render = view.renderTerminal;
    final link = linkAt(_terminal.buffer, render.getCellOffset(render.globalToLocal(event.position)));
    if (link != null) _showLinkSheet(link);
  }

  Future<void> _showLinkSheet(String link) async {
    _terminalFocus.unfocus();
    final open = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: AppColors.card,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Text(link, maxLines: 4, overflow: TextOverflow.ellipsis),
            ),
            ListTile(
              leading: const Icon(Icons.open_in_new),
              title: Text(tr('Bağlantıyı aç')),
              onTap: () => Navigator.pop(context, true),
            ),
            ListTile(
              leading: const Icon(Icons.copy),
              title: Text(tr('Bağlantıyı kopyala')),
              onTap: () => Navigator.pop(context, false),
            ),
          ],
        ),
      ),
    );
    if (open == null || !mounted) return;

    if (!open) {
      await Clipboard.setData(ClipboardData(text: link));
      if (mounted) _toast(tr('Kopyalandı.'));
      return;
    }

    var launched = false;
    try {
      launched = await launchUrl(Uri.parse(link), mode: LaunchMode.externalApplication);
    } catch (_) {
      // Bağlantıyı açacak uygulama yok.
    }
    if (!launched && mounted) _toast(tr('Bağlantı açılamadı.'));
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message), duration: const Duration(seconds: 2)));
  }

  @override
  void dispose() {
    _queue.dispose();
    _terminalFocus.removeListener(_onTerminalFocusChanged);
    _terminalFocus.dispose();
    _search.dispose();
    _terminalScroll.dispose();
    _terminalController.dispose();
    _sshService.disconnect();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final snippetService = widget.snippetService;
    final ready = !_connecting && _error == null;

    return LayoutBuilder(builder: (context, constraints) {
      // Klavye açıkken alan daralır; panel kullanılabilir yüksekliğin bir kısmını geçmesin.
      final panelHeight = (constraints.maxHeight * 0.4).clamp(120.0, 360.0);

      return Column(
        children: [
          Expanded(
            child: _connecting
                ? Center(child: CircularProgressIndicator(color: AppColors.green))
                : _error != null
                    ? _ErrorView(
                        message: _error!,
                        onReconnect: _reconnect,
                        onPassword: _passwordMayHelp ? _connectWithPassword : null,
                      )
                    : Container(
                        color: AppColors.terminalBg,
                        child: Column(
                          children: [
                            if (_disconnected)
                              _DisconnectedBanner(onReconnect: _reconnect),
                            if (_searchOpen) TerminalSearchBar(search: _search, onClose: _toggleSearch),
                            Expanded(
                              child: ClipRect(
                                child: Listener(
                                  onPointerDown: _onPointerDown,
                                  onPointerUp: _onPointerUp,
                                  onPointerCancel: (_) => _tapOrigin = null,
                                  child: ListenableBuilder(
                                    listenable: TerminalSettingsController.instance,
                                    builder: (context, _) => TerminalView(
                                      _terminal,
                                      key: _terminalViewKey,
                                      controller: _terminalController,
                                      scrollController: _terminalScroll,
                                      focusNode: _terminalFocus,
                                      autofocus: false,
                                      theme: buildTerminalTheme(),
                                      textStyle:
                                          buildTerminalStyle(TerminalSettingsController.instance.value.fontSize),
                                      backgroundOpacity: 1,
                              ),
                            ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
          ),
          if (ready && _snippetPanelOpen && snippetService != null)
            SnippetPanel(
              snippetService: snippetService,
              mode: SnippetPanelMode.terminal,
              onApply: _applySnippet,
              compact: true,
              height: panelHeight,
              onClose: () => setState(() => _snippetPanelOpen = false),
            ),
          if (ready && !_disconnected)
            TerminalKeysBar(
              ctrlActive: _ctrlActive,
              onToggleCtrl: () => setState(() => _ctrlActive = !_ctrlActive),
              onKey: _sendKey,
              onText: _sendText,
            ),
          if (ready)
            _TerminalToolbar(
              snippetsOpen: _snippetPanelOpen,
              onOpenSnippets: snippetService == null ? null : _toggleSnippets,
              onOpenFiles: widget.onOpenFiles == null ? null : () => widget.onOpenFiles!(_profile),
              onOpenServerOps: widget.onOpenServerOps == null
                  ? null
                  : () => widget.onOpenServerOps!(_profile, _runCommand),
              searchOpen: _searchOpen,
              onSearch: _toggleSearch,
              onSelectAll: _selectAll,
              onCopy: _copy,
              onPaste: _paste,
              onClear: _clear,
              onReconnect: _reconnect,
              onDisconnect: _disconnected ? null : _disconnect,
            ),
        ],
      );
    });
  }
}

class _ErrorView extends StatelessWidget {
  const _ErrorView({required this.message, required this.onReconnect, this.onPassword});

  final String message;
  final VoidCallback onReconnect;
  final VoidCallback? onPassword;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(message, textAlign: TextAlign.center, style: TextStyle(color: AppColors.danger)),
            const SizedBox(height: 16),
            if (onPassword != null) ...[
              FilledButton.icon(
                onPressed: onPassword,
                icon: const Icon(Icons.password),
                label: Text(tr('Parola ile bağlan')),
              ),
              const SizedBox(height: 8),
            ],
            OutlinedButton.icon(
              onPressed: onReconnect,
              icon: const Icon(Icons.refresh),
              label: Text(tr('Yeniden bağlan')),
            ),
          ],
        ),
      ),
    );
  }
}

class _DisconnectedBanner extends StatelessWidget {
  const _DisconnectedBanner({required this.onReconnect});

  final VoidCallback onReconnect;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppColors.danger.withValues(alpha: 0.16),
      padding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
      child: Row(
        children: [
          Icon(Icons.link_off, size: 16, color: AppColors.danger),
          const SizedBox(width: 8),
          Expanded(child: Text(tr('Bağlantı kesildi'), style: TextStyle(color: AppColors.danger))),
          TextButton(onPressed: onReconnect, child: Text(tr('Yeniden bağlan'))),
        ],
      ),
    );
  }
}

class _TerminalToolbar extends StatelessWidget {
  const _TerminalToolbar({
    required this.snippetsOpen,
    required this.searchOpen,
    required this.onSearch,
    required this.onSelectAll,
    required this.onCopy,
    required this.onPaste,
    required this.onClear,
    required this.onReconnect,
    this.onOpenSnippets,
    this.onOpenFiles,
    this.onOpenServerOps,
    this.onDisconnect,
  });

  final bool snippetsOpen;
  final bool searchOpen;
  final VoidCallback onSearch;
  final VoidCallback onSelectAll;
  final VoidCallback? onOpenSnippets;
  final VoidCallback? onOpenFiles;
  final VoidCallback? onOpenServerOps;
  final VoidCallback onCopy;
  final VoidCallback onPaste;
  final VoidCallback onClear;
  final VoidCallback onReconnect;
  final VoidCallback? onDisconnect;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppColors.terminalTabBg,
      height: 48,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        children: [
          if (onOpenSnippets != null)
            _ToolButton(
              icon: Icons.data_object,
              label: tr('Snippet'),
              active: snippetsOpen,
              onTap: onOpenSnippets!,
            ),
          if (onOpenFiles != null)
            _ToolButton(icon: Icons.folder_outlined, label: tr('Dosyalar'), onTap: onOpenFiles!),
          if (onOpenServerOps != null)
            _ToolButton(icon: Icons.monitor_heart_outlined, label: tr('Sunucu'), onTap: onOpenServerOps!),
          _ToolButton(icon: Icons.search, label: tr('Ara'), active: searchOpen, onTap: onSearch),
          _ToolButton(icon: Icons.select_all, label: tr('Tümünü seç'), onTap: onSelectAll),
          _ToolButton(icon: Icons.copy, label: tr('Kopyala'), onTap: onCopy),
          _ToolButton(icon: Icons.paste, label: tr('Yapıştır'), onTap: onPaste),
          _ToolButton(icon: Icons.cleaning_services_outlined, label: tr('Temizle'), onTap: onClear),
          _ToolButton(
            icon: Icons.text_decrease,
            label: tr('Yazıyı küçült'),
            onTap: () => TerminalSettingsController.instance.changeFontSize(-1),
          ),
          _ToolButton(
            icon: Icons.text_increase,
            label: tr('Yazıyı büyüt'),
            onTap: () => TerminalSettingsController.instance.changeFontSize(1),
          ),
          _ToolButton(icon: Icons.refresh, label: tr('Yeniden bağlan'), onTap: onReconnect),
          if (onDisconnect != null)
            _ToolButton(icon: Icons.link_off, label: tr('Bağlantıyı kes'), onTap: onDisconnect!, danger: true),
        ],
      ),
    );
  }
}

class _ToolButton extends StatelessWidget {
  const _ToolButton({
    required this.icon,
    required this.label,
    required this.onTap,
    this.active = false,
    this.danger = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool active;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final color = danger ? AppColors.danger : AppColors.green;

    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: Material(
        color: active ? color.withValues(alpha: 0.18) : AppColors.terminalBg,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(10),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: [
                Icon(icon, size: 16, color: color),
                const SizedBox(width: 6),
                Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 13)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
