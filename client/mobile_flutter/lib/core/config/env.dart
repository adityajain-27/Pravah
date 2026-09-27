// Every URL the app talks to — mirrors client/web/lib/config.ts so both
// clients stay pointed at the same backend without drifting.
//
// Override at build/run time with:
//   flutter run --dart-define=API_BASE_URL=https://... --dart-define=WS_URL=https://... --dart-define=ROUTER_URL=https://...

class Env {
  Env._();

  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://api.pravah-ner.tech/api/v1',
  );

  // Socket.IO connects to the HTTP origin, not the /api/v1 prefix.
  static const String wsUrl = String.fromEnvironment(
    'WS_URL',
    defaultValue: 'https://api.pravah-ner.tech',
  );

  static const String routerUrl = String.fromEnvironment(
    'ROUTER_URL',
    defaultValue: 'https://router.pravah-ner.tech',
  );

  // Free raster tiles for flutter_map. Swap for a Stadia/MapTiler key later
  // for a more premium vector look — this default needs no API key at all.
  static const String tileUrlTemplate =
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
}
