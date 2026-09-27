-- Migration: 20260928_field_report_content_and_caption
-- Adds raw report description and VLM generated caption to field_reports

ALTER TABLE field_reports
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS ai_caption  TEXT;
