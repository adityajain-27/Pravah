import test from "node:test";
import assert from "node:assert/strict";
import { normalizeImdObservation, normalizeImdWarning, validCoordinates } from "./imd.normalizer.js";

test("normalizes valid IMD rainfall and uses only configured verified coordinates", () => {
  const row = normalizeImdObservation(
    { district: "Kamrup", rainfall: "42.5", temperature: "27.4", timestamp: "2026-09-12T06:00:00Z" },
    { stationCoordinates: { Kamrup: { lat: 26.1445, lon: 91.7362 } } },
  );
  assert.equal(row.station_or_grid_id, "Kamrup");
  assert.equal(row.rain_mm, 42.5);
  assert.equal(row.latitude, 26.1445);
  assert.equal(row.longitude, 91.7362);
});

test("rejects weather rows with no station or measurement", () => {
  assert.equal(normalizeImdObservation({ district: "", rainfall: null, temperature: null }), null);
  assert.equal(validCoordinates(91, 91), false);
});

test("normalizes a hazardous IMD warning with a stable source reference", () => {
  const warning = normalizeImdWarning({ id: "imd-42", warning: "Heavy rain may cause flash flood", severity: "Orange", district: "Kamrup" });
  assert.equal(warning.source_ref, "imd:imd-42");
  assert.equal(warning.type, "flood");
  assert.equal(warning.severity, "high");
});

test("does not create a disruption for a non-road-relevant warning", () => {
  assert.equal(normalizeImdWarning({ id: "imd-clear", warning: "Heat wave" }), null);
});
