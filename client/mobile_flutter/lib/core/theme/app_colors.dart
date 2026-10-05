import 'package:flutter/material.dart';

/// The three accent choices offered in Profile → Appearance. "teal" is the
/// original brand colour (unchanged default); purple/green are full
/// replacement palettes, not tints.
enum AppAccent {
  teal,
  purple,
  green;

  String get label {
    switch (this) {
      case AppAccent.teal:
        return 'Teal';
      case AppAccent.purple:
        return 'Purple';
      case AppAccent.green:
        return 'Green';
    }
  }

  static AppAccent fromName(String? value) =>
      AppAccent.values.firstWhere((a) => a.name == value, orElse: () => AppAccent.teal);
}

class _AccentPalette {
  final Color c50, c300, c400, c500, c600, c700;
  const _AccentPalette({
    required this.c50,
    required this.c300,
    required this.c400,
    required this.c500,
    required this.c600,
    required this.c700,
  });
}

const _accentPalettes = <AppAccent, _AccentPalette>{
  // Original brand teal — unchanged.
  AppAccent.teal: _AccentPalette(
    c50: Color(0xFFEFFCF9),
    c300: Color(0xFF5EEAD4),
    c400: Color(0xFF2DD4BF),
    c500: Color(0xFF14B8A6),
    c600: Color(0xFF0D9488),
    c700: Color(0xFF0F766E),
  ),
  AppAccent.purple: _AccentPalette(
    c50: Color(0xFFF5F3FF),
    c300: Color(0xFFC4B5FD),
    c400: Color(0xFFA78BFA),
    c500: Color(0xFF8B5CF6),
    c600: Color(0xFF7C3AED),
    c700: Color(0xFF6D28D9),
  ),
  AppAccent.green: _AccentPalette(
    c50: Color(0xFFF0FDF4),
    c300: Color(0xFF86EFAC),
    c400: Color(0xFF4ADE80),
    c500: Color(0xFF22C55E),
    c600: Color(0xFF16A34A),
    c700: Color(0xFF15803D),
  ),
};

/// Brand tokens ported 1:1 from the web app's Tailwind palette (teal accent
/// on a neutral-950/terrain background) so the mobile app reads as the same
/// product, not a reskin.
///
/// teal50..teal700 / brandGradient / auroraGradient below read from
/// whichever [AppAccent] ThemeController last set — see theme_controller.dart.
/// They're computed getters (not const) for that reason; app.dart forces a
/// full-tree remount on change (see the KeyedSubtree in app.dart) so every
/// screen that reads them picks up the new colours immediately.
class AppColors {
  AppColors._();

  static AppAccent _accent = AppAccent.teal;
  static AppAccent get accent => _accent;
  static void setAccent(AppAccent a) => _accent = a;
  static _AccentPalette get _p => _accentPalettes[_accent]!;

  // brand — variant-aware
  static Color get teal50 => _p.c50;
  static Color get teal300 => _p.c300;
  static Color get teal400 => _p.c400;
  static Color get teal500 => _p.c500;
  static Color get teal600 => _p.c600;
  static Color get teal700 => _p.c700;

  // neutrals
  static const neutral950 = Color(0xFF0A0A0A);
  static const neutral900 = Color(0xFF171717);
  static const neutral800 = Color(0xFF262626);
  static const neutral600 = Color(0xFF525252);
  static const neutral400 = Color(0xFFA3A3A3);
  static const neutral200 = Color(0xFFE5E5E5);
  static const neutral100 = Color(0xFFF5F5F5);
  static const terrain = Color(0xFFF7F6F2); // off-white section bg (web bg-terrain)

  // status — same semantics as data/disruptions.ts statusStyles on web
  static const confirmed = Color(0xFFDC2626); // red
  static const predicted = Color(0xFFEA580C); // amber/orange
  static const unverified = Color(0xFF9CA3AF); // grey
  static const monitoring = Color(0xFF2563EB); // blue
  static const resolved = Color(0xFF16A34A); // green

  static const shadowColor = Color(0x33000000);

  // --- Premium surface layer -------------------------------------------
  // Used for hero cards, the floating nav bar, and anywhere the app
  // should feel like a designed product rather than default Material.
  static const deepNavy = Color(0xFF0B1120); // hero-card base, darker than neutral950
  static const deepNavy2 = Color(0xFF111B33); // hero-card gradient stop
  static const violetGlow = Color(0xFF6366F1); // secondary accent for gradients/glows
  static const goldAccent = Color(0xFFF5C451); // rare use — priority/VIP highlight only

  static const heroGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [deepNavy, deepNavy2, Color(0xFF0F2B28)],
  );

  static LinearGradient get brandGradient => LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [teal400, teal600],
      );

  static LinearGradient get auroraGradient => LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [teal400, violetGlow],
      );

  /// Translucent white for glass panels on dark hero surfaces.
  static Color glassOnDark({double opacity = 0.08}) => Colors.white.withValues(alpha: opacity);

  /// Translucent white for glass panels floating over light backgrounds
  /// (e.g. the bottom nav bar, bottom sheets over a map).
  static Color glassOnLight({double opacity = 0.72}) => Colors.white.withValues(alpha: opacity);
}