#!/usr/bin/env python3
"""
server/scripts/simulate_gps.py
===============================
Walks a real trip's route geometry and POSTs GPS pings through the actual
production ingestion path (POST /gps/pings), so the demo shows a genuinely
live-updating truck — not a canned animation. There is no hardware GPS
device in this project (see CLAUDE.md), so this is the intended way to
demo live tracking, rerouting, and the confidence engine reacting in real
time.

Every ping goes through the real HTTP API: JWT auth as the demo driver,
Express validation, Postgres write, Redis cache, and the "gps:update"
WebSocket broadcast — the same path a real driver phone would use. Nothing
here writes to the database directly.

What it does:
  1. Logs in as the demo driver (savidkd@gmail.com) to get an access token.
  2. Fetches the trip (GET /trips/:id) and reads current_route_geom (falls
     back to planned_route_geom) — this is the same priority order
     TripRoutePanel.tsx uses on the dashboard.
  3. Walks the LineString coordinates at a configurable speed, POSTing one
     ping every --interval seconds to /gps/pings.
  4. Re-fetches the trip once per lap (default: every 10 pings) so a
     mid-drive reroute (incidents.service.js#updateTripReroute rewriting
     current_route_geom after a disruption) is picked up and the truck
     visibly bends onto the new path — instead of ignoring the reroute and
     walking the disruption zone.

Usage:
  python server/scripts/simulate_gps.py --trip-id 16
  python server/scripts/simulate_gps.py --trip-id 16 --speed-kmh 60 --interval 2
  python server/scripts/simulate_gps.py --trip-id 16 --api-base https://api.pravah-ner.tech/api/v1

Demo driver credentials come from project memory (docs/ demo accounts),
not from any seed script — savidkd@gmail.com / test@1122, role driver,
already the driver_id on real trips in the DB (verified against RDS).
"""

import argparse
import math
import os
import sys
import time
from datetime import datetime, timezone

import httpx

DEFAULT_API_BASE = os.getenv("PRAVAH_API_BASE", "https://api.pravah-ner.tech/api/v1")
DEFAULT_EMAIL = os.getenv("PRAVAH_DRIVER_EMAIL", "savidkd@gmail.com")
DEFAULT_PASSWORD = os.getenv("PRAVAH_DRIVER_PASSWORD", "test@1122")

# Access tokens are 15-minute JWTs (auth.service.js#issueTokenPair) — a long
# simulation run at even a modest ping interval will outlive one easily
# (900s / 3s interval = 300 pings), after which every subsequent ping 401s
# forever with no recovery. Refresh a couple of minutes early so a ping
# never lands in that dead window.
TOKEN_LIFETIME_S = 15 * 60
REFRESH_MARGIN_S = 120


class Session:
    """Holds the current access/refresh token pair and keeps it alive."""

    def __init__(self, client, api_base, email, password):
        self.client = client
        self.api_base = api_base
        self.email = email
        self.password = password
        self.access_token = None
        self.refresh_token = None
        self.expires_at = 0.0
        self.user = None
        self._login()

    def _login(self):
        resp = self.client.post(
            f"{self.api_base}/auth/login",
            json={"identifier": self.email, "password": self.password},
        )
        resp.raise_for_status()
        body = resp.json()
        if not body.get("ok"):
            raise RuntimeError(f"Login failed: {body}")
        data = body["data"]
        self.access_token = data["access_token"]
        self.refresh_token = data["refresh_token"]
        self.user = data["user"]
        self.expires_at = time.time() + TOKEN_LIFETIME_S

    def _refresh(self):
        resp = self.client.post(f"{self.api_base}/auth/refresh", json={"refresh_token": self.refresh_token})
        if resp.status_code >= 400:
            # Refresh token itself expired/revoked (30-day TTL, or reuse
            # detection killed every session) — a fresh login is the only
            # way forward, same as a driver's app would have to re-prompt.
            print("   ! refresh failed, logging in again", file=sys.stderr)
            self._login()
            return
        body = resp.json()
        data = body["data"]
        self.access_token = data["access_token"]
        self.refresh_token = data["refresh_token"]
        self.expires_at = time.time() + TOKEN_LIFETIME_S

    def ensure_fresh(self):
        if time.time() >= self.expires_at - REFRESH_MARGIN_S:
            self._refresh()

    def headers(self):
        return {"Authorization": f"Bearer {self.access_token}"}


def haversine_m(lon1, lat1, lon2, lat2):
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def fetch_trip(client, api_base, session, trip_id):
    session.ensure_fresh()
    resp = client.get(f"{api_base}/trips/{trip_id}", headers=session.headers())
    resp.raise_for_status()
    body = resp.json()
    if not body.get("ok"):
        raise RuntimeError(f"Fetch trip failed: {body}")
    return body["data"]


def route_coords(trip):
    # current_route_geom wins when present — same priority TripRoutePanel.tsx
    # uses, so what we walk matches what the dashboard would draw as "live".
    geom = trip.get("current_route_geom") or trip.get("planned_route_geom")
    if not geom or not geom.get("coordinates"):
        raise RuntimeError(
            f"Trip {trip['trip_id']} has no route geometry (current_route_geom and "
            "planned_route_geom both empty) — nothing to walk."
        )
    return geom["coordinates"], geom is trip.get("current_route_geom")


