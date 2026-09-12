# 🌊 PRAVAH

**AI-Based Smart Logistics and Accessibility Intelligence Platform for the North Eastern Region (NER)**

<p align="center">
  <em>प्रवाह — "flow." When the road fails, the supply chain shouldn't have to.</em>
</p>

**SIH 2026 · Problem Statement ID: SIH26002**
**Theme:** Transportation & Logistics · **Category:** Software
**Team ID: 887770 · Team Name: AARAMBH**

---

## Table of contents

1. [The problem](#1-the-problem)
2. [What PRAVAH actually is](#2-what-pravah-actually-is)
3. [System architecture](#3-system-architecture)
4. [The confidence engine](#4-the-confidence-engine--the-core-idea)
5. [Repository layout](#5-repository-layout)
6. [Services in detail](#6-services-in-detail)
7. [Data model](#7-data-model)
8. [API surface](#8-api-surface)
9. [Real-time channels](#9-real-time-channels)
10. [Local development](#10-local-development)
11. [Environment variables](#11-environment-variables)
12. [Deployment](#12-deployment)
13. [Current build state](#13-current-build-state)
14. [Conventions for contributors](#14-conventions-for-contributors)
15. [Known limitations](#15-known-limitations)
16. [Future scope](#16-future-scope)
17. [Team](#17-team)

---

## 1. The problem

Roads across NER are mapped — but not monitored in real time. A road can exist on the map
and still be unusable on the ground. Around 70% of the region is hilly or mountainous, and
monsoon landslides and floods block highways every year, delaying medicine, food, and fuel
to remote settlements.

> NER's challenge is no longer just connectivity — it's knowing **when, where, and how**
> connectivity fails.

The specific failure this project targets: a truck leaves Guwahati for Tawang on a route
that a satellite map says is open. Six hours in, it hits a landslide that a PWD engineer
reported that morning — into a WhatsApp group nobody in dispatch reads. The information
existed. It just never reached a routing decision.

## 2. What PRAVAH actually is

An AI + GIS intelligence layer that fuses government alerts, weather data, and *verified*
field reports into live disruption maps with an explicit **confidence score per
disruption** — then reroutes trucks around blockages using a truck-aware OSRM profile
built on real NER terrain.

Four things make it different from a generic fleet tracker:

- **Trust is modelled, not assumed.** Every disruption carries a 0–1 confidence derived
  from source authority, reporter track record, recency decay, and independent
  corroboration. A citizen photo and an NDMA CAP alert do not carry the same weight, and
  the dashboard shows you *why* a number is what it is.
- **Works in low-network zones.** Offline-capable field reporting, WebSocket + FCM push +
  SMS fan-out so a critical alert reaches a driver on 2G.
- **NER-specific routing.** A custom OSRM Lua profile that respects bridge load ratings,
  vehicle height/GVW, and precomputed terrain risk on hill roads — not car routing with a
  truck icon.
- **Predictive, not just reactive.** Flood/landslide risk scoring per road segment on 24h
  and 72h horizons, so a route can avoid a road that hasn't failed *yet*.

### Who uses it

| Surface | Users | What they do |
|---|---|---|
| Command Center (web) | `admin`, `state_officer`, `district_officer` | Verify field reports, watch the live disruption map, plan and dispatch routes, monitor convoys |
| Field Officer app (mobile) | `pwd_engineer`, `district_officer` | Submit geotagged photo reports of landslides/floods/road damage |
| Driver app (mobile) | `driver` | Receive trip assignments, navigate, get proximity alerts, mark delivered |
| Public portal (web) | anyone | Read-only live disruption map — disruptions, roads, predictions are public endpoints |

Roles come from `enum UserRoleType` in the Prisma schema and are enforced server-side on
every route: `admin`, `state_officer`, `district_officer`, `pwd_engineer`, `logistician`,
`driver`, `citizen`. Self-registration always produces a `citizen`; every privileged
account is seeded.

## 3. System architecture

```mermaid
flowchart TD
    subgraph sources[Evidence sources]
        S1[SACHET / NDMA CAP feed]
        S2[IMD rainfall + district warnings]
        S3[Field reports — mobile, geotagged + photos]
        S4[Fleet telemetry — GPS pings]
    end

    subgraph node[Express API · server/]
        ING[data_ingestion — CAP + IMD pollers]
        CONF[incidents.confidence — trust-weighted scoring]
        DISR[(disruptions + evidence ledger)]
        ROUTE[routing module]
        ALERT[alerts → notifications dispatch worker]
    end

    subgraph ai[FastAPI · ai_server/]
        FRP[field_report_processor — vision + impact geometry]
        AE[analysis_engine — flood prediction, district connectivity]
    end

    subgraph rt[FastAPI · router/]
        OSRM[osrm-routed, MLD, NER truck profile]
        RISK[risk annotation per leg]
    end

    S1 --> ING
    S2 --> ING
    S3 --> FRP
    FRP -->|internal webhook: score + impact| CONF
    ING --> CONF
    S4 --> CONF
    CONF --> DISR
    DISR -->|segment speed overrides| OSRM
    DISR --> ALERT
    DISR --> ROUTE
    ROUTE --> OSRM
    RISK --> ROUTE

    ALERT -->|WebSocket| WEB[Command Center · Next.js]
    ALERT -->|FCM push| MOB[Driver / Officer app · Expo]
    ALERT -->|SMS fallback| MOB
    ROUTE --> WEB
    ROUTE --> MOB
    AE --> DISR
```

Four deployable services:

| Service | Path | Runtime | Port | Role |
|---|---|---|---|---|
| **API** | `server/` | Node 22 / Express 5 | 8000 | Everything transactional — auth, reports, disruptions, routing orchestration, fleet, alerts |
| **AI server** | `ai_server/` | Python 3.12 / FastAPI | 8001 | Field-report vision + impact geometry (`/frp`), flood prediction + connectivity (`/analysis`) |
| **Router** | `router/` | Python / FastAPI + OSRM | 8000 / 5000 | Truck-aware routing with terrain-risk annotation |
| **Web** | `client/web` | Next.js 16 / React 19 | 3000 | Public portal + Command Center, plus a BFF auth proxy |

Plus `client/mobile` (Expo / React Native) shipped as an app, and PostgreSQL 17 + PostGIS
3.5 + pgRouting 3.6 on RDS as the shared datastore.

### Why the Node API doesn't call OSRM directly

It calls `router/` (the FastAPI wrapper), which fronts `osrm-routed`. The wrapper is where
per-leg terrain-risk annotation and the truck profile's semantics live, so both the web
app's "explore alternatives" view and the server's dispatch path get the same answer. If
`router/` is unreachable *or* returns a route that violates a vehicle restriction
(height, GVW, bridge load rating), `routing.service.js` falls back to a live pgRouting
query against PostGIS.

## 4. The confidence engine — the core idea

`server/src/modules/incidents/incidents.confidence.js` is a pure function: evidence in,
confidence + breakdown out. No Prisma, no `req`, no `Date.now()` — `now` is injected, so
it's testable as a table of inputs to expected outputs.

For each piece of evidence:

```
weight = authority × reliability × recency
```

- **authority** — fixed per source type (`weather`, `fleet_telemetry`, `ml_prediction`,
  `news`), except `field_report`, where authority comes from the *reporter's role prior*.
- **reliability** — the reporter's Beta(α, β) track record of confirmed vs rejected
  reports, **shrunk toward their role prior** with a pseudo-count of 5. One confirmed
  report does not make someone fully trusted.
- **recency** — `exp(-age_hours / τ)`, where τ is per-disruption-type. A landslide decays
  differently from congestion.

Then:

- **corroboration** — `1 + k·ln(1 + max(0, independent − 1))`, where independence dedupes
  by `reporter_id`. Five people in one convoy are not five independent observers.
- **contradiction is asymmetric** — a contradicting report lowers confidence, but a
  *lower*-authority contradiction can never fully flip a *higher*-authority active
  disruption; it only applies half weight and raises `needs_verification` instead.

The returned `breakdown` object is exactly what the verification queue's bar chart renders
from — it's persisted to `disruptions.confidence_breakdown`, so the dashboard can always
answer "why does this say 0.82?"

Confirming or rejecting a field report moves the reporter's `reliability_alpha` /
`reliability_beta`, which changes the weight of everything they report next. The trust
model learns.

## 5. Repository layout

```
Pravah/
├── server/                      # Node 22 · Express 5 · Prisma 5.22 — the main API
│   └── src/
│       ├── app.js               # middleware chain, /health, /api/v1 mount, error handlers
│       ├── server.js            # http server, WebSocket init, background workers, drain
│       ├── config/              # env (validated), logger, prisma client
│       ├── middleware/          # auth, validation (Zod), rate-limit, internal-auth, error
│       ├── modules/             # one folder per feature — see §14
│       │   ├── auth/  users/  field-reports/  incidents/  routing/  gps/
│       │   ├── vehicles/  shipments/  deliveries/  predictions/
│       │   ├── alerts/  notifications/  situational-awareness/
│       │   └── infrastructure/{roads,bridges}/
│       ├── data_ingestion/      # SACHET CAP + IMD pollers, normalizers, repositories
│       ├── integrations/        # osrm, ml-service, object-storage (R2), push (FCM),
│       │                       #   sms, email (Brevo), redis, websocket, government, osm
│       ├── shared/              # AppError, ok()/paginated(), constants, types, geofence
│       └── prisma/              # schema.prisma (24 models), 16 migrations, seed.js
│
├── ai_server/                   # Python 3.12 · FastAPI gateway (port 8001)
│   ├── main.py                  # mounts both sub-apps
│   ├── field_report_processor/  # → /frp   evidence-to-impact spatial intelligence
│   └── analysis_engine/         # → /analysis  flood prediction, district connectivity
│
├── router/                      # Python · FastAPI in front of osrm-routed
│   ├── api/                     # GET /route, GET /table, GET /health
│   ├── profiles/                # ner_truck_profile.lua — the real truck profile
│   ├── pipeline/                # PBF → segments.gpkg, static risk, live disruption sync
│   ├── osrm/docker-compose.yml  # extract → partition → customize → datastore → routed
│   └── data/{raw,processed,derived}/
│
├── client/
│   ├── web/                     # Next.js 16 · React 19 · Tailwind 4 · Zustand · Leaflet
│   │   ├── app/(dashboard)/     # command-center, reports, routes  (role-gated)
│   │   ├── app/api/auth/        # BFF proxy — httpOnly refresh cookie
│   │   ├── components/{command,marketing}/
│   │   └── lib/                 # config, api/http, socket, firebase, roles, i18n
│   └── mobile/                  # Expo 57 · React Native 0.86 · expo-router
│       ├── app/(auth)/          # hero → language → role → login → forgot
│       ├── app/(driver)/        # dashboard, map, alerts
│       ├── app/(officer)/       # report, history, profile
│       └── src/services/        # api, auth, trip, alert, disruption, fieldReport,
│                                #   router, socket, pushNotifications
│
├── .github/workflows/           # deploy-server.yml, deploy-ai-server.yml → GHCR → EC2
├── docs/                        # design docs — gitignored, shared by hand
└── dataLakeForSIH/              # raw OSM PBF, keys — gitignored
```

`docs/` and `dataLakeForSIH/` are deliberately gitignored: the first because planning docs
are circulated by hand, the second because it holds a multi-GB PBF and credentials.

## 6. Services in detail

### 6.1 `server/` — the Express API

Every request goes through the same chain, in this order:

```
helmet → cors(credentials) → express.json(1mb) → globalRateLimit
       → /api/v1 router → notFoundHandler → errorHandler
```

Two health endpoints sit outside `/api/v1` with no auth and no rate limit: `GET /health`
(liveness) and `GET /health/deep` (DB + Redis reachability).

**Envelopes.** One success shape and one error shape, everywhere:

```json
{ "ok": true, "data": {}, "meta": { "page": 1, "limit": 20, "total": 84, "pages": 5, "hasNext": true } }
{ "ok": false, "error": { "code": "BAD_REQUEST", "message": "…", "details": { "in": "body", "issues": [] } } }
```

**Auth.** 15-minute HS256 JWT access tokens; 30-day opaque refresh tokens (32 random
bytes, SHA-256 hashed at rest in `refresh_tokens`) with **rotation and reuse detection** —
replaying a spent refresh token revokes every session for that user and returns
`TOKEN_REUSED`. Passwords and OTPs are hashed with **Argon2id** (memory-hard; OWASP's
current recommendation, chosen over bcrypt for a government-facing system). OTP request
and password-forgot endpoints are deliberately anti-enumerating: they always report
`{sent: true}`.

**Background workers** started in `server.js`:

- `dispatch.worker.js` — drains queued notifications to WebSocket / FCM / SMS
- `government-alert.poller.js` — polls SACHET (NDMA CAP) per state on an interval
- `data_ingestion/poller.js` — polls IMD rainfall + district warnings (off by default)

All three are single-instance by design. Run more than one API process and they'll each
poll independently — dedupe by `source_ref` keeps the data correct, but the polling rate
multiplies. Moving these to a scheduled job is a documented prerequisite for horizontal
scaling.

**Internal routes.** `/api/v1/internal/{alerts,field-reports,data-ingestion}` are
service-to-service, guarded by `requireInternalAuth` (a shared `x-internal-token` secret),
not by user JWTs. They're mounted under their own top-level prefix so it's obvious in logs
which traffic is inter-service.

### 6.2 `ai_server/` — the ML/analysis gateway

A thin FastAPI app that mounts two sub-applications:

**`/frp` — field report processor.** Turns uncertain field evidence into corroborated
incident intelligence: Haversine DBSCAN clustering of nearby reports, EXIF location
validation against the submitted GPS, optional Qwen2.5-VL image understanding (with a
classical-CV fallback when the model isn't available), a Shapely-generated impact polygon,
and per-segment impact scores. Impact scoring is deliberately explainable:

```
0.50 spatial + 0.20 severity + 0.15 evidence confidence + 0.10 agreement + 0.05 freshness
```

Metric buffering uses UTM 46N (`EPSG:32646`) before converting back to WGS84 GeoJSON.
Remote image URLs are recorded but **never fetched** by this service — that keeps it from
becoming an open URL fetcher; the authenticated ingestion path downloads bytes first.

**`/analysis` — analysis engine.** `POST /flood-prediction` (segment risk scoring pipeline)
and `POST /district-connectivity` (which districts are cut off, and by what).

### 6.3 `router/` — truck-aware routing

`api/main.py` proxies `osrm-routed` and annotates each leg with `base_terrain_risk`:
`GET /route`, `GET /table`, `GET /health` (which also pings OSRM).

The graph pipeline, run from `router/osrm/docker-compose.yml`:

```
osrm-extract (ner_truck_profile.lua) → osrm-partition → osrm-customize → osrm-routed --algorithm mld
```

Live disruptions reach the graph without downtime: `pipeline/sync_disruptions.py` writes
every currently-slowed segment to `segment_weights.csv`, then `osrm-customize
--segment-speed-file` + `osrm-datastore` hot-swap the dataset into shared memory (hence
`ipc: host` on both containers). It writes **all** active disruptions, not the 30-minute
delta — `osrm-customize` rebuilds from the base extraction each run, so any omitted
segment silently reverts to baseline speed.

One non-obvious constraint documented in `pipeline/build_segments_gpkg.py`: OSRM ≥ 5.7
removed `--generate-edge-lookup`'s output, so there is no OSRM artifact mapping OSM way
IDs to graph edges. That mapping is derived from the PBF directly, using the same boundary
rules OSRM's extractor applies internally. This is what makes `segment_osm_nodes`
population a hard prerequisite rather than an optimization.

### 6.4 `client/web` — Command Center

Next.js 16 App Router, React 19, Tailwind 4, Zustand for state, Leaflet for maps.

- **`app/(dashboard)/`** — `command-center` (live map + event stream + intelligence
  drawer + convoy strip), `reports` (verification queue), `routes` (route planner with
  risk-annotated alternatives).
- **`app/api/auth/`** — a backend-for-frontend proxy. The browser never touches
  `/auth/refresh` directly: these routes hold the refresh token in an httpOnly cookie and
  hand JS only the access token (kept in memory in `store/authStore.ts`) plus the user
  object. A separate non-httpOnly `ROLE_COOKIE` exists purely so `middleware.ts` can do
  coarse route-gating without reading the token.
- **`middleware.ts`** — gates `/command-center`, `/reports`, `/routes` to Central
  Authority roles. It's a fast coarse gate; every actual write is still authorized by
  `requireAuth`/`requireRole` server-side.
- **`lib/config.ts`** — the only place backend URLs live: `API_BASE_URL` (Node),
  `WS_URL` (same origin, no `/api/v1`), `ROUTER_URL` (FastAPI).

### 6.5 `client/mobile` — field + driver app

Expo 57 / React Native 0.86 with `expo-router` groups per role:
`(auth)` → `(driver)` | `(officer)`.

- **Driver**: live trip assignments over Socket.IO (`trip:assigned`), map with route
  overlay via `react-native-webview` + OpenStreetMap, severity-tagged alert feed,
  mark-delivered, pull-to-refresh.
- **Officer**: geotagged field report capture with `expo-image-picker` +
  `expo-location`, submitted against the presign → PUT → `photo_keys` flow.
- Tokens live in `expo-secure-store`. Push via `expo-notifications` → FCM, registered by
  `PATCH /users/:id { fcm_token }` right after login.
- English / Hindi locales in `src/locales`.

## 7. Data model

`server/src/prisma/schema.prisma` is the source of truth — 24 models across six concerns:

| Concern | Models |
|---|---|
| Geography | `AdministrativeZone`, `District`, `Settlement`, `Poi`, `TransportFacility` |
| Road network | `RoadNode`, `RoadSegment`, `SegmentOsmNode`, `SegmentState` |
| Evidence & trust | `User`, `RefreshToken`, `FieldReport`, `Disruption`, `DisruptionEvidence` |
| Prediction | `WeatherObservation`, `RiskScore` |
| Routing | `RouteRequest`, `RouteGeometry` |
| Logistics | `Vehicle`, `Shipment`, `Trip`, `GpsPing`, `SupplyGap` |
| Comms | `Alert`, `Notification` |

Spatial columns are `Unsupported("geometry(...)")` — Prisma can't read or write them, so
anything touching geometry goes through `$queryRaw` in that module's repository. Raw-SQL
notes and index definitions live in `src/prisma/RAW_SQL_NOTES.md`.

Two things to know before writing queries here:

- **BigInt IDs** (segments, bridges, disruptions, field reports, alerts) serialize as JSON
  **strings**, not numbers — handled once via `app.set("json replacer", …)`. Parse
  accordingly on clients.
- **Decimal fields** (`reliability_alpha`, `reliability_beta`, …) are Prisma `Decimal`,
  which string-concatenates under `+`. Always `Number(x)` first.

## 8. API surface

Base: `/api/v1`. Production: `https://api.pravah-ner.tech/api/v1`.

| Mount | Module | Auth |
|---|---|---|
| `/auth` | register, login, OTP, password reset, refresh, logout, `/me` | mixed |
| `/users` | list/get/patch, role change, reliability, FCM token registration | Bearer |
| `/field-reports` | submit, presigned photo URL, queue feed, confirm/reject, snap-to-segment | Bearer |
| `/disruptions` | list/get/impact (public), add evidence, change status | mixed |
| `/roads`, `/bridges` | bbox segment queries, segment state, bridge attributes | mixed |
| `/routes` | `POST /` compute a vehicle-aware route, `GET /:requestId` | Bearer |
| `/gps` | single + batch pings (offline flush), latest per vehicle, trip history | Bearer |
| `/vehicles`, `/shipments` | fleet + consignment CRUD | Bearer |
| `/deliveries`, `/trips` | same router, two mounts — trips is the honest name | Bearer |
| `/predictions` | segment risk, heatmap (bbox + risk type + horizon), admin refresh | mixed |
| `/alerts`, `/notifications` | alert feed, `GET /notifications/me`, mark-as-read | Bearer |
| `/situational-awareness` | `supply-gaps`, `bottlenecks` built; `connectivity`, `accessibility` are 501 | public |
| `/internal/*` | service-to-service ingestion + ML scoring webhooks | `x-internal-token` |

`/deliveries` and `/trips` are the *same* router mounted twice: the mobile app calls
`/trips` and the table is `trips`, but `/deliveries` stays mounted so nothing already
pointing at it breaks.

**Rate limits.** 300 req/min per IP globally (except `/health`). Credential endpoints are
limited on two axes at once — per IP *and* per identifier — because limiting by identifier
alone lets an attacker rotate identifiers for unlimited volume: `login`, `otp/verify`,
`password/reset` at 30/15min per IP + 10/15min per identifier; `otp/request`,
`password/forgot` at 20/60min per IP + 5/60min per identifier.

Full endpoint-by-endpoint reference with bodies, query params, and role sets:
`docs/API_ENDPOINTS.md`. Route files are the source of truth when the two disagree.

## 9. Real-time channels

**WebSocket (Socket.IO).** Connects to the plain HTTP origin at `/socket.io` — not under
`/api/v1`. Auth is the same access token, passed as `socket.handshake.auth.token` (not a
header, since browsers can't set headers on a WS handshake).

Auto-joined rooms: `user:<user_id>`, `zone:<district_id>`, and `statewide` for
admin/state_officer. Clients can additionally `emit("trip:join", { trip_id })` to watch one
trip's GPS stream.

Server emits: `alert:new` (zone/statewide), `notification:new` (`user:<id>`),
`gps:update` (`trip:<id>`), `trip:assigned` (driver's room).

Single Socket.IO instance, no Redis adapter — correct at current scale, and a known
blocker for multi-instance deployment.

**Push and SMS.** Critical and emergency alerts fan out to FCM push (only if the user has
an `fcm_token`) and SMS (only if they have a `phone`). Both degrade to no-ops when their
credentials are absent, so WebSocket delivery keeps working in local dev. Android/FCM
only for now — iOS needs APNs→FCM bridging.

**Email.** OTP and password-reset codes go out via Brevo's transactional API. With
`BREVO_API_KEY` unset, codes are logged to the console instead — that's the intended local
dev path.

## 10. Local development

### Prerequisites

- Node 22, Python 3.12, Docker + Docker Compose
- PostgreSQL 17 with **PostGIS 3.5** and **pgRouting 3.6** (`CREATE EXTENSION` needs
  superuser, or `rds_superuser` on RDS)
- Redis (optional locally — the API boots without it; `/health/deep` will report it down)

### Backend API

```bash
cd server
cp .env.example .env          # fill DATABASE_URL, JWT secrets at minimum
npm install
npm run prisma:generate
npm run prisma:migrate        # applies all 16 migrations
npm run prisma:seed           # NER state-level administrative_zones
npm run dev                   # nodemon on :8000
```

Generate secrets with `openssl rand -base64 48`. Two migration caveats worth knowing:
several spatial GiST indexes were written down in `RAW_SQL_NOTES.md` before they were
migrated, so `prisma migrate status` reports clean regardless of whether they exist —
verify indexes directly in psql. And use `./node_modules/.bin/prisma`, never `npx prisma`:
npx will silently fetch the *latest* Prisma off the network if the local one is missing,
which is how a `prisma@8` release once generated a client for a schema pinned to 5.22.

### Web

```bash
cd client/web
# create .env.local — see §11 for the full key list (there's no committed example)
npm install
npm run dev                        # :3000
```

Defaults point at production (`https://api.pravah-ner.tech/api/v1`). Set
`NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1` to hit a local API, and add
`CORS_ORIGIN=http://localhost:3000` on the server side.

### Mobile

```bash
cd client/mobile
npm install
npx expo start
npm run typecheck    # tsc --noEmit
```

`.env` needs `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_ROUTER_URL`. On a physical device use
your machine's LAN IP, not `localhost`.

### AI server

```bash
cd ai_server
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8001
```

Vision is optional: `pip install -r field_report_processor/requirements-vision.txt` pulls
in the Qwen2.5-VL runtime (weights download to the HF cache on first image request,
several GB). Without it, the pipeline uses its classical-CV fallback and reports which
provider it used in every response.

### Router + OSRM

```bash
cd router
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt

cd osrm
docker compose --profile tools run --rm osrm-extract     # once, or on topology change
docker compose --profile tools run --rm osrm-partition
docker compose --profile tools run --rm osrm-customize
docker compose up -d osrm-routed                         # :5000, always running

cd .. && uvicorn api.main:app --reload --port 8000       # the FastAPI wrapper
```

The extract step needs `data/raw/ner_tagged.osm.pbf`. `deploy_router.sh` automates the
whole thing on a fresh Ubuntu 22.04/24.04 box.

## 11. Environment variables

`server/.env` — see `server/.env.example` for the annotated version:

| Group | Variables |
|---|---|
| Core | `DATABASE_URL`, `PORT`, `NODE_ENV`, `CORS_ORIGIN` |
| Auth | `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS` |
| Services | `REDIS_URL`, `OSRM_URL`, `ML_SERVICE_URL`, `INTERNAL_SERVICE_TOKEN` |
| Storage | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` |
| Rate limit | `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` |
| Push / SMS | `FCM_SERVICE_ACCOUNT_JSON`, `SMS_API_KEY`, `SMS_API_URL`, `SMS_SENDER_ID` |
| Email | `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` |
| Alerts | `NOTIFICATION_DISPATCH_INTERVAL_MS`, `ALERT_PROXIMITY_RADIUS_M` |
| SACHET | `SACHET_BASE_URL`, `SACHET_STATES`, `SACHET_POLL_INTERVAL_MS` |
| IMD | `IMD_ENABLED`, `IMD_BASE_URL`, `IMD_RAINFALL_PATH`, `IMD_WARNINGS_PATH`, `IMD_API_KEY`, `IMD_API_KEY_HEADER`, `IMD_POLL_INTERVAL_MS`, `IMD_STATION_COORDINATES` |

`client/web/.env.local`: `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_WS_URL`,
`NEXT_PUBLIC_ROUTER_URL`, plus the seven `NEXT_PUBLIC_FIREBASE_*` values (including
`NEXT_PUBLIC_FIREBASE_VAPID_KEY` from Cloud Messaging → Web Push certificates).

`client/mobile/.env`: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_ROUTER_URL`.

`ai_server/.env`: `DATABASE_URL`, `OSRM_URL`, `PORT`, `QWEN_VL_MODEL_ID`.

`IMD_ENABLED` defaults to `false` — turn it on only once the IMD endpoints are actually
reachable from the deployment network. `SACHET_STATES` empty means the government-alert
poller has nothing to do and logs a warning at boot.

## 12. Deployment

Two EC2 boxes, RDS, Cloudflare in front. Not Fargate/ALB — that design was costed and
rejected (ECS structurally forces an ALB; ~$132/mo vs ~$66/mo for the same thing).

```
                            Users
                              │
                       ┌──────▼───────┐
                       │  Cloudflare  │  DNS + TLS + CDN + DDoS
                       └──────┬───────┘
            ┌─────────────────┴──────────────────────┐
            ▼                                        ▼
 ┌────────────────────┐        ┌──────────────────────────────────────┐
 │ Next.js (Workers)  │        │ EC2 app box · t3a.medium             │
 │ pravah-ner.tech    │──API──▶│  nginx :443  ← only public surface   │
 └────────────────────┘        │    /api/       → api:8000            │
                               │    /socket.io/ → api:8000  (WS)      │
 ┌────────────────────┐        │    /ml/        → ai:8001             │
 │ Cloudflare R2      │◀presign│  api (Express) · ai (FastAPI) · redis│
 │ photos, 0 egress   │  PUT   └───────┬──────────────────┬───────────┘
 └────────────────────┘                │ :5432            │ :5000
            ▲                          ▼                  ▼
            │ direct from phone  ┌────────────┐  ┌──────────────────────┐
            │ bytes never hit EC2│ RDS PG 17  │  │ EC2 OSRM box         │
            └────────────────────│ PostGIS +  │  │ osrm-routed :5000    │
                                 │ pgRouting  │  │ ⚠ MUST be x86_64     │
                                 └────────────┘  └──────────────────────┘
```

**CI/CD.** `.github/workflows/deploy-server.yml` and `deploy-ai-server.yml` trigger on
pushes to `Staging` that touch `server/**` or `ai_server/**`. Each builds a Docker image,
pushes to GHCR tagged with the commit SHA plus `latest`, then SSHes into the app box to
pull and restart that one container. You never restart the EC2 instance — you restart a
container, and it takes about 20 seconds.

Required secrets: `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY` (plus the automatic
`GITHUB_TOKEN` for GHCR).

**Photos never pass through Express.** The client asks for a presigned R2 PUT URL
(`POST /field-reports/photo-upload-url`), uploads bytes straight to R2, then submits the
returned key in `photo_keys`. Zero egress cost, no upload load on the API.

**Two proxy hops in prod.** Cloudflare → nginx → Express, so `trust proxy` must account
for both. `app.js` currently sets `1` (correct for local dev) — this needs revisiting
before the rate limiter can be trusted to see real client IPs in production.

## 13. Current build state

*Verified against route files on 2026-09-13.*

**Built and wired end to end:** bootstrap layer and all four core middleware; full
routes → controller → service → repository → validation stacks for `auth`, `users`,
`field-reports` (including R2 presign), `incidents` (the confidence engine, mounted at
`/disruptions`), `roads`/`bridges`, `routing`, `gps`, `vehicles`/`shipments`/`deliveries`,
`predictions`, `alerts`/`notifications` (WebSocket + FCM + SMS fan-out),
`situational-awareness` (supply-gaps and bottlenecks). SACHET and IMD ingestion pollers.
Web Command Center with role gating and BFF auth. Mobile auth, driver dashboard with live
trip assignment over WebSocket, officer field-report capture.

**Stubbed or missing:**

- `situational-awareness/connectivity` and `/accessibility` return `501 NOT_IMPLEMENTED` —
  both need nightly worker jobs that don't exist yet.
- Mobile: `offlineSync.ts` is an empty placeholder, so offline report queueing isn't real
  yet. `client/web/lib/api.ts` and `lib/i18n.ts` are empty (the working HTTP client is
  `lib/api/http.ts`).
- The mobile photo-upload flow doesn't call the presign endpoint yet — it's still passing
  local URIs as `photo_keys`.
- Auth has no "change password while logged in" flow (distinct from forgot-password).
- iOS push isn't wired — Android/FCM only.
- Several spatial GiST indexes from `RAW_SQL_NOTES.md` are still unmigrated.

## 14. Conventions for contributors

### Module-per-feature, not MVC

Each backend feature is a folder of five small files, rather than one shared
`controllers/` + `models/` + `routes/` tree:

```
routes → controller → service → repository → Prisma → Postgres
```

| File | Contains | Never contains |
|---|---|---|
| `*.routes.js` | wiring only, one line per endpoint; middleware order is `rate-limit → validate → controller` | logic |
| `*.controller.js` | HTTP in/out, ~3 lines per handler | business logic, `try/catch` |
| `*.service.js` | the actual logic; throws `AppError` | `req`, `res` |
| `*.repository.js` | every Prisma call and raw SQL for that module | anything else |
| `*.validation.js` | Zod schemas | logic |

The payoff: a service is unit-testable with no server running, and everything spatial is
confined to one file per feature. Controllers skip `try/catch` because Express 5
auto-forwards async rejections to the error middleware.

`shared/errors/app.error.js` (`AppError`) and `shared/utils/response.js` (`ok()`,
`paginated()`) are used by every module — one error shape, one success envelope, no
per-endpoint variation.

### Stack gotchas already solved — don't re-solve them

- **Prisma `Decimal` + `+` string-concatenates.** `Number(x)` first.
- **`res.json()` throws on raw BigInt.** Handled once via `app.set("json replacer", …)`.
- **`req.query` is read-only in Express 5.** Validated query params land on
  `req.validatedQuery`; never reassign `req.query`.
- **`express-rate-limit` v8** needs `ipKeyGenerator()` when a custom `keyGenerator` falls
  back to `req.ip`, or it throws at boot (IPv6 safety).
- **`app.use("*", …)` throws at boot in Express 5.** The 404 handler is a bare
  `app.use(fn)`.
- **Rate-limiting by identifier alone is bypassable.** Always pair it with a per-IP limiter.

### Locked decisions

Node 22 / Express 5 / Prisma 5.22 (pinned — do not upgrade mid-sprint) / PostgreSQL 17 +
PostGIS + pgRouting on RDS. Zod v4 (`z.email()`/`z.uuid()` top-level, `.issues` not
`.errors`). Argon2id, not bcrypt. Cloudflare R2 via presigned PUT. Single EC2 + Docker
Compose. National SSO (Parichay/DigiLocker) is explicitly deferred and documented as
future work — not faked for the demo.

## 15. Known limitations

Stated plainly, because a confidence-scoring system that hides its own uncertainty would
be self-defeating:

- **The trust model needs calibration.** Role priors, the τ decay constants, the
  corroboration coefficient, and the shrinkage pseudo-count are reasoned starting values,
  not fitted ones. They need a real-incident period to tune against.
- **Satellite revisit gap.** Sentinel-1 SAR has a 6–12 day revisit over NER. Between
  passes, field reports are the primary signal — which is exactly why the reliability model
  matters.
- **Offline sync needs eventual reconnectivity.** True dead zones delay sync rather than
  losing data, but "delayed" can still mean hours.
- **Single-instance workers.** The dispatch loop and both pollers assume one API process;
  Socket.IO has no Redis adapter. Horizontal scaling needs both addressed first.
- **ETA is heuristic.** `osrm_duration × learned_multiplier`, with P90 rather than mean
  reported — "90% chance of arriving by 4pm" is the useful statement for a medicine
  delivery, but the multiplier isn't trained on much history yet.
- **`trust proxy` is set for one hop, prod has two.** Rate-limit IP attribution is
  therefore not yet reliable behind Cloudflare + nginx.

## 16. Future scope

- Multimodal drone dispatch for ultra-critical medical supplies when roads fail entirely
- Satellite direct-to-device (NavIC) to remove shadow-zone dependence
- Dynamic freight diversion to rail and inland waterways (Brahmaputra NW-2) via the
  National Logistics Portal
- Automated PWD work-order triggers when persistent road damage is verified
- Plug-in adapters for PM Gati Shakti, ULIP, and state disaster authorities
- Geographic portability: swap the DEM and susceptibility rasters and the same pipeline
  covers Uttarakhand, J&K, or the Western Ghats

## 17. Team

**Team AARAMBH** — Team ID 887770

| Member | Owns |
|---|---|
| **Aditya Jain** | Backend lead, architecture, auth, the trust/confidence engine; acting PM |
| **Suhani Sharma** | Geo/OSM pipeline, the OSRM `router/` service, `ai_server/` ML pipelines (field report processor + analysis engine), `segment_osm_nodes` population, truck routing profile |
| **Deepti Yadav** | AI/ML — the prediction pipeline, SACHET + IMD data ingestion, Redis live GPS tracking |
| **Savita** | `client/mobile` — the Expo driver and field-officer apps |
| **Aditya Srivastava** | `client/web` — Command Center and public portal frontend |
| **Ayushi** | `vehicles` / `shipments` / `deliveries` modules |

---

<p align="center"><em>Built for Smart India Hackathon 2026 · SIH26002</em></p>
