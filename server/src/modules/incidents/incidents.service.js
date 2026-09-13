import prisma from "../../config/database.js";
import { AppError } from "../../shared/errors/app.error.js";
import { LADDER, IMPACT_BUFFER_M, DEDUPE_RADIUS_M, DEDUPE_WINDOW_HOURS } from "../../shared/constants/index.js";
import { computeConfidence } from "./incidents.confidence.js";
import * as repo from "./incidents.repository.js";

// repo rows carry geom as a GeoJSON string and affected_segment_ids as
// BigInt[] — reshape both for the API boundary, same convention as
// deliveries.service.js#present / shipment.service.js#present.
function present(row) {
  if (!row) return row;
  const { geom, affected_segment_ids, ...rest } = row;
  return {
    ...rest,
    geom: geom ? JSON.parse(geom) : null,
    affected_segment_ids: affected_segment_ids?.map((n) => n.toString()) ?? [],
  };
}

// Bridge failure has no partial passage (Plan.md §6.3) — a confirmed
// bridge_damage disruption always closes the road outright, one rung
// worse than whatever the raw confidence number alone would say.
function escalateOne(status) {
  const order = ["open", "soft_avoid", "heavy_avoid", "impassable"];
  const next = order[order.indexOf(status) + 1];
  return next ?? status;
}

function ladderStatusFor(disruption) {
  const step = LADDER.find((l) => disruption.confidence >= l.min);
  let status = step.status;
  if (disruption.type === "bridge_damage") status = escalateOne(status);
  return status;
}

// docs/SERVER_PLAN.md §8.4.3 — the ONLY function in the codebase allowed
// to write segment_state.status. Called only from the evidence-backed
// disruption path below; never from predictions (§8.9 writes only
// predicted_risk_24h). Do not add another caller without re-reading that
// section — this is a reviewed structural rule, not a convention.
async function applyLadder(tx, disruption) {
  const status = ladderStatusFor(disruption);
  for (const segId of disruption.affected_segment_ids) {
    await repo.upsertSegmentState(tx, segId, { status, confidence: disruption.confidence });
  }
}

// Persists affected_segment_ids so "which trips are affected" is a cheap
// array-overlap read instead of a spatial join on every check
// (schema.prisma's comment on that column).
async function recomputeImpact(tx, disruption_id) {
  const rows = await repo.segmentsWithinBuffer(tx, disruption_id, IMPACT_BUFFER_M);
  const ids = rows.map((r) => BigInt(r.segment_id));
  await repo.setAffectedSegments(tx, disruption_id, ids);
  return ids;
}

async function recomputeConfidence(tx, disruption_id, type) {
  const evidenceRows = await repo.findEvidenceForDisruption(tx, disruption_id);
  const evidence = evidenceRows.map((e) => ({
    source_type: e.source_type,
    supports: e.supports,
    captured_at: e.captured_at,
    reporter_id: e.reporter_id,
    reporter: e.reporter_id
      ? { role: e.reporter_role, alpha: e.reporter_alpha, beta: e.reporter_beta }
      : null,
  }));

  const { confidence, breakdown } = computeConfidence(evidence, { type, now: new Date() });
  await repo.updateConfidence(tx, disruption_id, { confidence, breakdown });
  return { confidence, breakdown };
}

// docs/SERVER_PLAN.md §8.4.1's decision tree — called by
// field-report.service.js#submitReport right after a report is snapped.
// `report` is the field_reports row (already present()-shaped: lon/lat,
// type, severity, captured_at, reporter_id).
export async function ingestReport(report) {
  return prisma.$transaction(async (tx) => {
    const nearby = await repo.findNearbyActive(tx, {
      lon: report.lon,
      lat: report.lat,
      type: report.type,
      radiusM: DEDUPE_RADIUS_M,
      sinceHours: DEDUPE_WINDOW_HOURS,
    });

    const disruption = nearby
      ? { disruption_id: nearby.disruption_id }
      : await repo.create(tx, {
          type: report.type,
          severity: report.severity,
          lon: report.lon,
          lat: report.lat,
          zone_id: null,
          started_at: report.captured_at,
        });

    await repo.appendEvidence(tx, disruption.disruption_id, {
      source_type: "field_report",
      reporter_id: report.reporter_id,
      supports: true,
      weight: null, // computed fresh on every read by computeConfidence(), not persisted per-row
      captured_at: report.captured_at,
    });

    const { confidence } = await recomputeConfidence(tx, disruption.disruption_id, report.type);
    await repo.recordFieldReportSource(tx, disruption.disruption_id, report);
    const affected_segment_ids = await recomputeImpact(tx, disruption.disruption_id);
    await applyLadder(tx, { type: report.type, confidence, affected_segment_ids });

    return disruption.disruption_id;
  });
}

