-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "postgis";

-- CreateEnum
CREATE TYPE "ZoneLevel" AS ENUM ('state', 'district', 'subdistrict', 'village');

-- CreateEnum
CREATE TYPE "ZoneSource" AS ENUM ('census', 'lgd', 'osm');

-- CreateEnum
CREATE TYPE "UserRoleType" AS ENUM ('admin', 'state_officer', 'district_officer', 'pwd_engineer', 'logistician', 'driver', 'citizen');

-- CreateEnum
CREATE TYPE "PreferredLanguage" AS ENUM ('en', 'hi', 'as');

-- CreateEnum
CREATE TYPE "SettlementKind" AS ENUM ('city', 'town', 'village', 'hamlet', 'habitation', 'suburb');

-- CreateEnum
CREATE TYPE "SettlementSource" AS ENUM ('osm', 'geosadak', 'census', 'lgd');

-- CreateEnum
CREATE TYPE "PoiKind" AS ENUM ('hospital', 'phc', 'fuel', 'police', 'relief_shelter', 'warehouse', 'cold_storage', 'helipad', 'ferry_ghat');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('low', 'medium', 'high', 'critical');

-- CreateEnum
CREATE TYPE "DisruptionOrReportType" AS ENUM ('landslide', 'flood', 'road_damage', 'bridge_damage', 'congestion');

-- CreateEnum
CREATE TYPE "FieldReportStatus" AS ENUM ('pending', 'confirmed', 'rejected');

-- CreateEnum
CREATE TYPE "DisruptionStatus" AS ENUM ('active', 'monitoring', 'resolved');

-- CreateEnum
CREATE TYPE "EvidenceSourceType" AS ENUM ('field_report', 'weather', 'fleet_telemetry', 'ml_prediction', 'news');

-- CreateEnum
CREATE TYPE "SegmentStatus" AS ENUM ('open', 'soft_avoid', 'heavy_avoid', 'impassable');

-- CreateEnum
CREATE TYPE "WeatherSource" AS ENUM ('imd', 'open_meteo');

-- CreateEnum
CREATE TYPE "RiskType" AS ENUM ('landslide', 'flood', 'congestion');

-- CreateEnum
CREATE TYPE "RiskHorizon" AS ENUM ('24h', '72h');

-- CreateEnum
CREATE TYPE "RoutePriority" AS ENUM ('emergency', 'essential', 'general');

-- CreateEnum
CREATE TYPE "RouteEngine" AS ENUM ('osrm', 'pgrouting');

-- CreateEnum
CREATE TYPE "SupplyGapSeverity" AS ENUM ('watch', 'shortage', 'critical');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('blocked_road', 'high_risk', 'delay', 'district_cutoff');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('info', 'warning', 'critical', 'emergency');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('ws', 'push', 'sms');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('queued', 'sent', 'delivered');

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('truck', 'mini_truck', 'pickup', 'motorcycle', 'boat', 'other');

-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('available', 'on_trip', 'maintenance', 'offline');

-- CreateEnum
CREATE TYPE "CommodityType" AS ENUM ('medicine', 'essential_food', 'fuel', 'agri_perishable', 'construction', 'general');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('pending', 'assigned', 'in_transit', 'delivered', 'cancelled');

-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('assigned', 'in_transit', 'delayed', 'delivered');

-- CreateEnum
CREATE TYPE "GpsEventType" AS ENUM ('moving', 'stopped_too_long', 'off_route', 'delivered');

-- CreateTable
CREATE TABLE "administrative_zones" (
    "zone_id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "name_local" TEXT,
    "lgd_code" TEXT,
    "level" "ZoneLevel" NOT NULL,
    "parent_id" INTEGER,
    "geom" geometry(MultiPolygon, 4326),
    "hq_place_id" INTEGER,
    "population" INTEGER,
    "area_sqkm" DECIMAL(12,3),
    "source" "ZoneSource",
    "source_ref" TEXT,

    CONSTRAINT "administrative_zones_pkey" PRIMARY KEY ("zone_id")
);

