# PRAVAH — Flutter client (`Pravaah`)

Field-companion app for two roles: **Truck/Convoy Driver** and **Field
Officer** (`district_officer` only — see the pwd_engineer note below).
Everything listed as "wired" below was built against the real backend
source (`server/src/modules/*`), not guessed from convention.

## Role model — read this first

This app admits exactly two logins, enforced client-side in
`shared/models/user.dart` (`UserRole.isMobileRole`) and re-checked after
every login/OTP-verify/session-restore in `auth_repository.dart`:

- **Driver** (`driver`)
- **Field Officer** (`district_officer`)

**Deviation from the original implementation plan:** the plan specified
Field Officer as `pwd_engineer` **or** `district_officer`. Reading
`field-report.routes.js`'s `REPORT_VERIFIERS` (`admin`, `state_officer`,
`district_officer` — no `pwd_engineer`) shows `pwd_engineer` can't call
`GET /field-reports` or `PATCH /field-reports/:id/status` at all — the two
endpoints the entire officer dashboard is built on. Shipping pwd_engineer
into this dashboard would 403 on first load. `pwd_engineer`'s real scope
(`infrastructure/roads`, `infrastructure/bridges`,
`incidents.routes.js`'s `DISRUPTION_MANAGERS`) is a genuinely different
job — road/bridge condition data, not report verification — so it's left
web-console-only for now rather than shipped half-working. If you want a
`pwd_engineer` mobile surface, it needs its own dashboard (road/bridge
condition + disruption management), not a bolt-on to this one.

Admin/state_officer/logistician/citizen are web-console-only, same as
before — `citizen` self-registration exists server-side but this app
doesn't expose it (no registration screen), matching the plan.

## What's new in this pass (GPS tracking, offline queue, visual redesign)

**GPS tracking** (`features/trips/services/gps_tracking_service.dart`,
`state/gps_tracking_controller.dart`):
- Bound to the driver's active trip — starts a 30s position-ping loop
  the moment a trip goes `in_transit`/`delayed`, stops on delivery.
  Wired via `ref.listen(activeTripProvider, ...)` in
  `driver_home_screen.dart`.
- Every ping tries `POST /gps/pings` live first; on any failure it's
  written to a local Drift table instead of being dropped, and retried
  via `POST /gps/pings/batch` the next time a live ping succeeds *or*
  connectivity comes back (see `gpsQueueFlusherProvider` in `app.dart`).
- **Real scope limit, stated plainly:** this is an in-app `Timer`, not a
  platform background service. It runs while the app is foregrounded or
  lightly backgrounded by the OS; a fully-killed app stops pinging until
  reopened. True background execution (Android foreground-service
  notification, iOS background location mode) is separate native
  platform work this pass doesn't cover — flag it if you need it, it's
  not a small addition.
- The driver home screen shows a live "● Live tracking" pill while
  active, and a "N pings queued locally" note when offline.

**Offline field-report queue** (`features/reports/data/offline_report_queue.dart`):
- `SubmitReportController` checks connectivity *before* attempting a
  submit; if offline, the report (plus its photo, copied into the app's
  own documents directory so the camera plugin's temp file can't be
  reclaimed first) is written straight to a local Drift table instead of
  hitting the network at all.
- If a submit is attempted while "online" but fails mid-flight (dropped
  signal, timeout), it falls back to the same queue rather than losing
  the report.
- `reportQueueFlusherProvider` retries the whole queue automatically
  whenever connectivity returns, refreshing the officer's verification
  queue on success. The report screen shows a live "N reports waiting to
  sync" banner from the same table.
- Both queues use Drift (`core/database/app_database.dart`) — **this
  needs `dart run build_runner build --delete-conflicting-outputs`** to
  generate `app_database.g.dart` before the project compiles (standard
  Drift workflow, not an extra step specific to this build — see Setup).

**Visual redesign** — `shared/widgets/glass_card.dart`,
`gradient_button.dart`, `animated_counter.dart`, `ambient_background.dart`,
plus new gradient tokens in `core/theme/app_colors.dart`
(`heroGradient`, `brandGradient`, `auroraGradient`):
- Driver and Officer home screens: dark gradient hero header (vehicle
  info / live-tracking indicator / role badge) with a frosted-glass
  active-trip or stats card floating on top, animated count-up numbers.
- Bottom nav: floating frosted-glass pill bar with a gradient highlight
  that animates to the selected tab, instead of a flat white bar.
- Login: ambient blurred gradient blobs behind the dark card layout for
  depth, gradient CTA button with press feedback.
- Profile: gradient hero card for the identity block.
- Report screen: gradient CTA, offline-queue banner styled to match.

This redesign is CSS/Flutter-widget work — new colors, blur, gradients,
motion — layered onto the same real data and real endpoints documented
below. It doesn't change what any screen fetches or sends, only how it's
presented.



- **Auth** (`features/auth/`) — `POST /auth/login` with persona check,
  `POST /auth/otp/request` + `/otp/verify`, `POST /auth/password/forgot`
  + `/reset`, `GET /auth/me` session restore, `POST /auth/refresh` (with
  a request-coalescing lock so concurrent 401s don't race the rotating
  refresh token into a false "session expired"), `POST /auth/logout` +
  `/logout-all`.
- **Trips** (`features/trips/`) — `GET /trips` (driver's own trips only,
  server-enforced), `PATCH /trips/:id/status` (swipe-to-start /
  swipe-to-arrive / report-delay on the driver home screen).
- **Field reports** (`features/reports/`) — full submit pipeline:
  `geolocator` for real GPS → `image_picker` camera capture →
  `POST /field-reports/photo-upload-url` → direct PUT to R2 →
  `POST /field-reports` with a stable client-generated UUID (retry-safe,
  matches the server's idempotency key). Officer side: `GET
  /field-reports?status=pending` (verification queue), `PATCH
  /field-reports/:id/status` (confirm/reject).
- **Disruptions** (`features/map/`) — `GET /disruptions` (public, no
  auth) powering the live map and the officer dashboard's stat chips.
  Status colour comes from a documented 3→5 mapping
  (`DisruptionApiStatusX.pillStatus`) — the server only ever sends
  active/monitoring/resolved, nothing richer is invented.
- **Notifications** (`features/notifications/`) — `GET
  /notifications/me`, `PATCH /notifications/:id/read` (optimistic,
  swipe-to-mark-read).
- **Profile** (`features/profile/`) — `PATCH /users/:id` (name,
  language), `GET /vehicles/me` for a driver's assigned truck,
  reliability/confirmed/rejected stats for an officer straight from
  `/auth/me`.

## Real-time (Socket.IO) — wired this pass

`core/network/socket_client.dart` (the `SocketService` class) + 
`core/network/socket_providers.dart` (lifecycle wiring):

- Connects automatically on login/session-restore, disconnects on logout
  — bound via `ref.listen(authControllerProvider, ...)` in
  `socketLifecycleProvider`, watched once from `app.dart`.
- Listens for the three events this app's two roles actually receive
  (confirmed against `ws.server.js` + `ws.emitter.js` + 
  `dispatch.worker.js`, and cross-checked against `client/web/lib/socket.ts`
  for the exact room/event contract):
  - `trip:assigned` (driver) → invalidates `myTripsProvider` so the new
    trip appears without a manual pull-to-refresh, plus a toast
  - `alert:new` (zone/statewide room) → invalidates the disruptions feed
    and the notifications list
  - `notification:new` → invalidates the notifications list. The
    server's payload here is deliberately minimal
    (`{notification_id, alert_id}`, see `dispatch.worker.js`) — this
    refetches rather than pretending to reconstruct a full notification
    from two IDs.
- **A real bug I found and fixed, not invented**: the original scaffold's
  socket skeleton passed the access token as a static object
  (`setAuth({'token': accessToken})`), captured once at connect time.
  `client/web/lib/socket.ts`'s own code comments document exactly why
  that's wrong — the JS client can re-read the token via a function on
  every reconnect attempt, and without that, any reconnect after the
  15-minute access-token TTL (a wifi drop, a backgrounded app) replays a
  dead token and `jwt.verify` fails forever. I couldn't verify whether
  this Dart port of the client supports that same function-based `auth`
  option without pub.dev access in my sandbox, so rather than gamble on
  an unverifiable API surface, I sidestepped it: `reconnectWithFreshToken()`
  fully tears down and recreates the socket with the current token,
  called explicitly after every `ApiClient` silent refresh *and* on app
  resume (`AppLifecycleState.resumed` in `app.dart`). Slightly more
  code, zero reliance on an assumption I couldn't check.
- Not wired: `gps:update` (only matters for a fleet-dashboard view this
  app doesn't have) and the `trip:join`/`trip:leave` opt-in room — no
  screen here watches another trip's live position.

## Trip data — one real gap I caught fixing the above

While reading the exact `trip:assigned` payload shape to wire the socket
correctly, I found `GET /trips`'s actual response (`deliveries.service.js`'s
`present()`) is richer than the `Trip` model I built in the previous
pass — it includes `origin_name`, `destination_name`, `origin`/
`destination` coordinates, and `distance_km`, all resolved server-side
via `repo.findTripEndpoints`/`findPlannedRoutes`. My earlier model missed
these and fell back to a label built from commodity + vehicle reg. Fixed
now: `Trip.label` shows the real route ("Guwahati → Dibrugarh") once the
server has resolved it, falling back only when a shipment genuinely has
no geocoded endpoints yet.

## Known gaps / next steps

- **Photo display**: the server has no endpoint that returns a
  downloadable URL for a stored `photo_key` — `createPresignedDownloadUrl`
  in `storage.client.js` is only ever called internally by the ML scoring
  pipeline. `report_detail_screen.dart` shows the raw key instead of
  faking an `<img>` that would 403. Add a `GET
  /field-reports/:id/photos/:key` (or similar) if you want photo review
  in the queue.
- **`note` field**: `field-report.validation.js` accepts a `note` on
  submit, but `FieldReport` (schema.prisma) has no column for it — the
  server silently drops it. The app still sends it (harmless,
  forward-compatible) but it will never come back on read. Add the
  column if officer-visible notes matter.
- **True background GPS**: the tracking loop added this pass is an
  in-app `Timer` (see "What's new" above) — it stops if the OS fully
  kills the app. A true background service is separate native work.
- **Push (FCM)**: not wired — `firebase_core`/`firebase_messaging` are in
  `pubspec.yaml` for when you're ready, but no `google-services.json`/
  `GoogleService-Info.plist` is present yet.
- **Trip detail/navigation screens**: the plan's turn-by-turn map screen
  wasn't built — the driver home screen's active-trip card covers
  status/ETA/advance, but there's no dedicated map+route view per trip
  yet.

## Setup

```bash
cd mobile_flutter
flutter create .    # generates android/ios/ platform folders — none exist
                     # yet in this scaffold, so permissions (location,
                     # camera, internet) need adding to the generated
                     # AndroidManifest.xml / Info.plist afterwards
flutter pub get
dart run build_runner build --delete-conflicting-outputs
                     # REQUIRED — generates app_database.g.dart for the
                     # Drift offline-queue tables. The app will not
                     # compile without this; re-run it any time
                     # core/database/app_database.dart's tables change.
flutter analyze      # could not run this in my sandbox — pub.dev wasn't
                      # reachable there, so treat this as the first real
                      # compile check
flutter run
```

Required Android permissions once `android/` exists:
`INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `CAMERA`.
(`ACCESS_BACKGROUND_LOCATION` only if you later add a true background
service — the GPS tracking loop in this pass runs in-app only while the
process is alive, see "What's new" above.)

Override backend URLs at run time if needed:
```bash
flutter run --dart-define=API_BASE_URL=http://localhost:4000/api/v1 --dart-define=WS_URL=http://localhost:4000
```

## Security notes

- Tokens live in `flutter_secure_storage` (Android Keystore / iOS
  Keychain), never `SharedPreferences`. iOS accessibility is
  `first_unlock_this_device` — unreadable before first unlock post-boot,
  excluded from iCloud/iTunes backups.
- `ApiClient` refuses to run against a non-HTTPS `API_BASE_URL` (asserts
  at construction) except explicit `localhost`/`127.0.0.1` dev overrides.
- Concurrent 401s share one in-flight `/auth/refresh` call
  (`_refreshLock`) instead of each independently spending the rotating
  refresh token — avoids the reuse-detection in `auth.service.js#refresh`
  treating a race as theft and logging the user out for no reason.
- Field-report photo keys are always server-generated
  (`buildPhotoKey` in `storage.client.js`) — the client never
  constructs or supplies a storage path.
- "Sign out everywhere" on the profile screen calls `POST
  /auth/logout-all`, revoking every session on every device.

## Design system
`core/theme/` — teal-on-neutral brand, Material 3 as the motion engine.
Swipe-to-advance for trip status, pulsing map pins for live disruptions,
optimistic swipe-to-read for notifications.
