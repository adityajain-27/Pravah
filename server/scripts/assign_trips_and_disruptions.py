#!/usr/bin/env python3
"""
server/scripts/assign_trips_and_disruptions.py
==============================================
Implements the full user workflow:
  1. Locates user 'Truck Driver' in users table and assigns a truck.
  2. Queries EC2 OSRM for 2 distinct trip routes (Guwahati->Silchar & Silchar->Haflong).
  3. Inserts both trips and their path geometries into the database.
  4. Keeps track of full list of node_ids for both trips.
  5. Selects 1 node from each path, builds a 1km buffer, and creates a 'landslide' disruption.
  6. Drops speed of all intersecting segments in road_segments to 0.9% of base_speed.
  7. Generates the OSRM segment_weights.csv file.
"""

import json
import os
import sys
import io
from datetime import datetime, timezone, timedelta
from pathlib import Path

# Fix Windows console encoding
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
if sys.stderr.encoding and sys.stderr.encoding.lower() not in ("utf-8", "utf8"):
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

import httpx
import psycopg2
from psycopg2.extras import RealDictCursor

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DB_URL = os.getenv("DATABASE_URL", "postgresql://postgres:pravah-1122@localhost:5432/pravah")
OSRM_BASE_URL = "https://router.pravah-ner.tech"
OUT_CSV_PATH = REPO_ROOT / "router" / "data" / "processed" / "segment_weights.csv"
NODE_LOG_PATH = REPO_ROOT / "router" / "data" / "processed" / "trip_node_lists.json"

def fetch_osrm_route(origin_lon, origin_lat, dest_lon, dest_lat):
    coords = f"{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
    url = f"{OSRM_BASE_URL}/route?coordinates={coords}&overview=full&geometries=geojson&annotations=true"
    print(f"Calling OSRM: {url}")
    with httpx.Client(timeout=45.0) as client:
        resp = client.get(url)
        if resp.status_code != 200:
            raise RuntimeError(f"OSRM request failed ({resp.status_code}): {resp.text}")
        data = resp.json()
        route = data["routes"][0]
        nodes = route["legs"][0]["annotation"]["nodes"]
        geometry = route["geometry"]
        distance_m = route["distance"]
        duration_s = route["duration"]
        return route, geometry, nodes, distance_m, duration_s

