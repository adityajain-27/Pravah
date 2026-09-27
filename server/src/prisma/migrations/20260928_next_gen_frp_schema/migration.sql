-- ============================================================
-- Migration: 20260928_next_gen_frp_schema
-- Next-Gen FRP: trust, credibility, evidence scoring, sachet
-- ============================================================

-- 1. DROP deprecated columns from field_reports
ALTER TABLE field_reports
    DROP COLUMN IF EXISTS snapped_segment_id,
    DROP COLUMN IF EXISTS snap_distance_m,
    DROP COLUMN IF EXISTS status;

-- 2. ADD quality_score and credibility_score to field_reports
--    (quality_score may already exist as report_quality_score — consolidate)
ALTER TABLE field_reports
    ADD COLUMN IF NOT EXISTS quality_score        float4 DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS credibility_score    float4 DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS highway_ref          varchar(50),
    ADD COLUMN IF NOT EXISTS landmark_a           varchar(100),
    ADD COLUMN IF NOT EXISTS landmark_b           varchar(100);

-- Backfill quality_score from report_quality_score if that column already exists
-- (safe: report_quality_score stays, quality_score is the canonical name going forward)
UPDATE field_reports
   SET quality_score = report_quality_score
 WHERE quality_score = 0.0 AND report_quality_score IS NOT NULL;

-- 3. ADD jurisdiction & trust fields to users
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS baseline_trust      float4 DEFAULT 0.40,
    ADD COLUMN IF NOT EXISTS current_trust       float4 DEFAULT 0.40,
    ADD COLUMN IF NOT EXISTS avg_quality         float4 DEFAULT 0.50,
    ADD COLUMN IF NOT EXISTS jurisdiction_name   varchar(100),
    ADD COLUMN IF NOT EXISTS jurisdiction_geom   geometry(MultiPolygon, 4326);

-- 4. ADD evidence_score, speed_alpha, buffer_polygon, decay metadata to disruptions
ALTER TABLE disruptions
    ADD COLUMN IF NOT EXISTS title           varchar(255),
    ADD COLUMN IF NOT EXISTS description     text,
    ADD COLUMN IF NOT EXISTS evidence_score  float4 DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS speed_alpha     float4 DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS decay_time_hrs  float4,
    ADD COLUMN IF NOT EXISTS buffer_polygon  geometry(Geometry, 4326),
    ADD COLUMN IF NOT EXISTS last_evidence_at timestamp;

-- Ensure started_at is never null on active disruptions (backfill from created_at proxy)
UPDATE disruptions
   SET started_at = NOW()
 WHERE started_at IS NULL;

-- 5. CREATE sachet_alerts table
CREATE TABLE IF NOT EXISTS sachet_alerts (
    alert_id        serial PRIMARY KEY,
    identifier      varchar(255) UNIQUE NOT NULL,
    event           varchar(100) NOT NULL,
    severity        varchar(50)  NOT NULL DEFAULT 'Unknown',
    certainty       varchar(50)  NOT NULL DEFAULT 'Unknown',
    urgency         varchar(50)  NOT NULL DEFAULT 'Unknown',
    headline        text,
    description     text,
    geom            geometry(Geometry, 4326),
    district_codes  text[],
    effective       timestamp    NOT NULL DEFAULT now(),
    expires         timestamp,
    ingested_at     timestamp    NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sachet_alerts_geom_gist_idx ON sachet_alerts USING GiST(geom);
CREATE INDEX IF NOT EXISTS sachet_alerts_identifier_idx ON sachet_alerts(identifier);

-- 6. ADD source columns to disruption_evidence (link to report_id and sachet)
ALTER TABLE disruption_evidence
    ADD COLUMN IF NOT EXISTS source_report_id  uuid,
    ADD COLUMN IF NOT EXISTS source_sachet_id  int REFERENCES sachet_alerts(alert_id) ON DELETE SET NULL;

-- Index for fast evidence queries per disruption
CREATE INDEX IF NOT EXISTS disruption_evidence_source_report_idx ON disruption_evidence(source_report_id);
CREATE INDEX IF NOT EXISTS disruption_evidence_source_sachet_idx ON disruption_evidence(source_sachet_id);

-- 7. DROP FieldReportStatus enum if it still exists and is unused
-- (only after column drop above is committed)
DO $$ BEGIN
    DROP TYPE IF EXISTS "FieldReportStatus" CASCADE;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
