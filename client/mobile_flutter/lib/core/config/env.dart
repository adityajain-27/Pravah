// Every URL the app talks to — mirrors client/web/lib/config.ts so both
// clients stay pointed at the same backend without drifting.
//
// Override at build/run time with:
//   flutter run --dart-define=API_BASE_URL=https://... --dart-define=WS_URL=https://... --dart-define=ROUTER_URL=https://...
import 'package:flutter/foundation.dart' show kReleaseMode;
class Env {
  Env._();
  
  static void assertSecure() {
    if (!kReleaseMode) return;
    for (final u in [apiBaseUrl, wsUrl, routerUrl]) {
      if (!u.startsWith('https://')) {
        throw StateError('Release build requires HTTPS URLs');
      }
    }
  }
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://api.pravah-ner.tech/api/v1',
  );

  static const String wsUrl = String.fromEnvironment(
    'WS_URL',
    defaultValue: 'https://api.pravah-ner.tech',
  );

  static const String routerUrl = String.fromEnvironment(
    'ROUTER_URL',
    defaultValue: 'https://router.pravah-ner.tech',
  );

  static const String cartoKey = String.fromEnvironment(
    'CARTO_KEY',
    defaultValue: 'cb1_43sq_1_d841ba7b288a3d5438eec4f5',
  );

  static const String tileUrlTemplate =
      'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=$cartoKey';
}