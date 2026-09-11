-- Extend DisruptionOrReportType enum with pipeline-only labels
ALTER TYPE "DisruptionOrReportType" ADD VALUE IF NOT EXISTS 'road_blockage';
ALTER TYPE "DisruptionOrReportType" ADD VALUE IF NOT EXISTS 'traffic_disruption';
ALTER TYPE "DisruptionOrReportType" ADD VALUE IF NOT EXISTS 'other';

-- Extend Severity enum with unknown (pipeline cold-start default)
ALTER TYPE "Severity" ADD VALUE IF NOT EXISTS 'unknown';

-- Add AI-inferred incident_type to field_reports (nullable VARCHAR — no enum constraint
-- so the pipeline's internal labels e.g. ROAD_BLOCKAGE are stored verbatim)
ALTER TABLE "field_reports" ADD COLUMN IF NOT EXISTS "incident_type" VARCHAR(50);
