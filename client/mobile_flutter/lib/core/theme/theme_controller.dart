import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../storage/app_prefs_storage.dart';
import 'app_colors.dart';

class ThemeSettings {
  final ThemeMode mode;
  final AppAccent accent;
  const ThemeSettings({this.mode = ThemeMode.light, this.accent = AppAccent.teal});

  ThemeSettings copyWith({ThemeMode? mode, AppAccent? accent}) =>
      ThemeSettings(mode: mode ?? this.mode, accent: accent ?? this.accent);
}

/// Loads the saved theme mode/accent once at app start, then lets Profile →
/// Appearance change and persist them. AppColors.setAccent(...) is called
/// here too (not just stored in state) since AppColors reads it as a plain
/// static field — see app_colors.dart's class doc for why that's safe.
class ThemeController extends StateNotifier<ThemeSettings> {
  ThemeController() : super(const ThemeSettings()) {
    _load();
  }

  Future<void> _load() async {
    final savedMode = await AppPrefsStorage.themeMode;
    final savedAccent = await AppPrefsStorage.accent;
    final mode = switch (savedMode) {
      'dark' => ThemeMode.dark,
      'system' => ThemeMode.system,
      _ => ThemeMode.light,
    };
    final accent = AppAccent.fromName(savedAccent);
    AppColors.setAccent(accent);
    state = ThemeSettings(mode: mode, accent: accent);
  }

  Future<void> setMode(ThemeMode mode) async {
    state = state.copyWith(mode: mode);
    await AppPrefsStorage.saveThemeMode(mode.name);
  }

  Future<void> setAccent(AppAccent accent) async {
    AppColors.setAccent(accent);
    state = state.copyWith(accent: accent);
    await AppPrefsStorage.saveAccent(accent.name);
  }
}

final themeControllerProvider = StateNotifierProvider<ThemeController, ThemeSettings>((ref) {
  return ThemeController();
});