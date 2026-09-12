// Every URL the frontend talks to, in one place.
//
// api.pravah-ner.tech/api/v1 is the real Node/Express backend
// (Pravah-Sih-Staging/server) — auth, disruptions, alerts, field-reports,
// gps, deliveries, vehicles, roads, bridges, predictions,
// situational-awareness, routing. This is the ONLY backend this app talks
// to for anything but truck routing and free-text place search.
//
// router.pravah-ner.tech is the separate FastAPI service in front of
// osrm-routed (Pravah-Sih-Staging/router) — used directly for the Route
// Planner's "explore risk-annotated alternatives" view. The Node backend
// also calls this same service server-side (see routing.service.js) when
// a route is actually dispatched against a vehicle, so both paths end up
// exercising it.
export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "https://api.pravah-ner.tech/api/v1";

// Socket.IO connects to the HTTP origin, not the /api/v1 prefix.
export const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, "") ||
  API_BASE_URL.replace(/\/api\/v1$/, "");

export const ROUTER_URL =
  process.env.NEXT_PUBLIC_ROUTER_URL?.replace(/\/$/, "") ||
  "https://router.pravah-ner.tech";
