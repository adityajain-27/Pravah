-- ============================================================
-- Migration: 20261005173500_sachet_alerts_fields
-- Adds CAP 1.2 fields to sachet_alerts for 7 NER states RSS ingestion:
--   - event_name (Alert event field)
--   - category (Geo / Met / Transport / Infra)
--   - onset (CAP <cap:onset>)
--   - sent (CAP <cap:sent>)
--   - state (NER state slug)
--   - area_desc (CAP <cap:areaDesc>)
--   - references_id (CAP <cap:references> for supersession tracking)
-- ============================================================

CREATE TABLE IF NOT EXISTS sachet_alerts (
    alert_id        serial PRIMARY KEY,
    identifier      varchar(255) UNIQUE NOT NULL,
    event           varchar(100) NOT NULL,
    event_name      varchar(150),
    category        varchar(50),
    severity        varchar(50)  NOT NULL DEFAULT 'Unknown',
    certainty       varchar(50)  NOT NULL DEFAULT 'Unknown',
    urgency         varchar(50)  NOT NULL DEFAULT 'Unknown',
    headline        text,
    description     text,
    area_desc       text,
    state           varchar(50),
    references_id   text,
    geom            geometry(Geometry, 4326),
    district_codes  text[],
    sent            timestamp,
    effective       timestamp    NOT NULL DEFAULT now(),
    onset           timestamp,
    expires         timestamp,
    ingested_at     timestamp    NOT NULL DEFAULT now()
);

ALTER TABLE sachet_alerts
    ADD COLUMN IF NOT EXISTS event_name     varchar(150),
    ADD COLUMN IF NOT EXISTS category       varchar(50),
    ADD COLUMN IF NOT EXISTS onset          timestamp,
    ADD COLUMN IF NOT EXISTS sent           timestamp,
    ADD COLUMN IF NOT EXISTS state          varchar(50),
    ADD COLUMN IF NOT EXISTS area_desc      text,
    ADD COLUMN IF NOT EXISTS references_id  text;

UPDATE sachet_alerts
   SET event_name = event
 WHERE event_name IS NULL;

CREATE INDEX IF NOT EXISTS sachet_alerts_geom_gist_idx ON sachet_alerts USING GiST(geom);
CREATE INDEX IF NOT EXISTS sachet_alerts_identifier_idx ON sachet_alerts(identifier);
CREATE INDEX IF NOT EXISTS sachet_alerts_state_idx ON sachet_alerts(state);
CREATE INDEX IF NOT EXISTS sachet_alerts_effective_expires_idx ON sachet_alerts(effective, expires);
