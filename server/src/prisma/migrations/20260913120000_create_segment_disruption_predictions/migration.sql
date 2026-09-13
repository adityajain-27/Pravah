CREATE TABLE "segment_disruption_predictions" (
    "id" SERIAL NOT NULL,
    "segment_id" BIGINT NOT NULL,
    "route_name" TEXT NOT NULL DEFAULT '',
    "ts" TIMESTAMPTZ NOT NULL,
    "horizon_h" TEXT NOT NULL,
    "flood_probability" DECIMAL(5,4),
    "landslide_probability" DECIMAL(5,4),
    "heavy_rain_probability" DECIMAL(5,4),
    "overall_disruption_probability" DECIMAL(5,4),
    "risk_level" TEXT NOT NULL,
    "expected_impact" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "reasons" JSONB,
    "model_version" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "segment_disruption_predictions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "segment_disruption_predictions_segment_id_fkey"
      FOREIGN KEY ("segment_id") REFERENCES "road_segments"("segment_id")
      ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "segment_disruption_predictions_segment_id_horizon_h_ts_idx"
  ON "segment_disruption_predictions"("segment_id", "horizon_h", "ts");
