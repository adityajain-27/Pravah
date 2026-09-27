-- Add confidence breakdown columns to field_reports
ALTER TABLE field_reports
    ADD COLUMN IF NOT EXISTS report_quality_score   float4,
    ADD COLUMN IF NOT EXISTS agreement_score        float4,
    ADD COLUMN IF NOT EXISTS upvote_proportion      float4 DEFAULT 0.5,
    ADD COLUMN IF NOT EXISTS confidence_score       float4,
    ADD COLUMN IF NOT EXISTS reporter_trust_at_submit float4;

-- Add decay columns to disruptions (expected_clear_at already exists as expected_clear_at)
ALTER TABLE disruptions
    ADD COLUMN IF NOT EXISTS decay_half_life_hrs float4,
    ADD COLUMN IF NOT EXISTS alpha_at_report     float4;

-- Add alpha and clearance columns to segment_state
ALTER TABLE segment_state
    ADD COLUMN IF NOT EXISTS speed_alpha             float4,
    ADD COLUMN IF NOT EXISTS disruption_score        float4,
    ADD COLUMN IF NOT EXISTS estimated_clearance_at  timestamp;

-- Create report_votes table
CREATE TABLE IF NOT EXISTS report_votes (
    vote_id      bigserial  PRIMARY KEY,
    report_id    uuid       NOT NULL,  -- references field_reports.client_report_id
    voter_id     uuid       NOT NULL,  -- references users.user_id
    vote         smallint   NOT NULL CHECK (vote IN (-1, 1)),
    comment      text,
    voted_at     timestamp  NOT NULL DEFAULT now(),
    UNIQUE (report_id, voter_id)
);
CREATE INDEX IF NOT EXISTS report_votes_report_id_idx ON report_votes(report_id);

-- Gazetteer materialized view
CREATE MATERIALIZED VIEW IF NOT EXISTS gazetteer AS
    SELECT name, 'settlement'::text AS category, geom FROM settlements
    UNION ALL
    SELECT COALESCE(name, '') AS name, 'transport'::text AS category, geom FROM transport_facilities WHERE geom IS NOT NULL
    UNION ALL
    SELECT COALESCE(name, '') AS name, 'poi'::text AS category, geom FROM pois WHERE geom IS NOT NULL;

CREATE INDEX IF NOT EXISTS gazetteer_geom_idx ON gazetteer USING GiST (geom);
CREATE INDEX IF NOT EXISTS gazetteer_name_fts_idx ON gazetteer USING GIN (to_tsvector('simple', name));
