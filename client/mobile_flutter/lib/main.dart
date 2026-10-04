import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'app.dart';
import 'core/services/push_notification_service.dart';
import 'core/config/env.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  Env.assertSecure();

  // Firebase/FCM wiring — real now, not a stub. This throws on a fresh
  // checkout until google-services.json (Android) / GoogleService-Info.plist
  // (iOS) are dropped into the native projects (see SETUP.md), so it's
  // wrapped rather than awaited bare: push staying inert on a
  // not-yet-configured build shouldn't block the rest of the app from
  // running at all.
  try {
    await PushNotificationService.initializeFirebase();
  } catch (_) {
    // Not configured yet in this checkout — see SETUP.md. Every other
    // feature (auth, trips, maps, reports, GPS) works without this.
  }

  runApp(const ProviderScope(child: PravaahApp()));
}