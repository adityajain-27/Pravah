#!/usr/bin/env python3
"""
server/scripts/seed_demo_data.py
================================
Seeds demo data directly into PostgreSQL (AWS instance or local via SSH tunnel):
  1. 1 Driver User + 1 Vehicle (Truck) assigned
  2. 3 Trips on challenging NER terrain (Guwahati -> Silchar, Silchar -> Haflong, Haflong -> Diphu)
  3. 2 Field Officers (State Officer & District Officer)
  4. 2 Field Reports & Disruptions (>10km apart) with PostGIS geometries
  5. Fallback SACHET alerts and Supply Gaps for dashboard display

Usage:
  python server/scripts/seed_demo_data.py
  python server/scripts/seed_demo_data.py --db-url "postgresql://postgres:pravah-1122@localhost:5432/pravah"
  python server/scripts/seed_demo_data.py --db-url "postgresql://<user>:<password>@<aws-host>:5432/pravah"
"""

import os
import sys
import uuid
import argparse
from datetime import datetime, timezone, timedelta
import psycopg2
from psycopg2.extras import RealDictCursor

DEFAULT_DB_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:pravah-1122@localhost:5432/pravah"
)

# Challenging terrain routes (LineStrings across Assam / Meghalaya hills)
ROUTE_GUWAHATI_SILCHAR = (
    "LINESTRING("
    "91.7362 26.1445, 91.8500 25.9500, 92.1500 25.6800, 92.2000 25.5000, "
    "92.3500 25.2000, 92.5000 25.0500, 92.7000 24.9000, 92.7959 24.8333"
    ")"
)

ROUTE_SILCHAR_HAFLONG = (
    "LINESTRING("
    "92.7959 24.8333, 92.8500 24.9500, 92.9500 25.0500, 93.0000 25.1200, "
    "93.0180 25.1780"
    ")"
)

ROUTE_HAFLONG_DIPHU = (
    "LINESTRING("
    "93.0180 25.1780, 93.1200 25.3500, 93.2500 25.5500, 93.4000 25.7000, "
    "93.4310 25.8450"
    ")"
)


def parse_args():
    parser = argparse.ArgumentParser(description="Seed Pravah demo data into PostgreSQL")
    parser.add_argument(
        "--db-url",
        default=DEFAULT_DB_URL,
        help="PostgreSQL connection URI (e.g. postgresql://user:pass@host:5432/pravah)"
    )
    return parser.parse_args()


def clean_db_url(url: str) -> str:
    # Strip ?schema=public if present for psycopg2 compatibility
    return url.split("?")[0]


