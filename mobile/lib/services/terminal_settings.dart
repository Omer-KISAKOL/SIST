import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../theme/terminal_fonts.dart';

/// Terminal ayarları (masaüstündeki `terminal-settings.ts` karşılığı).
@immutable
class TerminalSettings {
  const TerminalSettings({
    this.fontFamily = '',
    this.fontSize = defaultFontSize,
    this.scrollback = defaultScrollback,
    this.confirmClose = true,
  });

  factory TerminalSettings.fromJson(Object? json) {
    if (json is! Map) return const TerminalSettings();
    final fontFamily = json['fontFamily'];
    final fontSize = json['fontSize'];
    final scrollback = json['scrollback'];
    final confirmClose = json['confirmClose'];

    return TerminalSettings(
      fontFamily: terminalFonts.contains(fontFamily) ? fontFamily as String : '',
      fontSize: fontSize is num && fontSize.isFinite ? clampFontSize(fontSize.round()) : defaultFontSize,
      scrollback: scrollbackOptions.contains(scrollback) ? scrollback as int : defaultScrollback,
      confirmClose: confirmClose is bool ? confirmClose : true,
    );
  }

  static const minFontSize = 7;
  static const maxFontSize = 24;
  static const defaultFontSize = 11;
  static const defaultScrollback = 10000;
  static const scrollbackOptions = [1000, 5000, 10000, 50000];

  static int clampFontSize(int size) => size.clamp(minFontSize, maxFontSize);

  /// [terminalFonts] içinden bir ad; boşsa cihazın eş aralıklı yazı tipi kullanılır.
  final String fontFamily;

  final int fontSize;

  /// Yeni açılan sekmelerde geçerli geçmiş satırı sayısı.
  final int scrollback;

  /// Bağlı bir sekme kapatılırken onay istenir.
  final bool confirmClose;

  TerminalSettings copyWith({String? fontFamily, int? fontSize, int? scrollback, bool? confirmClose}) => TerminalSettings(
        fontFamily: fontFamily ?? this.fontFamily,
        fontSize: fontSize == null ? this.fontSize : clampFontSize(fontSize),
        scrollback: scrollback ?? this.scrollback,
        confirmClose: confirmClose ?? this.confirmClose,
      );

  Map<String, Object> toJson() => {
        'fontFamily': fontFamily,
        'fontSize': fontSize,
        'scrollback': scrollback,
        'confirmClose': confirmClose,
      };
}

/// Ayarları cihazda saklar ve açık terminallere bildirir.
class TerminalSettingsController extends ChangeNotifier {
  TerminalSettingsController._();
  static final TerminalSettingsController instance = TerminalSettingsController._();

  static const _prefsKey = 'sist-terminal-settings';

  TerminalSettings _value = const TerminalSettings();
  TerminalSettings get value => _value;

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_prefsKey);
      _value = raw == null ? const TerminalSettings() : TerminalSettings.fromJson(jsonDecode(raw));
    } catch (_) {
      _value = const TerminalSettings();
    }
    notifyListeners();
  }

  Future<void> update(TerminalSettings next) async {
    _value = next;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefsKey, jsonEncode(next.toJson()));
    } catch (_) {
      // Kalıcı yazılamasa da ayar bu oturumda geçerli kalır.
    }
  }

  Future<void> changeFontSize(int delta) => update(_value.copyWith(fontSize: _value.fontSize + delta));

  Future<void> reset() => update(const TerminalSettings());
}