def main():
    print("=" * 70)
    print("  ASSIGNING 2 TRIPS, DISRUPTIONS & GENERATING OSRM SPEED FILE")
    print("=" * 70)

    conn = psycopg2.connect(DB_URL)
    conn.autocommit = False
    cur = conn.cursor(cursor_factory=RealDictCursor)

    try:
        now = datetime.now(timezone.utc)

        # -------------------------------------------------------------
        # 1. Locate Driver User 'Truck Driver'
        # -------------------------------------------------------------
        cur.execute("""
            SELECT user_id, name, email, role, district_id 
            FROM users 
            WHERE name ILIKE '%truck driver%' OR email = 'savidkd@gmail.com'
            ORDER BY created_at DESC 
            LIMIT 1;
        """)
        driver = cur.fetchone()
        if not driver:
            # Fallback to any user with role 'driver'
            cur.execute("SELECT user_id, name, email, role, district_id FROM users WHERE role = 'driver' LIMIT 1;")
            driver = cur.fetchone()

        if not driver:
            raise RuntimeError("No driver user found in users table!")

        driver_id = driver["user_id"]
        print(f"-> Driver Found: {driver['name']} ({driver['email']}), ID: {driver_id}")

        # Assign Vehicle
        cur.execute("""
            SELECT vehicle_id, reg_no, type 
            FROM vehicles 
            WHERE type = 'truck'
            ORDER BY vehicle_id DESC 
            LIMIT 1;
        """)
        veh = cur.fetchone()
        if not veh:
            raise RuntimeError("No truck found in vehicles table!")
        vehicle_id = veh["vehicle_id"]
        
        cur.execute("""
            UPDATE vehicles 
            SET current_driver_id = %s, status = 'on_trip' 
            WHERE vehicle_id = %s;
        """, (driver_id, vehicle_id))
        print(f"-> Assigned Truck: {veh['reg_no']} (vehicle_id={vehicle_id}) to driver.")

        # -------------------------------------------------------------
        # 2. Trip Configurations & OSRM Query
        # -------------------------------------------------------------
        trip_defs = [
            {
                "title": "Trip 1: Guwahati Warehouse -> Silchar Civil Hospital",
                "origin_name": "Guwahati Central Depot",
                "origin_coords": (91.7362, 26.1445),
                "dest_name": "Silchar Civil Hospital",
                "dest_coords": (92.7959, 24.8333),
                "commodity": "medicine",
                "priority": "emergency",
                "qty": 500.0,
            },
            {
                "title": "Trip 2: Silchar Hub -> Haflong Distribution Center",
                "origin_name": "Silchar Logistics Hub",
                "origin_coords": (92.7959, 24.8333),
                "dest_name": "Haflong Civil Center",
                "dest_coords": (93.0180, 25.1780),
                "commodity": "essential_food",
                "priority": "essential",
                "qty": 1200.0,
            }
        ]

        created_trips = []
        all_trip_nodes = {}

        for i, tdef in enumerate(trip_defs, 1):
            print(f"\n--- Processing {tdef['title']} ---")
            orig_lon, orig_lat = tdef["origin_coords"]
            dest_lon, dest_lat = tdef["dest_coords"]

            # Ask EC2 OSRM instance
            route, geom, nodes, dist_m, dur_s = fetch_osrm_route(orig_lon, orig_lat, dest_lon, dest_lat)
            all_trip_nodes[f"trip_{i}"] = {
                "title": tdef["title"],
                "node_count": len(nodes),
                "node_ids": nodes,
                "coordinates_count": len(geom["coordinates"]),
            }
            print(f"  ✓ OSRM Path retrieved: {dist_m/1000:.2f} km, {dur_s/3600:.2f} hrs, {len(nodes)} nodes")

            # Create Shipment
            cur.execute("""
                INSERT INTO shipments (
                    commodity_type, priority, quantity, origin_geom, dest_geom, status
                ) VALUES (
                    %s, %s, %s,
                    ST_SetSRID(ST_MakePoint(%s, %s), 4326),
                    ST_SetSRID(ST_MakePoint(%s, %s), 4326),
                    'assigned'
                ) RETURNING shipment_id;
            """, (tdef["commodity"], tdef["priority"], tdef["qty"], orig_lon, orig_lat, dest_lon, dest_lat))
            shipment_id = cur.fetchone()["shipment_id"]

            # Create Trip and store path geometry in trips table
            geom_json = json.dumps(geom)
            eta_time = now + timedelta(seconds=dur_s)
            eta_p90_time = eta_time + timedelta(minutes=45)

            cur.execute("""
                INSERT INTO trips (
                    shipment_id, vehicle_id, driver_id,
                    planned_route_geom, current_route_geom,
                    planned_segment_ids, status, eta, eta_p90
                ) VALUES (
                    %s, %s, %s,
                    ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326),
                    ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326),
                    ARRAY[]::bigint[], 'assigned', %s, %s
                ) RETURNING trip_id;
            """, (shipment_id, vehicle_id, driver_id, geom_json, geom_json, eta_time, eta_p90_time))
            trip_id = cur.fetchone()["trip_id"]
            created_trips.append({
                "trip_id": trip_id,
                "shipment_id": shipment_id,
                "title": tdef["title"],
                "nodes": nodes,
                "coordinates": geom["coordinates"],
            })
            print(f"  ✓ Stored path in trips table: trip_id={trip_id}, shipment_id={shipment_id}")

        # -------------------------------------------------------------
        # 3. Save full list of node_ids to JSON
        # -------------------------------------------------------------
        NODE_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(NODE_LOG_PATH, "w", encoding="utf-8") as f:
            json.dump(all_trip_nodes, f, indent=2)
        print(f"\n-> Saved full node lists to: {NODE_LOG_PATH}")

        # -------------------------------------------------------------
        # 4. Take 1 Node from Each Path, Draw 1km Buffer, Create Landslide Disruption
        # -------------------------------------------------------------
        # For Trip 1: Pick an intermediate node along the hill pass (e.g. index = len // 2)
        trip1 = created_trips[0]
        idx1 = len(trip1["nodes"]) // 2
        node1_id = trip1["nodes"][idx1]
        node1_lon, node1_lat = trip1["coordinates"][idx1]

        # For Trip 2: Pick an intermediate node along Dima Hasao ascent (e.g. index = len // 2)
        trip2 = created_trips[1]
        idx2 = len(trip2["nodes"]) // 2
        node2_id = trip2["nodes"][idx2]
        node2_lon, node2_lat = trip2["coordinates"][idx2]

        chosen_nodes = [
            {
                "trip_id": trip1["trip_id"],
                "node_id": node1_id,
                "lon": node1_lon,
                "lat": node1_lat,
                "label": "Trip 1 NH-6 Hill Section"
            },
            {
                "trip_id": trip2["trip_id"],
                "node_id": node2_id,
                "lon": node2_lon,
                "lat": node2_lat,
                "label": "Trip 2 NH-27 Dima Hasao Section"
            }
        ]

        total_affected_segments = []

        for c in chosen_nodes:
            print(f"\n--- Creating Landslide Disruption around {c['label']} ---")
            print(f"  Selected Node: {c['node_id']} at ({c['lon']:.6f}, {c['lat']:.6f})")

            # 1km buffer geometry
            # ST_Buffer on geography creates an accurate 1,000-meter spherical buffer
            cur.execute("""
                WITH buf AS (
                    SELECT ST_Buffer(ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography, 1000)::geometry AS geom
                )
                INSERT INTO disruptions (
                    type, severity, status, geom,
                    source_ref, confidence, confidence_breakdown,
                    affected_segment_ids, started_at, expected_clear_at
                )
                SELECT 
                    'landslide', 'critical', 'active', buf.geom,
                    %s, 0.95,
                    '{"authority": 0.95, "reliability": 0.90, "type": "landslide_1km_buffer"}'::jsonb,
                    ARRAY[]::bigint[], %s, %s
                FROM buf
                RETURNING disruption_id;
            """, (c["lon"], c["lat"], f"trip:{c['trip_id']}:node:{c['node_id']}", now, now + timedelta(hours=36)))
            disruption_id = cur.fetchone()["disruption_id"]
            print(f"  ✓ Disruption created in disruptions table: disruption_id={disruption_id}, type=landslide")

            # -------------------------------------------------------------
            # 5. Drop speed of all intersecting segments to 0.9% of base_speed
            # -------------------------------------------------------------
            cur.execute("""
                WITH dis AS (
                    SELECT geom FROM disruptions WHERE disruption_id = %s
                )
                SELECT segment_id, source_node, target_node, base_speed, current_speed
                FROM road_segments, dis
                WHERE ST_Intersects(road_segments.geom, dis.geom);
            """, (disruption_id,))
            intersecting = cur.fetchall()
            seg_ids = [r["segment_id"] for r in intersecting]
            print(f"  ✓ Found {len(seg_ids)} intersecting segments within 1km buffer")

            if seg_ids:
                # 0.9% of base_speed = base_speed * 0.009 (minimum 0.1 for DB constraint)
                cur.execute("""
                    UPDATE road_segments
                    SET current_speed = GREATEST(0.10, ROUND(base_speed * 0.009, 2))
                    WHERE segment_id = ANY(%s);
                """, (seg_ids,))

                # Record affected segment IDs in disruption
                cur.execute("""
                    UPDATE disruptions
                    SET affected_segment_ids = %s
                    WHERE disruption_id = %s;
                """, (seg_ids, disruption_id))

                total_affected_segments.extend(seg_ids)
                print(f"  ✓ Updated {len(seg_ids)} segments in road_segments to 0.9% of base_speed")

        conn.commit()
        print("\n" + "=" * 70)
        print("  DATABASE COMMITTED SUCCESSFULLY")
        print("=" * 70)

        # -------------------------------------------------------------
        # 6. Generate OSRM Segment Speed File (segment_weights.csv)
        # -------------------------------------------------------------
        print("\n--- Generating OSRM segment_weights.csv ---")
        cur.execute("""
            SELECT source_node, target_node, current_speed, base_speed
            FROM road_segments
            WHERE current_speed < base_speed
              AND source_node IS NOT NULL
              AND target_node IS NOT NULL;
        """)
        disrupted_rows = cur.fetchall()
        print(f"Total disrupted segments to sync to OSRM: {len(disrupted_rows)}")

        OUT_CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(OUT_CSV_PATH, "w", encoding="utf-8") as f:
            f.write("from_node,to_node,speed\n")
            for r in disrupted_rows:
                # OSRM requires speed >= 1.0 km/h (avoids division by zero in routing graph)
                spd = round(max(1.0, float(r["current_speed"])), 3)
                f.write(f"{r['source_node']},{r['target_node']},{spd}\n")

        print(f"✓ Written {len(disrupted_rows)} rows to: {OUT_CSV_PATH}")

    except Exception as e:
        conn.rollback()
        print(f"\n[ERROR] Transaction failed and rolled back: {e}")
        raise
    finally:
        cur.close()
        conn.close()

if __name__ == "__main__":
    main()
