import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'app.dart';

// Firebase init intentionally left out of this scaffold — wire in
// firebase_core's Firebase.initializeApp() here once
// google-services.json / GoogleService-Info.plist are dropped in from the
// same Firebase project client/web/lib/firebase.ts already points at.

void main() {
  runApp(const ProviderScope(child: PravaahApp()));
}
