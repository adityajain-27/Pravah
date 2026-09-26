// Every URL the app talks to. Nothing here is a secret — these are just
// endpoints — so they're safe as compiled-in defaults, but every one of
// them is overridable at build/run time so this binary is never pinned to
// one deployment:
//
//   flutter run \
//     --dart-define=API_BASE_URL=https://api.pravah-ner.tech/api/v1 \
//     --dart-define=WS_URL=https://api.pravah-ner.tech
//
// The server itself mounts the API at /api/v1 (server/src/app.js) and
// Socket.IO at the bare origin with the default path (server/src/
// integrations/websocket/ws.server.js) — apiBaseUrl and wsUrl must stay in
// that relationship (wsUrl = apiBaseUrl minus the /api/v1 suffix) or the
// socket handshake silently 404s while REST calls keep working.
class Env {
  Env._();

  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://api.pravah-ner.tech/api/v1',
  );

  static const String wsUrl = String.fromEnvironment(
    'WS_URL',
    defaultValue: 'https://api.pravah-ner.tech',
  );

  // Free raster tiles for flutter_map — no API key needed. Swap for a
  // Stadia/MapTiler template later via --dart-define=TILE_URL_TEMPLATE=...
  static const String tileUrlTemplate = String.fromEnvironment(
    'TILE_URL_TEMPLATE',
    defaultValue: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  );

  // How often a driver's phone pushes a GPS ping while a trip is
  // in_transit. gps.validation.js caps a batch at 500 pings server-side;
  // 20s keeps even a full day of driving well under that even if the
  // phone queues offline for hours.
  static const int gpsPingIntervalSeconds = 20;

  // App identity string sent as the OSM tile User-Agent, per OSM's tile
  // usage policy (a generic/blank UA gets silently rate-limited).
  static const String userAgentPackageName = 'tech.pravah.ner.mobile';
}
