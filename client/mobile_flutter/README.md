# PRAVAH — Flutter client (`Pravaah`)

New Flutter rewrite of the field-companion app, living alongside the
existing Expo/React Native app in `client/mobile` (kept untouched as
fallback until this reaches parity).

## What's real vs stubbed

**Wired to your actual backend:**
- `core/network/api_client.dart` — Dio client with JWT auth header + silent
  401 refresh, hitting the same `/api/v1` base URL as `client/web`.
- `core/network/socket_client.dart` — Socket.IO client against the same
  `ws.server.js`, same event names/rooms as `client/web/lib/socket.ts`.
- `features/auth/*` — real login flow calling `POST /auth/login`, session
  restore via `GET /auth/me`, token refresh via `POST /auth/refresh`.
  **Check these three endpoint paths/payload shapes against your actual
  `server/src/modules/auth` routes** — I inferred them from convention,
  not from reading that module, so confirm before wiring the UI to it live.
- `features/map/presentation/live_map_screen.dart` — flutter_map + free
  OSM tiles, no billing. Pins are currently sample data; swap `_samplePins`
  for a `GET /disruptions` call (public, no auth — same endpoint the web
  landing page's live feed reads) and it's live.

**UI built, data still sample/local (by design — wire up as you go):**
- Driver/Officer/Citizen home dashboards
- Report-disruption form (camera capture is real via `image_picker`;
  submit button is a no-op — wire to `POST /field-reports`)
- Notifications list (swipe-to-dismiss is real, data is static)

## Setup

```bash
cd client/mobile_flutter
flutter pub get
flutter analyze     # I could not run this in my sandbox — pub.dev wasn't
                     # reachable there, so treat this as the first real
                     # compile check
flutter run
```

Drop your Firebase config files in before wiring push:
`android/app/google-services.json`, `ios/Runner/GoogleService-Info.plist`
(same Firebase project `client/web/lib/firebase.ts` already points at),
then uncomment `Firebase.initializeApp()` in `lib/main.dart`.

Override backend URLs at run time if needed:
```bash
flutter run --dart-define=API_BASE_URL=http://localhost:4000/api/v1 --dart-define=WS_URL=http://localhost:4000
```

## Design system
`core/theme/` — teal-on-neutral brand ported from the web Tailwind config,
Material 3 as the motion engine but fully re-themed. Patterns borrowed
deliberately from top apps and mapped to PRAVAH's actual needs:
swipe-to-arrive (Swiggy/Zomato) for trip completion, WhatsApp-style tick
states for offline report sync, Instagram story-ring for nearby live zones,
Google-Maps-style bottom sheet for pin details.

## Next build phases (see chat plan)
5. Offline queue (Drift) for field reports submitted with no signal
6. Turn-by-turn trip detail screen wired to the FastAPI router service
7. Dark mode pass, accessibility audit
8. Release pipeline (Codemagic — EAS doesn't apply to Flutter)
