-- Migration: 20261005200000_field_report_review_status
-- Restores the officer review state dropped in 20260928_next_gen_frp_schema,
-- plus a reviewer note (required by the API when rejecting).

DO $$ BEGIN
    CREATE TYPE "FieldReportStatus" AS ENUM ('pending', 'confirmed', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE field_reports
    ADD COLUMN IF NOT EXISTS status      "FieldReportStatus" NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS review_note TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_by UUID,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS field_reports_status_created_at_idx
    ON field_reports (status, created_at DESC);
