import { createHash } from "node:crypto";

const HAZARD_TYPE = [
  [/landslide|land\s*slide|mudslide/i, "landslide"],
  [/flood|flash flood|inundation|waterlogging/i, "flood"],
  [/bridge.*(damage|collapse|breach)/i, "bridge_damage"],
  [/road.*(damage|breach|collapse|block)/i, "road_damage"],
  [/roadblock|road block|blockage|obstruction/i, "road_blockage"],
];

const number = (value) => {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

function valueOf(record, names) {
  for (const name of names) {
    const value = record?.[name];
    if (value != null && value !== "") return value;
  }
  return null;
}

function timestamp(value, fallback) {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export function validCoordinates(latitude, longitude) {
  return Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && latitude >= -90 && latitude <= 90
    && longitude >= -180 && longitude <= 180;
}

export function recordsFrom(payload) {
  if (Array.isArray(payload)) return payload;
  for (const key of ["records", "data", "result", "results", "districts", "warnings", "rainfall"]) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

/** Normalize documented IMD API variants without pretending unknown fields exist. */
export function normalizeImdObservation(record, { fetchedAt = new Date(), stationCoordinates = {} } = {}) {
  const station = String(valueOf(record, [
    "station_or_grid_id", "station_id", "station", "stationName", "district_code", "district", "district_name", "name",
  ]) ?? "").trim();
  const ts = timestamp(valueOf(record, ["ts", "timestamp", "observation_time", "date_time", "datetime", "date"]), fetchedAt);
  const validAtValue = valueOf(record, ["valid_at", "validTime", "forecast_time", "forecast_for"]);
  const isForecast = Boolean(valueOf(record, ["is_forecast", "forecast"])) || validAtValue != null;
  const validAt = validAtValue ? timestamp(validAtValue, null) : null;
  const rainMm = number(valueOf(record, ["rain_mm", "rainfall", "rainfall_mm", "rain", "rainfall_24h"]));
  const tempC = number(valueOf(record, ["temp_c", "temperature", "temp", "temperature_c"]));
  const rawLat = number(valueOf(record, ["latitude", "lat"]));
  const rawLon = number(valueOf(record, ["longitude", "lon", "lng"]));
  const configured = stationCoordinates[station] || stationCoordinates[String(valueOf(record, ["district_code", "district"]) || "")];
  const latitude = rawLat ?? number(configured?.lat ?? configured?.latitude);
  const longitude = rawLon ?? number(configured?.lon ?? configured?.lng ?? configured?.longitude);

  // A row with neither measurement has no meaning for weather_observations.
  if (!station || (rainMm == null && tempC == null)) return null;
  return {
    station_or_grid_id: station,
    ts,
    valid_at: validAt,
    is_forecast: isForecast,
    rain_mm: rainMm,
    temp_c: tempC,
    latitude: validCoordinates(latitude, longitude) ? latitude : null,
    longitude: validCoordinates(latitude, longitude) ? longitude : null,
  };
}

export function mapImdWarningType(record) {
  const text = ["event", "warning", "warning_type", "phenomenon", "description", "message", "headline"]
    .map((key) => record?.[key]).filter(Boolean).join(" ");
  return HAZARD_TYPE.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

export function normalizeImdWarning(record, { fetchedAt = new Date(), stationCoordinates = {} } = {}) {
  const type = mapImdWarningType(record);
  if (!type) return null;
  const externalId = valueOf(record, ["identifier", "id", "warning_id", "alert_id", "reference"]);
  const station = String(valueOf(record, ["district_code", "district", "district_name", "station", "name"]) ?? "").trim();
  const rawLat = number(valueOf(record, ["latitude", "lat"]));
  const rawLon = number(valueOf(record, ["longitude", "lon", "lng"]));
  const configured = stationCoordinates[station];
  const latitude = rawLat ?? number(configured?.lat ?? configured?.latitude);
  const longitude = rawLon ?? number(configured?.lon ?? configured?.lng ?? configured?.longitude);
  const description = String(valueOf(record, ["description", "message", "headline", "warning", "event"]) ?? "").trim();
  const stableInput = JSON.stringify({ station, type, description, effective: valueOf(record, ["effective", "onset", "issued_at", "timestamp"]) });
  const sourceId = externalId ? String(externalId) : createHash("sha256").update(stableInput).digest("hex").slice(0, 24);
  const severityText = String(valueOf(record, ["severity", "level", "warning_level", "color"]) ?? "").toLowerCase();
  const severity = /red|extreme|very severe|critical/.test(severityText) ? "critical"
    : /orange|severe|high/.test(severityText) ? "high"
      : /yellow|moderate|medium/.test(severityText) ? "medium" : "low";

  return {
    source_ref: `imd:${sourceId}`,
    source_record_id: sourceId,
    type,
    severity,
    status: /cancel|withdraw|resolve|end/i.test(String(record?.status ?? "")) ? "resolved" : "active",
    started_at: timestamp(valueOf(record, ["effective", "onset", "issued_at", "timestamp"]), fetchedAt),
    expected_clear_at: timestamp(valueOf(record, ["expires", "valid_to", "end_time"]), null),
    latitude: validCoordinates(latitude, longitude) ? latitude : null,
    longitude: validCoordinates(latitude, longitude) ? longitude : null,
    confidence: /observed|nowcast/i.test(description) ? 0.85 : 0.7,
    metadata: { source_type: "IMD", source_record_id: sourceId, station_or_area: station || null, description: description || null },
  };
}
