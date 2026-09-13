-- ============================================================
-- Migration: 20260912220500_add_segment_disruption_predictions
--
-- Persists multi-hazard disruption predictions computed by
-- flood_prediction_pipeline.py (flood, landslide, heavy_rain),
-- along with categorical risk level, impact, recommendations,
-- and explanatory triggers (reasons).
-- ============================================================

-- CreateTable
CREATE TABLE "segment_disruption_predictions" (
    "id"                             BIGSERIAL NOT NULL,
    "segment_id"                     BIGINT NOT NULL,
    "route_name"                     VARCHAR(100),
    "ts"                             TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_until"                    TIMESTAMPTZ,
    "horizon_h"                      VARCHAR(10) NOT NULL DEFAULT '24h',
    "flood_probability"              DECIMAL(5, 4) NOT NULL,
    "landslide_probability"          DECIMAL(5, 4) NOT NULL,
    "heavy_rain_probability"         DECIMAL(5, 4) NOT NULL,
    "overall_disruption_probability" DECIMAL(5, 4) NOT NULL,
    "risk_level"                     VARCHAR(20) NOT NULL,
    "expected_impact"                VARCHAR(20) NOT NULL,
    "recommendation"                 VARCHAR(50) NOT NULL,
    "reasons"                        JSONB NOT NULL DEFAULT '[]'::jsonb,
    "model_version"                  VARCHAR(50) DEFAULT 'v1-xgboost-prod',
    "created_at"                     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "segment_disruption_predictions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "segment_disruption_predictions_segment_id_idx" ON "segment_disruption_predictions"("segment_id");

-- CreateIndex
CREATE INDEX "segment_disruption_predictions_ts_idx" ON "segment_disruption_predictions"("ts" DESC);

-- CreateIndex
CREATE INDEX "segment_disruption_predictions_segment_id_ts_idx" ON "segment_disruption_predictions"("segment_id", "ts" DESC);

-- CreateIndex
CREATE INDEX "segment_disruption_predictions_risk_level_idx" ON "segment_disruption_predictions"("risk_level");

-- AddForeignKey
ALTER TABLE "segment_disruption_predictions" ADD CONSTRAINT "segment_disruption_predictions_segment_id_fkey" FOREIGN KEY ("segment_id") REFERENCES "road_segments"("segment_id") ON DELETE CASCADE ON UPDATE CASCADE;