// Re-score a disruption that already exists and already has its evidence
// row written, then push the result all the way down to segment_state.
//
// This is the same confidence -> impact -> ladder sequence ingestReport()
// runs, exposed for the external-ingest paths (SACHET via
// alerts.service.js#ingestGovernmentAlert, IMD via
// data_ingestion/imd.service.js). Those two wrote Disruption +
// DisruptionEvidence rows but never re-scored anything, so an official NDMA
// flood warning updated `confidence` to whatever the ingest guessed (or not
// at all) and NEVER touched segment_state — meaning routing kept sending
// trucks straight through a district the government had just warned about.
// Extracted rather than duplicated so applyLadder() keeps its single-owner
// rule (docs/SERVER_PLAN.md §8.4.3): every writer of segment_state.status
// still goes through this file.
export async function rescoreDisruption(disruption_id) {
  const disruption = await repo.findById(disruption_id);
  if (!disruption) throw AppError.notFound("Disruption not found");

  return prisma.$transaction(async (tx) => {
    const { confidence, breakdown } = await recomputeConfidence(tx, disruption_id, disruption.type);
    const affected_segment_ids = await recomputeImpact(tx, disruption_id);
    await applyLadder(tx, { type: disruption.type, confidence, affected_segment_ids });
    return {
      disruption_id,
      confidence,
      breakdown,
      status: ladderStatusFor({ type: disruption.type, confidence }),
      affected_segment_count: affected_segment_ids.length,
    };
  });
}

export async function listDisruptions({ page, limit, zone_id, type, status, min_confidence }) {
  const where = { zone_id, type, status, min_confidence };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    repo.list({ where, skip, take: limit }),
    repo.count(where),
  ]);

  return { rows: rows.map(present), page, limit, total };
}

// The demo screen: one disruption + its full evidence ledger + confidence
// breakdown — docs/SERVER_PLAN.md §8.4 calls this out explicitly.
export async function getDisruptionWithEvidence(disruption_id) {
  const disruption = await repo.findById(disruption_id);
  if (!disruption) throw AppError.notFound("Disruption not found");

  const evidence = await repo.findEvidenceForDisruption(prisma, disruption_id);
  return {
    ...present(disruption),
    evidence: evidence.map((e) => ({
      evidence_id: e.evidence_id,
      source_type: e.source_type,
      reporter_id: e.reporter_id,
      supports: e.supports,
      weight: e.weight,
      captured_at: e.captured_at,
      ingested_at: e.ingested_at,
    })),
  };
}

// POST /disruptions/:id/evidence — an officer or another source manually
// adds supporting/contradicting evidence (e.g. a PWD engineer's on-site
// call, or a satellite pass) outside the automatic field-report path.
export async function addEvidence(disruption_id, dto, requester) {
  const disruption = await repo.findById(disruption_id);
  if (!disruption) throw AppError.notFound("Disruption not found");
  if (disruption.status === "resolved") {
    throw AppError.conflict("Cannot add evidence to a resolved disruption");
  }

  const reporter_id = dto.source_type === "field_report" ? requester.id : null;

  const { confidence, breakdown } = await prisma.$transaction(async (tx) => {
    await repo.appendEvidence(tx, disruption_id, {
      source_type: dto.source_type,
      reporter_id,
      supports: dto.supports,
      weight: null,
      captured_at: dto.captured_at ?? new Date(),
    });

    const result = await recomputeConfidence(tx, disruption_id, disruption.type);
    const affected_segment_ids = await recomputeImpact(tx, disruption_id);
    await applyLadder(tx, { type: disruption.type, confidence: result.confidence, affected_segment_ids });
    return result;
  });

  return { disruption_id, confidence, breakdown };
}

// PATCH /disruptions/:id/status — officer override: monitoring / resolved.
// The only status transitions an officer drives directly; "active" is set
// only by ingestReport() creating a new disruption.
export async function updateStatus(disruption_id, status) {
  const existing = await repo.findById(disruption_id);
  if (!existing) throw AppError.notFound("Disruption not found");
  if (existing.status === "resolved") {
    throw AppError.conflict("Disruption is already resolved");
  }

  const updated = await repo.updateStatus(disruption_id, status);
  return present(updated);
}

// GET /disruptions/:id/impact — affected segments + trips, for the "who
// does this actually hit" view.
export async function getImpact(disruption_id) {
  const disruption = await repo.findById(disruption_id);
  if (!disruption) throw AppError.notFound("Disruption not found");

  const segmentIds = (disruption.affected_segment_ids ?? []).map((n) => BigInt(n));
  const trips = await repo.findAffectedTrips(segmentIds);

  return {
    disruption_id,
    affected_segment_ids: segmentIds.map((n) => n.toString()),
    affected_trips: trips,
  };
}
