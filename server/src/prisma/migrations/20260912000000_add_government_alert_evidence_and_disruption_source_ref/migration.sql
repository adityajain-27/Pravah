-- Extend EvidenceSourceType: SACHET/IMD/CWC official government alerts
-- are a distinct evidence source from weather, field reports, ML
-- predictions, fleet telemetry, and news.
ALTER TYPE "EvidenceSourceType" ADD VALUE IF NOT EXISTS 'government_alert';

-- Disruption.source_ref: links a Disruption row back to the external
-- system's own identifier (namespaced, e.g. "sachet:1787763350097006"),
-- so re-polling an already-ingested external alert updates one row
-- instead of creating a duplicate Disruption each time. Closes the same
-- gap already flagged in alerts.service.js#ingestMlEvent's TODO for
-- field_intelligence's string incident_id.
ALTER TABLE "disruptions" ADD COLUMN "source_ref" TEXT;

CREATE INDEX "disruptions_source_ref_idx" ON "disruptions"("source_ref");