def seed(db_url: str):
    clean_url = clean_db_url(db_url)
    print(f"Connecting to database: {clean_url.split('@')[-1] if '@' in clean_url else clean_url}")
    
    try:
        conn = psycopg2.connect(clean_url)
    except Exception as e:
        print(f"\n[ERROR] Failed to connect to PostgreSQL: {e}")
        print("Tip: If targeting AWS via SSH tunnel, ensure your tunnel is running on localhost:5432")
        print("Or specify the AWS URI: python seed_demo_data.py --db-url 'postgresql://user:pass@aws-host:5432/pravah'\n")
        sys.exit(1)

    conn.autocommit = False
    cur = conn.cursor(cursor_factory=RealDictCursor)

    try:
        now = datetime.now(timezone.utc)

        # -------------------------------------------------------------
        # 0. Check or fetch administrative zones (Districts)
        # -------------------------------------------------------------
        cur.execute("SELECT zone_id, name FROM administrative_zones WHERE level = 'district' LIMIT 5;")
        zones = cur.fetchall()
        zone_id = zones[0]["zone_id"] if zones else None

        if not zone_id:
            # Fallback: create a demo district zone if table is empty
            cur.execute("""
                INSERT INTO administrative_zones (name, level, source, source_ref)
                VALUES ('Kamrup Metropolitan', 'district', 'lgd', '285')
                RETURNING zone_id;
            """)
            zone_id = cur.fetchone()["zone_id"]
            print(f"-> Created fallback district zone: {zone_id}")
        else:
            print(f"-> Using existing district zone_id: {zone_id} ({zones[0]['name']})")

        # -------------------------------------------------------------
        # 1. Driver User
        # -------------------------------------------------------------
        driver_email = "driver.rajesh@pravah-ner.tech"
        driver_phone = "+919876500001"
        cur.execute("SELECT user_id FROM users WHERE email = %s;", (driver_email,))
        existing_driver = cur.fetchone()

        if existing_driver:
            driver_id = existing_driver["user_id"]
            print(f"-> Found existing driver: {driver_id}")
        else:
            driver_id = str(uuid.uuid4())
            cur.execute("""
                INSERT INTO users (
                    user_id, name, phone, email, role, district_id,
                    preferred_language, reliability_alpha, reliability_beta, is_verified, created_at
                ) VALUES (
                    %s, 'Rajesh Barman', %s, %s, 'driver', %s,
                    'as', 4.5, 0.5, true, %s
                );
            """, (driver_id, driver_phone, driver_email, zone_id, now))
            print(f"-> Created driver: Rajesh Barman ({driver_id})")

        # -------------------------------------------------------------
        # 2. Vehicle (Truck)
        # -------------------------------------------------------------
        truck_reg = "AS-01-EC-9942"
        cur.execute("SELECT vehicle_id FROM vehicles WHERE reg_no = %s;", (truck_reg,))
        existing_vehicle = cur.fetchone()

        if existing_vehicle:
            vehicle_id = existing_vehicle["vehicle_id"]
            cur.execute("""
                UPDATE vehicles
                SET current_driver_id = %s, status = 'on_trip'
                WHERE vehicle_id = %s;
            """, (driver_id, vehicle_id))
            print(f"-> Updated vehicle: {truck_reg} (vehicle_id={vehicle_id})")
        else:
            cur.execute("""
                INSERT INTO vehicles (
                    reg_no, type, gvw_tonnes, height_m, width_m,
                    current_driver_id, device_id, status
                ) VALUES (
                    %s, 'truck', 16.0, 3.8, 2.5,
                    %s, 'GPS-TRUCK-NER-01', 'on_trip'
                ) RETURNING vehicle_id;
            """, (truck_reg, driver_id))
            vehicle_id = cur.fetchone()["vehicle_id"]
            print(f"-> Created vehicle: {truck_reg} (vehicle_id={vehicle_id})")

        # -------------------------------------------------------------
        # 3. Shipments & 3 Assigned Trips in Challenging Terrain
        # -------------------------------------------------------------
        # Clean up old trips for this vehicle to keep demo state clean
        cur.execute("DELETE FROM trips WHERE vehicle_id = %s;", (vehicle_id,))

        trip_configs = [
            {
                "commodity": "medicine",
                "qty": 450.0,
                "origin_wkt": "POINT(91.7362 26.1445)",    # Guwahati Warehouse
                "dest_wkt": "POINT(92.7959 24.8333)",      # Silchar Civil Hospital
                "route_wkt": ROUTE_GUWAHATI_SILCHAR,
                "status": "assigned",
                "eta_hours": 9,
                "title": "Trip 1: Guwahati to Silchar (Barak Valley Hill Pass)"
            },
            {
                "commodity": "essential_food",
                "qty": 1200.0,
                "origin_wkt": "POINT(92.7959 24.8333)",    # Silchar
                "dest_wkt": "POINT(93.0180 25.1780)",      # Haflong (Dima Hasao)
                "route_wkt": ROUTE_SILCHAR_HAFLONG,
                "status": "assigned",
                "eta_hours": 5,
                "title": "Trip 2: Silchar to Haflong (Dima Hasao Hill Climb)"
            },
            {
                "commodity": "fuel",
                "qty": 800.0,
                "origin_wkt": "POINT(93.0180 25.1780)",    # Haflong
                "dest_wkt": "POINT(93.4310 25.8450)",      # Diphu (Karbi Anglong)
                "route_wkt": ROUTE_HAFLONG_DIPHU,
                "status": "assigned",
                "eta_hours": 6,
                "title": "Trip 3: Haflong to Diphu (Challenging Valley Road)"
            }
        ]

        created_trips = []
        for cfg in trip_configs:
            # Create Shipment
            cur.execute("""
                INSERT INTO shipments (
                    commodity_type, priority, quantity, origin_geom, dest_geom, status
                ) VALUES (
                    %s, 'emergency', %s,
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    %s
                ) RETURNING shipment_id;
            """, (cfg["commodity"], cfg["qty"], cfg["origin_wkt"], cfg["dest_wkt"], cfg["status"]))
            shipment_id = cur.fetchone()["shipment_id"]

            # Create Trip
            eta_time = now + timedelta(hours=cfg["eta_hours"])
            cur.execute("""
                INSERT INTO trips (
                    shipment_id, vehicle_id, driver_id,
                    planned_route_geom, current_route_geom,
                    planned_segment_ids, status, eta, eta_p90
                ) VALUES (
                    %s, %s, %s,
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    ARRAY[]::bigint[], %s, %s, %s
                ) RETURNING trip_id;
            """, (
                shipment_id, vehicle_id, driver_id,
                cfg["route_wkt"], cfg["route_wkt"],
                cfg["status"], eta_time, eta_time + timedelta(minutes=45)
            ))
            trip_id = cur.fetchone()["trip_id"]
            created_trips.append(trip_id)
            print(f"-> Created {cfg['title']} (trip_id={trip_id})")

        # -------------------------------------------------------------
        # 3b. Pending Shipments / Deliveries (Awaiting Dispatch & Assignment)
        # -------------------------------------------------------------
        pending_configs = [
            {
                "commodity": "medicine",
                "priority": "emergency",
                "qty": 350.0,
                "origin_wkt": "POINT(91.7362 26.1445)",  # Guwahati Central Depot
                "dest_wkt": "POINT(92.7920 26.6338)",    # Tezpur Civil Hospital
                "title": "Emergency Medicine (Guwahati -> Tezpur)"
            },
            {
                "commodity": "essential_food",
                "priority": "essential",
                "qty": 2400.0,
                "origin_wkt": "POINT(91.7362 26.1445)",  # Guwahati Depot
                "dest_wkt": "POINT(93.7200 26.1500)",    # Golaghat Flood Relief Center
                "title": "Ration & Relief Food (Guwahati -> Golaghat)"
            },
            {
                "commodity": "general",
                "priority": "emergency",
                "qty": 500.0,
                "origin_wkt": "POINT(92.7959 24.8333)",  # Silchar Hub
                "dest_wkt": "POINT(92.4100 24.5800)",    # Hailakandi Sub-Division Hospital
                "title": "Water Purification & Medical Kits (Silchar -> Hailakandi)"
            }
        ]

        created_pending_ids = []
        for p in pending_configs:
            cur.execute("""
                INSERT INTO shipments (
                    commodity_type, priority, quantity, origin_geom, dest_geom, status
                ) VALUES (
                    %s, %s, %s,
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    'pending'
                ) RETURNING shipment_id;
            """, (p["commodity"], p["priority"], p["qty"], p["origin_wkt"], p["dest_wkt"]))
            s_id = cur.fetchone()["shipment_id"]
            created_pending_ids.append(s_id)
            print(f"-> Created Pending Shipment #{s_id}: {p['title']}")

        # -------------------------------------------------------------
        # 4. 2 Field Officers
        # -------------------------------------------------------------
        officers = [
            {
                "name": "Manas Pratim Das",
                "phone": "+919876500002",
                "email": "officer.manas@pravah-ner.tech",
                "role": "state_officer",
                "lang": "en"
            },
            {
                "name": "Ananya Sharma",
                "phone": "+919876500003",
                "email": "officer.ananya@pravah-ner.tech",
                "role": "district_officer",
                "lang": "as"
            }
        ]

        officer_ids = []
        for off in officers:
            cur.execute("SELECT user_id FROM users WHERE email = %s;", (off["email"],))
            ex = cur.fetchone()
            if ex:
                off_id = ex["user_id"]
            else:
                off_id = str(uuid.uuid4())
                cur.execute("""
                    INSERT INTO users (
                        user_id, name, phone, email, role, district_id,
                        preferred_language, reliability_alpha, reliability_beta, is_verified, created_at
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s,
                        %s, 5.0, 0.2, true, %s
                    );
                """, (off_id, off["name"], off["phone"], off["email"], off["role"], zone_id, off["lang"], now))
            officer_ids.append(off_id)
            print(f"-> Seeded Field Officer: {off['name']} ({off['role']})")

        # -------------------------------------------------------------
        # 5. 2 Field Reports & Areas of Impact (>10km apart)
        #    Point 1: Dima Hasao NH-27 (25.18° N, 93.02° E) - Landslide
        #    Point 2: Nagaon / Kaziranga NH-37 (26.58° N, 93.15° E) - Flood
        #    Distance between these two points is ~156 km (well > 10 km).
        # -------------------------------------------------------------
        reports_data = [
            {
                "reporter_id": officer_ids[0],
                "type": "landslide",
                "severity": "high",
                "lat": 25.1820,
                "lon": 93.0210,
                "incident_type": "ROAD_BLOCKAGE",
                "poly_wkt": "POLYGON((93.015 25.178, 93.028 25.178, 93.028 25.186, 93.015 25.186, 93.015 25.178))",
                "desc": "Heavy rockfall & mudslide blocking both lanes on NH-27 near Jatinga"
            },
            {
                "reporter_id": officer_ids[1],
                "type": "flood",
                "severity": "critical",
                "lat": 26.5810,
                "lon": 93.1530,
                "incident_type": "FLOOD",
                "poly_wkt": "POLYGON((93.140 26.570, 93.165 26.570, 93.165 26.592, 93.140 26.592, 93.140 26.570))",
                "desc": "Flash flooding overflowing Brahmaputra tributary across NH-37"
            }
        ]

        for rep in reports_data:
            client_rep_id = str(uuid.uuid4())
            # Insert Field Report
            cur.execute("""
                INSERT INTO field_reports (
                    client_report_id, reporter_id, geom, gps_accuracy_m,
                    type, severity, incident_type, photo_keys, captured_at, status, created_at
                ) VALUES (
                    %s, %s,
                    ST_SetSRID(ST_MakePoint(%s, %s), 4326),
                    4.5, %s, %s, %s, ARRAY['reports/demo_photo.jpg'], %s, 'confirmed', %s
                ) RETURNING report_id;
            """, (
                client_rep_id, rep["reporter_id"],
                rep["lon"], rep["lat"],
                rep["type"], rep["severity"], rep["incident_type"], now, now
            ))
            report_id = cur.fetchone()["report_id"]

            # Insert corresponding Disruption
            cur.execute("""
                INSERT INTO disruptions (
                    type, severity, status, geom, zone_id, source_ref,
                    confidence, confidence_breakdown, affected_segment_ids,
                    started_at, expected_clear_at
                ) VALUES (
                    %s, %s, 'active',
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    %s, %s, 0.92,
                    '{"authority": 0.95, "reliability": 0.90, "recency": 1.0, "corroboration": 1.0}'::jsonb,
                    ARRAY[]::bigint[], %s, %s
                ) RETURNING disruption_id;
            """, (
                rep["type"], rep["severity"], rep["poly_wkt"], zone_id,
                f"field_report:{report_id}", now, now + timedelta(hours=14)
            ))
            disruption_id = cur.fetchone()["disruption_id"]

            # Add Disruption Evidence
            cur.execute("""
                INSERT INTO disruption_evidence (
                    disruption_id, source_type, reporter_id, supports, weight, captured_at, ingested_at
                ) VALUES (
                    %s, 'field_report', %s, true, 0.95, %s, %s
                );
            """, (disruption_id, rep["reporter_id"], now, now))

            print(f"-> Created Field Report #{report_id} & Disruption #{disruption_id} at ({rep['lat']}, {rep['lon']}) [Distance > 150km apart]")

        # -------------------------------------------------------------
        # 6. Fallback SACHET Disaster Alerts & Supply Gaps
        # -------------------------------------------------------------
        sachet_alerts = [
            {
                "cap_id": f"sachet:NDMA-NER-{uuid.uuid4().hex[:8].upper()}",
                "event": "Flash Flood Warning",
                "type": "flood",
                "severity": "critical",
                "alert_type": "high_risk",
                "alert_severity": "emergency",
                "wkt": "POLYGON((92.50 24.70, 92.90 24.70, 92.90 25.10, 92.50 25.10, 92.50 24.70))"
            },
            {
                "cap_id": f"sachet:NDMA-NER-{uuid.uuid4().hex[:8].upper()}",
                "event": "Landslide Hazard Alert",
                "type": "landslide",
                "severity": "high",
                "alert_type": "blocked_road",
                "alert_severity": "critical",
                "wkt": "POLYGON((92.80 25.00, 93.20 25.00, 93.20 25.40, 92.80 25.40, 92.80 25.00))"
            }
        ]

        for sa in sachet_alerts:
            # Create government disruption record
            cur.execute("""
                INSERT INTO disruptions (
                    type, severity, status, geom, zone_id, source_ref,
                    confidence, confidence_breakdown, affected_segment_ids,
                    started_at, expected_clear_at
                ) VALUES (
                    %s, %s, 'active',
                    ST_SetSRID(ST_GeomFromText(%s), 4326),
                    %s, %s, 0.95,
                    '{"authority": 0.99, "reliability": 0.95, "recency": 1.0}'::jsonb,
                    ARRAY[]::bigint[], %s, %s
                ) RETURNING disruption_id;
            """, (
                sa["type"], sa["severity"], sa["wkt"], zone_id, sa["cap_id"],
                now, now + timedelta(hours=24)
            ))
            s_disruption_id = cur.fetchone()["disruption_id"]

            # Create sachet_alerts table record (with unexpired expires > now)
            cur.execute("""
                INSERT INTO sachet_alerts (
                    identifier, event, event_name, category, severity, certainty, urgency,
                    headline, description, area_desc, state, geom, district_codes,
                    sent, effective, onset, expires, ingested_at
                ) VALUES (
                    %s, %s, %s, 'Geo', %s, 'Observed', 'Immediate',
                    %s, %s, 'East Khasi Hills', 'meghalaya',
                    ST_SetSRID(ST_GeomFromText(%s), 4326), ARRAY['274']::text[],
                    %s, %s, %s, %s, %s
                ) ON CONFLICT (identifier) DO UPDATE
                SET expires = EXCLUDED.expires
                RETURNING alert_id;
            """, (
                sa["cap_id"], sa["event"], sa["event"], sa["severity"],
                f"Government Disaster Alert: {sa['event']}",
                f"Severe {sa['event']} advisory issued by disaster management authority.",
                sa["wkt"], now, now, now, now + timedelta(hours=24), now
            ))
            s_sachet_id = cur.fetchone()["alert_id"]

            # Add Disruption Evidence for government alert
            cur.execute("""
                INSERT INTO disruption_evidence (
                    disruption_id, source_type, supports, weight, captured_at, ingested_at, source_sachet_id
                ) VALUES (
                    %s, 'government_alert', true, 0.94, %s, %s, %s
                );
            """, (s_disruption_id, now, now, s_sachet_id))

            # Create Alert row
            cur.execute("""
                INSERT INTO alerts (
                    type, severity, disruption_id, trip_id, zone_id, geom, created_at
                ) VALUES (
                    %s, %s, %s, %s, %s,
                    ST_SetSRID(ST_GeomFromText(%s), 4326), %s
                ) RETURNING alert_id;
            """, (
                sa["alert_type"], sa["alert_severity"], s_disruption_id,
                created_trips[0], zone_id, sa["wkt"], now
            ))
            s_alert_id = cur.fetchone()["alert_id"]
            print(f"-> Seeded SACHET alert #{s_alert_id} ({sa['cap_id']})")

        # Supply Gaps for Dashboard
        #
        # ON CONFLICT targets the (zone_id, commodity_type) unique constraint
        # added in migration 20260929010000_supply_gap_unique_zone_commodity.
        # Without naming that target explicitly, "ON CONFLICT DO NOTHING" is
        # a no-op against any constraint that doesn't match the inserted
        # columns exactly, and every re-run of this script inserted a fresh
        # set of duplicate rows instead of leaving the existing ones alone
        # (this is what produced 3x identical cards on the dashboard).
        # DO UPDATE also means re-seeding refreshes the demo numbers instead
        # of silently being skipped once the rows already exist.
        cur.execute("""
            INSERT INTO supply_gaps (
                zone_id, commodity_type, priority, demand_qty, stock_days_remaining, is_cut_off, severity
            ) VALUES
                (%s, 'medicine', 'emergency', 1500.0, 1.5, true, 'critical'),
                (%s, 'fuel', 'essential', 4200.0, 2.0, false, 'shortage'),
                (%s, 'essential_food', 'general', 8000.0, 4.0, false, 'watch')
            ON CONFLICT (zone_id, commodity_type) DO UPDATE SET
                priority             = EXCLUDED.priority,
                demand_qty           = EXCLUDED.demand_qty,
                stock_days_remaining = EXCLUDED.stock_days_remaining,
                is_cut_off           = EXCLUDED.is_cut_off,
                severity             = EXCLUDED.severity;
        """, (zone_id, zone_id, zone_id))
        print("-> Seeded fallback supply gap indicators (upserted, no duplicates)")

        # Commit all changes
        conn.commit()
        print("\n==============================================================")
        print("  DEMO DATA SUCCESSFULLY COMMITTED TO DATABASE")
        print("==============================================================")
        print(f"Driver ID  : {driver_id} (Rajesh Barman)")
        print(f"Vehicle    : {truck_reg} (vehicle_id={vehicle_id})")
        print(f"Trips      : 3 assigned in challenging hill terrain ({created_trips})")
        print(f"Pending    : 3 pending shipments awaiting vehicle dispatch ({created_pending_ids})")
        print(f"Reports    : 2 locations >150km apart (Dima Hasao Landslide & Nagaon Flood)")
        print(f"Alerts     : SACHET NDMA emergency alerts active in DB")
        print("==============================================================\n")

    except Exception as e:
        conn.rollback()
        print(f"\n[ERROR] Transaction failed, rolled back: {e}")
        raise e
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    args = parse_args()
    seed(args.db_url)
