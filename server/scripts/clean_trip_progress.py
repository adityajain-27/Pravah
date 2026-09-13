#!/usr/bin/env python3
"""
server/scripts/clean_trip_progress.py
=====================================
Selective or Full Cleanup Utility for Pravah.
Allows cleaning GPS tracking, Alerts, or Trips independently or all together.

Options:
  --gps-only    : Purges only `gps_pings` and resets trip progress to 0 km.
  --alerts-only : Purges only `alerts`, `notifications`, and SACHET disruption feeds.
  --reset-trips : Purges all trips & shipments (ready for fresh re-seed).
  (default)     : Cleans both GPS pings and Alerts, resetting trips to 'assigned'.

Usage:
  python server/scripts/clean_trip_progress.py --gps-only
  python server/scripts/clean_trip_progress.py --alerts-only
  python server/scripts/clean_trip_progress.py --reset-trips
  python server/scripts/clean_trip_progress.py
"""

import os
import sys
import argparse
import psycopg2

DEFAULT_DB_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:pravah-1122@localhost:5432/pravah"
)


def parse_args():
    parser = argparse.ArgumentParser(description="Pravah Database Cleanup Utility")
    parser.add_argument(
        "--db-url",
        default=DEFAULT_DB_URL,
        help="PostgreSQL connection URI (e.g. postgresql://postgres:pravah-1122@localhost:5432/pravah)"
    )
    parser.add_argument(
        "--gps-only",
        action="store_true",
        help="Only clean GPS pings and reset trips to 0 km (preserves all alerts)"
    )
    parser.add_argument(
        "--alerts-only",
        action="store_true",
        help="Only clean alerts and SACHET feeds (preserves all truck GPS tracking)"
    )
    parser.add_argument(
        "--reset-trips",
        action="store_true",
        help="Removes all existing trips and shipments so you can re-seed cleanly"
    )
    return parser.parse_args()


def clean_db_url(url: str) -> str:
    return url.split("?")[0]


def run_clean(db_url: str, gps_only: bool, alerts_only: bool, reset_trips: bool):
    clean_url = clean_db_url(db_url)
    print(f"Connecting to database: {clean_url.split('@')[-1] if '@' in clean_url else clean_url}")
    
    try:
        conn = psycopg2.connect(clean_url)
    except Exception as e:
        print(f"[ERROR] Could not connect to PostgreSQL: {e}")
        sys.exit(1)

    conn.autocommit = False
    cur = conn.cursor()

    do_gps = gps_only or (not alerts_only)
    do_alerts = alerts_only or (not gps_only)

    try:
        # 1. Clean GPS Pings
        if do_gps and not alerts_only:
            cur.execute("DELETE FROM gps_pings;")
            deleted_pings = cur.rowcount
            print(f"-> Cleared {deleted_pings} GPS pings from `gps_pings`.")

        # 2. Clean Alerts & SACHET Disruptions
        if do_alerts and not gps_only:
            cur.execute("DELETE FROM notifications;")
            notifs_deleted = cur.rowcount
            cur.execute("DELETE FROM alerts;")
            alerts_deleted = cur.rowcount
            cur.execute("DELETE FROM disruption_evidence WHERE source_type = 'government_alert';")
            cur.execute("DELETE FROM disruptions WHERE source_ref LIKE 'sachet:%%';")
            disruptions_deleted = cur.rowcount
            print(f"-> Cleared {alerts_deleted} alerts, {notifs_deleted} notifications, and SACHET disruption feeds ({disruptions_deleted} rows).")

        # 3. Trips handling
        if reset_trips:
            cur.execute("DELETE FROM trips;")
            cur.execute("DELETE FROM shipments;")
            print("-> Deleted ALL trips and shipments. Ready for a fresh re-seed.")
        elif do_gps:
            cur.execute("""
                UPDATE trips
                SET status = 'assigned',
                    current_route_geom = planned_route_geom,
                    actual_arrived_at = NULL;
            """)
            updated_trips = cur.rowcount
            cur.execute("""
                UPDATE shipments
                SET status = 'assigned'
                WHERE shipment_id IN (SELECT shipment_id FROM trips WHERE shipment_id IS NOT NULL);
            """)
            cur.execute("UPDATE vehicles SET status = 'available';")
            print(f"-> Reset {updated_trips} trips to status='assigned' (planned paths preserved).")

        conn.commit()
        print("\n==============================================================")
        print("  CLEANUP OPERATION COMPLETED SUCCESSFULLY")
        print("==============================================================\n")

    except Exception as e:
        conn.rollback()
        print(f"[ERROR] Cleanup failed: {e}")
        raise e
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    args = parse_args()
    run_clean(
        db_url=args.db_url,
        gps_only=args.gps_only,
        alerts_only=args.alerts_only,
        reset_trips=args.reset_trips
    )
