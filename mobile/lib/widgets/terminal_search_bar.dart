import 'package:flutter/material.dart';

import '../i18n/i18n.dart';
import '../services/terminal_search.dart';
import '../theme/app_theme.dart';

class TerminalSearchBar extends StatefulWidget {
  const TerminalSearchBar({super.key, required this.search, required this.onClose});

  final TerminalSearch search;
  final VoidCallback onClose;

  @override
  State<TerminalSearchBar> createState() => _TerminalSearchBarState();
}

class _TerminalSearchBarState extends State<TerminalSearchBar> {
  late final _text = TextEditingController(text: widget.search.query);
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    // `autofocus` odağı terminalden almaz; yazılanlar kabuğa giderdi.
    _focus.requestFocus();
  }

  @override
  void dispose() {
    _focus.dispose();
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppColors.terminalTabBg,
      padding: const EdgeInsets.only(left: 12),
      child: ListenableBuilder(
        listenable: widget.search,
        builder: (context, _) {
          final search = widget.search;
          final total = search.count >= TerminalSearch.limit ? '${TerminalSearch.limit}+' : '${search.count}';

          return Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _text,
                  focusNode: _focus,
                  autocorrect: false,
                  enableSuggestions: false,
                  textInputAction: TextInputAction.search,
                  style: TextStyle(color: AppColors.text, fontSize: 14),
                  decoration: InputDecoration(
                    hintText: tr('Terminalde ara'),
                    isDense: true,
                    filled: false,
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                  ),
                  onChanged: search.search,
                  // Klavye açık kalsın; Enter eski eşleşmelere doğru ilerler.
                  onEditingComplete: search.previous,
                ),
              ),
              if (search.query.isNotEmpty)
                Text(
                  search.count == 0 ? tr('Sonuç yok') : '${search.position}/$total',
                  style: TextStyle(
                    color: search.count == 0 ? AppColors.danger : AppColors.textMuted,
                    fontSize: 12,
                  ),
                ),
              IconButton(
                tooltip: tr('Önceki eşleşme'),
                visualDensity: VisualDensity.compact,
                onPressed: search.previous,
                icon: const Icon(Icons.keyboard_arrow_up),
              ),
              IconButton(
                tooltip: tr('Sonraki eşleşme'),
                visualDensity: VisualDensity.compact,
                onPressed: search.next,
                icon: const Icon(Icons.keyboard_arrow_down),
              ),
              IconButton(
                tooltip: tr('Aramayı kapat'),
                visualDensity: VisualDensity.compact,
                onPressed: widget.onClose,
                icon: const Icon(Icons.close, size: 20),
              ),
            ],
          );
        },
      ),
    );
  }
}