-- CreateTable
CREATE TABLE "users" (
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "password_hash" TEXT,
    "role" "UserRoleType" NOT NULL,
    "district_id" INTEGER,
    "preferred_language" "PreferredLanguage" NOT NULL DEFAULT 'en',
    "reliability_alpha" DECIMAL(6,2) NOT NULL DEFAULT 2,
    "reliability_beta" DECIMAL(6,2) NOT NULL DEFAULT 1,
    "reports_confirmed" INTEGER NOT NULL DEFAULT 0,
    "reports_rejected" INTEGER NOT NULL DEFAULT 0,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "fcm_token" TEXT,
    "last_seen_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "otp_code_hash" TEXT,
    "otp_expires_at" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "token_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "device_info" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("token_id")
);

-- CreateTable
CREATE TABLE "settlements" (
    "settlement_id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "name_local" TEXT,
    "kind" "SettlementKind" NOT NULL,
    "geom" geometry(Point, 4326),
    "population" INTEGER,
    "zone_id" INTEGER,
    "nearest_node_id" INTEGER,
    "source" "SettlementSource" NOT NULL,
    "source_ref" TEXT NOT NULL,

    CONSTRAINT "settlements_pkey" PRIMARY KEY ("settlement_id")
);

-- CreateTable
CREATE TABLE "pois" (
    "poi_id" SERIAL NOT NULL,
    "name" TEXT,
    "geom" geometry(Point, 4326),
    "kind" "PoiKind" NOT NULL,
    "capacity" INTEGER,
    "contact_phone" TEXT,
    "is_operational" BOOLEAN NOT NULL DEFAULT true,
    "zone_id" INTEGER,
    "nearest_node_id" INTEGER,

    CONSTRAINT "pois_pkey" PRIMARY KEY ("poi_id")
);

-- CreateTable
CREATE TABLE "road_nodes" (
    "node_id" SERIAL NOT NULL,
    "geom" geometry(Point, 4326),
    "junction_degree" INTEGER,

    CONSTRAINT "road_nodes_pkey" PRIMARY KEY ("node_id")
);

-- CreateTable
CREATE TABLE "road_segments" (
    "segment_id" BIGSERIAL NOT NULL,
    "zone_id" INTEGER,
    "geom" geometry(LineString, 4326),
    "length_m" DECIMAL(10,2),
    "source_node" INTEGER,
    "target_node" INTEGER,
    "max_height_m" DECIMAL(5,2),
    "max_weight_t" DECIMAL(6,2),
    "bridge_load_rating_t" DECIMAL(6,2),
    "gsi_susceptibility" DECIMAL(4,3),
    "avg_slope" DECIMAL(5,2),
    "practical_speed_kmh" DECIMAL(5,2),

    CONSTRAINT "road_segments_pkey" PRIMARY KEY ("segment_id")
);

-- CreateTable
CREATE TABLE "segment_osm_nodes" (
    "segment_id" BIGINT NOT NULL,
    "seq" INTEGER NOT NULL,
    "osm_node_id" BIGINT NOT NULL,

    CONSTRAINT "segment_osm_nodes_pkey" PRIMARY KEY ("segment_id","seq")
);

-- CreateTable
CREATE TABLE "field_reports" (
    "report_id" SERIAL NOT NULL,
    "client_report_id" UUID NOT NULL,
    "reporter_id" UUID,
    "geom" geometry(Point, 4326),
    "snapped_segment_id" BIGINT,
    "gps_accuracy_m" DECIMAL(6,2),
    "snap_distance_m" DECIMAL(6,2),
    "type" "DisruptionOrReportType" NOT NULL,
    "severity" "Severity" NOT NULL,
    "photo_keys" TEXT[],
    "captured_at" TIMESTAMP(3) NOT NULL,
    "status" "FieldReportStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "field_reports_pkey" PRIMARY KEY ("report_id")
);

