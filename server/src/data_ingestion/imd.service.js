import { logger } from "../config/logger.js";
import { fetchDistrictRainfall, fetchDistrictWarnings } from "./imd.client.js";
import { normalizeImdObservation, normalizeImdWarning, recordsFrom } from "./imd.normalizer.js";
import { upsertImdObservation } from "./imd.repository.js";
import { upsertExternalDisruption } from "./disruption.repository.js";
import { rescoreDisruption } from "../modules/incidents/incidents.service.js";

function stationCoordinates() {
  try {
    return JSON.parse(process.env.IMD_STATION_COORDINATES || "{}");
  } catch {
    logger.warn("IMD_STATION_COORDINATES is invalid JSON; IMD records without provider coordinates remain non-spatial");
    return {};
  }
}

export async function ingestImd() {
  const fetchedAt = new Date();
  const coordinates = stationCoordinates();
  const [rainfallResult, warningsResult] = await Promise.allSettled([
    fetchDistrictRainfall(),
    fetchDistrictWarnings(),
  ]);
  const result = { observations: { fetched: 0, created: 0, updated: 0, skipped: 0 }, warnings: { fetched: 0, created: 0, updated: 0, skipped: 0 }, failures: [] };

  if (rainfallResult.status === "fulfilled") {
    for (const record of recordsFrom(rainfallResult.value)) {
      result.observations.fetched += 1;
      const normalized = normalizeImdObservation(record, { fetchedAt, stationCoordinates: coordinates });
      if (!normalized) { result.observations.skipped += 1; continue; }
      const saved = await upsertImdObservation(normalized);
      result.observations[saved.created ? "created" : "updated"] += 1;
    }
  } else {
    result.failures.push("rainfall");
    logger.error({ err: rainfallResult.reason }, "IMD rainfall ingestion failed");
  }

  if (warningsResult.status === "fulfilled") {
    for (const record of recordsFrom(warningsResult.value)) {
      result.warnings.fetched += 1;
      const normalized = normalizeImdWarning(record, { fetchedAt, stationCoordinates: coordinates });
      if (!normalized) { result.warnings.skipped += 1; continue; }
      const saved = await upsertExternalDisruption(normalized);
      result.warnings[saved.created ? "created" : "updated"] += 1;
      // upsertExternalDisruption() writes the disruption + its `weather`
      // evidence row, but segment_state is only ever written by
      // incidents.service.js — so without this an IMD flood warning sat in
      // the DB while routing carried on as if the road were open.
      try {
        await rescoreDisruption(saved.disruption_id);
      } catch (error) {
        logger.error({ err: error, disruption_id: saved.disruption_id }, "confidence rescore failed after IMD warning ingest");
      }
    }
  } else {
    result.failures.push("warnings");
    logger.error({ err: warningsResult.reason }, "IMD warning ingestion failed");
  }
  return result;
}
