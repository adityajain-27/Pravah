import 'package:flutter/material.dart';

/// Brand tokens ported 1:1 from the web app's Tailwind palette (teal accent
/// on a neutral-950/terrain background) so the mobile app reads as the same
/// product, not a reskin.
class AppColors {
  AppColors._();

  // brand
  static const teal50 = Color(0xFFEFFCF9);
  static const teal300 = Color(0xFF5EEAD4);
  static const teal400 = Color(0xFF2DD4BF);
  static const teal500 = Color(0xFF14B8A6);
  static const teal600 = Color(0xFF0D9488);
  static const teal700 = Color(0xFF0F766E);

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

  static const brandGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [teal400, teal600],
  );

  static const auroraGradient = LinearGradient(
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
