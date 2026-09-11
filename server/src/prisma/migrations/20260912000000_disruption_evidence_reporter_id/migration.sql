-- Adds reporter_id to disruption_evidence — needed by the incidents
-- confidence engine (incidents.confidence.js) twice: to weight a piece of
-- field-report evidence by that reporter's reliability_alpha/beta, and to
-- detect that N reports from the SAME person are not N independent
-- confirmations (docs/PLAN_RECONCILIATION.md §4, "Migration B").
--
-- Nullable: weather / fleet_telemetry / ml_prediction / news evidence has
-- no human reporter behind it. Additive-only, safe against a live table —
-- nothing reads or writes it until the incidents module ships.
ALTER TABLE disruption_evidence ADD COLUMN reporter_id UUID;

ALTER TABLE disruption_evidence
  ADD CONSTRAINT disruption_evidence_reporter_id_fkey
  FOREIGN KEY (reporter_id) REFERENCES users(user_id);

CREATE INDEX idx_disruption_evidence_reporter_id ON disruption_evidence(reporter_id);
