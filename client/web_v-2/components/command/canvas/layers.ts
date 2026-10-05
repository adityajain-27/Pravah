import type { RiskHorizon, RiskType } from "@/lib/types/api";

export type LayerState = {
  segments: boolean;
  heat: boolean;
  trucks: boolean;
  disruptions: boolean;
  riskType: RiskType;
  horizon: RiskHorizon;
};

export const DEFAULT_LAYERS: LayerState = {
  segments: true,
  heat: false,
  trucks: true,
  disruptions: true,
  riskType: "landslide",
  horizon: "24h",
};

export const RISK_TYPES: RiskType[] = ["landslide", "flood", "congestion"];
export const HORIZONS: RiskHorizon[] = ["24h", "72h"];

/** Live trucks rendered at once; each one holds a socket room subscription. */
export const TRUCK_CAP = 30;
