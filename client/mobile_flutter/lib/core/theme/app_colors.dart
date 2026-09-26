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
}
