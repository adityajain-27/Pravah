import 'package:flutter/services.dart';

/// One place for every haptic call in the app so the "feel" is
/// consistent instead of each screen picking its own HapticFeedback.*
/// call at random. Named by *intent*, not by the underlying platform
/// API, so a widget author picks by what just happened, not by guessing
/// which raw haptic constant looks right.
class AppHaptics {
  AppHaptics._();

  /// Bottom-nav tap, tab switch, toggling a filter chip — the smallest,
  /// most frequent tap. Uses selectionClick, the lightest tick iOS/Android
  /// expose, so it never feels heavier than the UI change it's paired with.
  static void tap() => HapticFeedback.selectionClick();

  /// Primary button press (GradientButton) — a touch firmer than [tap]
  /// so the main call-to-action reads as more "committed".
  static void press() => HapticFeedback.lightImpact();

  /// A swipe/drag gesture crossed its commit threshold (swipe-to-advance
  /// trip status, swipe-to-mark-read) — medium impact marks the moment
  /// the action became irreversible, distinct from the drag itself.
  static void confirm() => HapticFeedback.mediumImpact();

  /// A destructive or error outcome (submit failed, delete confirmed).
  static void warn() => HapticFeedback.heavyImpact();

  /// Pull-to-refresh crossed its release threshold — same weight as
  /// [confirm] since it's the same "gesture just committed" moment.
  static void refresh() => HapticFeedback.mediumImpact();
}