-- CreateTable
CREATE TABLE "disruptions" (
    "disruption_id" SERIAL NOT NULL,
    "type" "DisruptionOrReportType" NOT NULL,
    "severity" "Severity" NOT NULL,
    "status" "DisruptionStatus" NOT NULL DEFAULT 'active',
    "geom" geometry(Geometry, 4326),
    "zone_id" INTEGER,
    "confidence" DECIMAL(3,2),
    "confidence_breakdown" JSONB,
    "affected_segment_ids" BIGINT[],
    "started_at" TIMESTAMP(3),
    "expected_clear_at" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "disruptions_pkey" PRIMARY KEY ("disruption_id")
);

-- CreateTable
CREATE TABLE "disruption_evidence" (
    "evidence_id" SERIAL NOT NULL,
    "disruption_id" INTEGER NOT NULL,
    "source_type" "EvidenceSourceType" NOT NULL,
    "supports" BOOLEAN NOT NULL,
    "weight" DECIMAL(6,4),
    "captured_at" TIMESTAMP(3),
    "ingested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disruption_evidence_pkey" PRIMARY KEY ("evidence_id")
);

-- CreateTable
CREATE TABLE "segment_state" (
    "segment_id" BIGINT NOT NULL,
    "status" "SegmentStatus" NOT NULL DEFAULT 'open',
    "confidence" DECIMAL(3,2),
    "predicted_risk_24h" DECIMAL(4,3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "segment_state_pkey" PRIMARY KEY ("segment_id")
);

-- CreateTable
CREATE TABLE "weather_observations" (
    "id" SERIAL NOT NULL,
    "station_or_grid_id" TEXT,
    "ts" TIMESTAMPTZ NOT NULL,
    "geom" geometry(Point, 4326),
    "rain_mm" DECIMAL(6,2),
    "temp_c" DECIMAL(5,2),
    "source" "WeatherSource" NOT NULL,
    "is_forecast" BOOLEAN NOT NULL DEFAULT false,
    "valid_at" TIMESTAMPTZ,

    CONSTRAINT "weather_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_scores" (
    "id" SERIAL NOT NULL,
    "segment_id" BIGINT,
    "ts" TIMESTAMPTZ NOT NULL,
    "horizon_h" "RiskHorizon" NOT NULL,
    "risk_type" "RiskType" NOT NULL,
    "probability" DECIMAL(5,4),

    CONSTRAINT "risk_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_requests" (
    "request_id" SERIAL NOT NULL,
    "user_id" UUID,
    "origin" geometry(Point, 4326),
    "destination" geometry(Point, 4326),
    "priority" "RoutePriority" NOT NULL DEFAULT 'general',
    "engine" "RouteEngine",
    "final_distance_km" DECIMAL(8,2),
    "final_duration_s" INTEGER,
    "eta_p90" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_requests_pkey" PRIMARY KEY ("request_id")
);

-- CreateTable
CREATE TABLE "route_geometries" (
    "route_id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "geom" geometry(LineString, 4326),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_geometries_pkey" PRIMARY KEY ("route_id")
);

-- CreateTable
CREATE TABLE "supply_gaps" (
    "gap_id" SERIAL NOT NULL,
    "zone_id" INTEGER,
    "commodity_type" "CommodityType" NOT NULL,
    "priority" "RoutePriority",
    "demand_qty" DECIMAL(12,2),
    "stock_days_remaining" DECIMAL(6,2),
    "is_cut_off" BOOLEAN NOT NULL DEFAULT false,
    "severity" "SupplyGapSeverity" NOT NULL,

    CONSTRAINT "supply_gaps_pkey" PRIMARY KEY ("gap_id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "alert_id" SERIAL NOT NULL,
    "type" "AlertType" NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "disruption_id" INTEGER,
    "trip_id" INTEGER,
    "zone_id" INTEGER,
    "geom" geometry(Geometry, 4326),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("alert_id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "notification_id" SERIAL NOT NULL,
    "alert_id" INTEGER,
    "user_id" UUID,
    "channel" "NotificationChannel" NOT NULL,
    "language" "PreferredLanguage" NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'queued',
    "dedupe_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("notification_id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "vehicle_id" SERIAL NOT NULL,
    "reg_no" TEXT NOT NULL,
    "type" "VehicleType" NOT NULL,
    "gvw_tonnes" DECIMAL(6,2),
    "height_m" DECIMAL(5,2),
    "width_m" DECIMAL(5,2),
    "current_driver_id" UUID,
    "device_id" TEXT,
    "status" "VehicleStatus" NOT NULL DEFAULT 'available',

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("vehicle_id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "shipment_id" SERIAL NOT NULL,
    "commodity_type" "CommodityType" NOT NULL,
    "priority" "RoutePriority",
    "quantity" DECIMAL(12,2),
    "origin_geom" geometry(Point, 4326),
    "dest_geom" geometry(Point, 4326),
    "status" "ShipmentStatus" NOT NULL DEFAULT 'pending',

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("shipment_id")
);

-- CreateTable
CREATE TABLE "trips" (
    "trip_id" SERIAL NOT NULL,
    "shipment_id" INTEGER,
    "vehicle_id" INTEGER,
    "driver_id" UUID,
    "planned_route_geom" geometry(LineString, 4326),
    "current_route_geom" geometry(LineString, 4326),
    "planned_segment_ids" BIGINT[],
    "status" "TripStatus" NOT NULL DEFAULT 'assigned',
    "eta" TIMESTAMP(3),
    "eta_p90" TIMESTAMP(3),
    "actual_arrived_at" TIMESTAMP(3),

    CONSTRAINT "trips_pkey" PRIMARY KEY ("trip_id")
);

-- CreateTable
CREATE TABLE "gps_pings" (
    "id" BIGSERIAL NOT NULL,
    "trip_id" INTEGER,
    "vehicle_id" INTEGER,
    "ts" TIMESTAMPTZ NOT NULL,
    "geom" geometry(Point, 4326),
    "speed_kmh" DECIMAL(5,2),
    "event_type" "GpsEventType" NOT NULL DEFAULT 'moving',

    CONSTRAINT "gps_pings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "administrative_zones_parent_id_idx" ON "administrative_zones"("parent_id");

-- CreateIndex
CREATE INDEX "administrative_zones_level_idx" ON "administrative_zones"("level");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_district_id_idx" ON "users"("district_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "settlements_zone_id_idx" ON "settlements"("zone_id");

-- CreateIndex
CREATE UNIQUE INDEX "settlements_source_source_ref_key" ON "settlements"("source", "source_ref");

-- CreateIndex
CREATE INDEX "pois_zone_id_idx" ON "pois"("zone_id");

-- CreateIndex
CREATE INDEX "pois_kind_idx" ON "pois"("kind");

-- CreateIndex
CREATE INDEX "road_segments_source_node_idx" ON "road_segments"("source_node");

-- CreateIndex
CREATE INDEX "road_segments_target_node_idx" ON "road_segments"("target_node");

-- CreateIndex
CREATE INDEX "segment_osm_nodes_osm_node_id_idx" ON "segment_osm_nodes"("osm_node_id");

-- CreateIndex
CREATE UNIQUE INDEX "field_reports_client_report_id_key" ON "field_reports"("client_report_id");

-- CreateIndex
CREATE INDEX "field_reports_reporter_id_idx" ON "field_reports"("reporter_id");

-- CreateIndex
CREATE INDEX "field_reports_snapped_segment_id_idx" ON "field_reports"("snapped_segment_id");

-- CreateIndex
CREATE INDEX "disruptions_zone_id_idx" ON "disruptions"("zone_id");

-- CreateIndex
CREATE INDEX "disruption_evidence_disruption_id_idx" ON "disruption_evidence"("disruption_id");

-- CreateIndex
CREATE INDEX "risk_scores_segment_id_idx" ON "risk_scores"("segment_id");

-- CreateIndex
CREATE INDEX "route_requests_user_id_idx" ON "route_requests"("user_id");

-- CreateIndex
CREATE INDEX "route_geometries_request_id_idx" ON "route_geometries"("request_id");

-- CreateIndex
CREATE INDEX "supply_gaps_zone_id_idx" ON "supply_gaps"("zone_id");

-- CreateIndex
CREATE INDEX "alerts_disruption_id_idx" ON "alerts"("disruption_id");

-- CreateIndex
CREATE INDEX "alerts_trip_id_idx" ON "alerts"("trip_id");

-- CreateIndex
CREATE INDEX "alerts_zone_id_idx" ON "alerts"("zone_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupe_hash_key" ON "notifications"("dedupe_hash");

-- CreateIndex
CREATE INDEX "notifications_alert_id_idx" ON "notifications"("alert_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_idx" ON "notifications"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_reg_no_key" ON "vehicles"("reg_no");

-- CreateIndex
CREATE INDEX "vehicles_current_driver_id_idx" ON "vehicles"("current_driver_id");

-- CreateIndex
CREATE INDEX "trips_shipment_id_idx" ON "trips"("shipment_id");

-- CreateIndex
CREATE INDEX "trips_vehicle_id_idx" ON "trips"("vehicle_id");

-- CreateIndex
CREATE INDEX "trips_driver_id_idx" ON "trips"("driver_id");

-- CreateIndex
CREATE INDEX "gps_pings_vehicle_id_idx" ON "gps_pings"("vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "gps_pings_trip_id_ts_key" ON "gps_pings"("trip_id", "ts");

-- AddForeignKey
ALTER TABLE "administrative_zones" ADD CONSTRAINT "administrative_zones_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "administrative_zones" ADD CONSTRAINT "administrative_zones_hq_place_id_fkey" FOREIGN KEY ("hq_place_id") REFERENCES "settlements"("settlement_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_nearest_node_id_fkey" FOREIGN KEY ("nearest_node_id") REFERENCES "road_nodes"("node_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pois" ADD CONSTRAINT "pois_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pois" ADD CONSTRAINT "pois_nearest_node_id_fkey" FOREIGN KEY ("nearest_node_id") REFERENCES "road_nodes"("node_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "road_segments" ADD CONSTRAINT "road_segments_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "road_segments" ADD CONSTRAINT "road_segments_source_node_fkey" FOREIGN KEY ("source_node") REFERENCES "road_nodes"("node_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "road_segments" ADD CONSTRAINT "road_segments_target_node_fkey" FOREIGN KEY ("target_node") REFERENCES "road_nodes"("node_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "segment_osm_nodes" ADD CONSTRAINT "segment_osm_nodes_segment_id_fkey" FOREIGN KEY ("segment_id") REFERENCES "road_segments"("segment_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_reports" ADD CONSTRAINT "field_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_reports" ADD CONSTRAINT "field_reports_snapped_segment_id_fkey" FOREIGN KEY ("snapped_segment_id") REFERENCES "road_segments"("segment_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disruptions" ADD CONSTRAINT "disruptions_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disruption_evidence" ADD CONSTRAINT "disruption_evidence_disruption_id_fkey" FOREIGN KEY ("disruption_id") REFERENCES "disruptions"("disruption_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "segment_state" ADD CONSTRAINT "segment_state_segment_id_fkey" FOREIGN KEY ("segment_id") REFERENCES "road_segments"("segment_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_scores" ADD CONSTRAINT "risk_scores_segment_id_fkey" FOREIGN KEY ("segment_id") REFERENCES "road_segments"("segment_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_requests" ADD CONSTRAINT "route_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_geometries" ADD CONSTRAINT "route_geometries_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "route_requests"("request_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supply_gaps" ADD CONSTRAINT "supply_gaps_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_disruption_id_fkey" FOREIGN KEY ("disruption_id") REFERENCES "disruptions"("disruption_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "administrative_zones"("zone_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "alerts"("alert_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_current_driver_id_fkey" FOREIGN KEY ("current_driver_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("shipment_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("vehicle_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gps_pings" ADD CONSTRAINT "gps_pings_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gps_pings" ADD CONSTRAINT "gps_pings_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("vehicle_id") ON DELETE SET NULL ON UPDATE CASCADE;