def build_walk(coords, speed_kmh, interval_s):
    """Resamples a coordinate list into fixed-time-step points at speed_kmh."""
    speed_mps = speed_kmh * 1000 / 3600
    step_m = speed_mps * interval_s

    points = []
    dist_since_point = 0.0
    points.append(coords[0])

    for i in range(1, len(coords)):
        lon1, lat1 = coords[i - 1]
        lon2, lat2 = coords[i]
        seg_len = haversine_m(lon1, lat1, lon2, lat2)
        if seg_len == 0:
            continue
        pos = 0.0
        while dist_since_point + (seg_len - pos) >= step_m:
            remaining = step_m - dist_since_point
            frac = min(1.0, (pos + remaining) / seg_len)
            lon = lon1 + (lon2 - lon1) * frac
            lat = lat1 + (lat2 - lat1) * frac
            points.append([lon, lat])
            pos += remaining
            dist_since_point = 0.0
        dist_since_point += seg_len - pos

    if points[-1] != coords[-1]:
        points.append(coords[-1])
    return points


def post_ping(client, api_base, session, vehicle_id, trip_id, lon, lat, speed_kmh, event_type="moving"):
    session.ensure_fresh()
    body = {
        "vehicle_id": vehicle_id,
        "trip_id": trip_id,
        "ts": datetime.now(timezone.utc).isoformat(),
        "lat": lat,
        "lng": lon,
        "speed_kmh": round(speed_kmh, 1),
        "event_type": event_type,
    }
    resp = client.post(f"{api_base}/gps/pings", json=body, headers=session.headers())
    if resp.status_code >= 400:
        print(f"  ! ping rejected ({resp.status_code}): {resp.text}", file=sys.stderr)
        return None
    return resp.json()


def main():
    parser = argparse.ArgumentParser(description="Walk a trip's route, posting live GPS pings through the real API.")
    parser.add_argument("--trip-id", type=int, required=True, help="Trip ID to simulate (must have route geometry).")
    parser.add_argument("--api-base", default=DEFAULT_API_BASE, help=f"API base URL (default: {DEFAULT_API_BASE})")
    parser.add_argument("--email", default=DEFAULT_EMAIL, help="Driver login email (must own the trip).")
    parser.add_argument("--password", default=DEFAULT_PASSWORD, help="Driver login password.")
    parser.add_argument("--speed-kmh", type=float, default=45.0, help="Simulated truck speed in km/h (default: 45).")
    parser.add_argument("--interval", type=float, default=3.0, help="Seconds between pings (default: 3).")
    parser.add_argument(
        "--reroute-check-every",
        type=int,
        default=10,
        help="Re-fetch the trip every N pings to pick up a mid-drive reroute (default: 10).",
    )
    parser.add_argument("--loop", action="store_true", help="Restart from the beginning after reaching the end.")
    args = parser.parse_args()

    with httpx.Client(timeout=20.0) as client:
        print(f"-> Logging in as {args.email} ...")
        session = Session(client, args.api_base, args.email, args.password)
        print(f"   Authenticated: {session.user['name']} ({session.user['role']})")

        print(f"-> Fetching trip {args.trip_id} ...")
        trip = fetch_trip(client, args.api_base, session, args.trip_id)
        vehicle_id = trip["vehicle_id"]
        print(f"   Vehicle {vehicle_id} ({trip.get('vehicle', {}).get('reg_no', '?')}), status={trip['status']}")

        coords, is_rerouted = route_coords(trip)
        source = "current_route_geom (live reroute)" if is_rerouted else "planned_route_geom"
        print(f"   Route source: {source}, {len(coords)} coordinate pairs")

        walk = build_walk(coords, args.speed_kmh, args.interval)
        print(f"   Resampled to {len(walk)} pings at {args.speed_kmh} km/h, one every {args.interval}s")
        print(f"-> Starting simulation. Ctrl+C to stop.\n")

        ping_count = 0
        while True:
            for i, (lon, lat) in enumerate(walk):
                event_type = "delivered" if i == len(walk) - 1 and not args.loop else "moving"
                result = post_ping(client, args.api_base, session, vehicle_id, args.trip_id, lon, lat, args.speed_kmh, event_type)
                ping_count += 1
                status = "ok" if result else "FAILED"
                print(f"   [{ping_count}] ({lat:.5f}, {lon:.5f}) speed={args.speed_kmh}km/h -> {status}")

                if ping_count % args.reroute_check_every == 0:
                    try:
                        fresh_trip = fetch_trip(client, args.api_base, session, args.trip_id)
                        fresh_coords, fresh_is_rerouted = route_coords(fresh_trip)
                        if fresh_is_rerouted and not is_rerouted:
                            print(f"   >> Reroute detected on trip {args.trip_id} — switching to new path.")
                            remaining_walk = build_walk(fresh_coords, args.speed_kmh, args.interval)
                            walk = walk[: i + 1] + remaining_walk
                            is_rerouted = True
                    except Exception as err:
                        print(f"   ! reroute check failed: {err}", file=sys.stderr)

                time.sleep(args.interval)

            if not args.loop:
                print("\n-> Reached end of route. Done.")
                break
            print("\n-> --loop set, restarting from origin.\n")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n-> Stopped.")
    except httpx.HTTPStatusError as err:
        print(f"HTTP error: {err.response.status_code} {err.response.text}", file=sys.stderr)
        sys.exit(1)
    except Exception as err:
        print(f"Error: {err}", file=sys.stderr)
        sys.exit(1)
