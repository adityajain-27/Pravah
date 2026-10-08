import prisma from "../../config/database.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import { LADDER, IMPACT_BUFFER_M, DEDUPE_RADIUS_M, DEDUPE_WINDOW_HOURS } from "../../shared/constants/index.js";
import { computeConfidence } from "./incidents.confidence.js";
import * as repo from "./incidents.repository.js";
import { extractCorridorSpec, geocodeLandmark, segmentsAlongHighwayCorridor } from "./incidents.corridor.js";
import * as osrmClient from "../../integrations/osrm/osrm.client.js";
import { getLatestLocation } from "../../integrations/redis/redis.gps.js";
import { emitToUser, emitRerouteBatchComplete } from "../../integrations/websocket/ws.emitter.js";

// repo rows carry geom as a GeoJSON string and affected_segment_ids as
// BigInt[] — reshape both for the API boundary, same convention as
// deliveries.service.js#present / shipment.service.js#present.
function present(row) {
  if (!row) return row;
  const { geom, geom_centroid, affected_segment_ids, ...rest } = row;
  const uiType = row.confidence_breakdown?.ui_type;
  return {
    ...rest,
    type: uiType || row.type,
    db_type: row.type,
    geom: geom ? JSON.parse(geom) : null,
    // Point for a marker to sit on, regardless of whether geom itself is a
    // Point (report-originated) or a Polygon buffer (map-click/manual) —
    // client/web/lib/types/api.ts#pointCoords only understands Point.
    geom_centroid: geom_centroid ? JSON.parse(geom_centroid) : null,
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

// "landslide" -> "Landslide", "bridge_damage" -> "Bridge Damage" — used only
// for the human-readable reroute reason string below, nowhere else in this
// file needs a display label.
function titleize(s) {
  return String(s)
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function ladderStatusFor(disruption) {
  const step = LADDER.find((l) => disruption.confidence >= l.min);
  let status = step.status;
  if (disruption.type === "bridge_damage") status = escalateOne(status);
  return status;
}

// disruptions.geom_centroid arrives as a GeoJSON Point string regardless of
// whether the underlying geom is itself a Point (report-originated) or a
// Polygon buffer (map-click/manual) — same shape applyLadder needs to hand
// a reroute search a single (lon, lat) to search around.
function centroidLonLat(geomCentroidJson) {
  if (!geomCentroidJson) return null;
  const g = typeof geomCentroidJson === "string" ? JSON.parse(geomCentroidJson) : geomCentroidJson;
  const [lon, lat] = g?.coordinates ?? [];
  return lon != null && lat != null ? { lon, lat } : null;
}

// docs/SERVER_PLAN.md §8.4.3 — the ONLY function in the codebase allowed
// to write segment_state.status. Called only from the evidence-backed
// disruption path below; never from predictions (§8.9 writes only
// predicted_risk_24h). Do not add another caller without re-reading that
// section — this is a reviewed structural rule, not a convention.
//
// Returns which segments just crossed INTO "impassable" (empty if none),
// so callers can trigger a reroute AFTER their transaction commits —
// rerouteTrucksNearDisruption() calls OSRM over the network, and doing
// that inside this tx would hold Postgres locks for the round-trip, the
// same reason createDisruptionAndRerouteTrucks reroutes only after its own
// transaction returns.
async function applyLadder(tx, disruption) {
  const status = ladderStatusFor(disruption);
  const priorStatuses = await repo.findSegmentStatuses(tx, disruption.affected_segment_ids);

  for (const segId of disruption.affected_segment_ids) {
    await repo.upsertSegmentState(tx, segId, { status, confidence: disruption.confidence });
  }

  if (status !== "impassable") return { status, newlyImpassableSegmentIds: [] };

  const newlyImpassableSegmentIds = disruption.affected_segment_ids.filter(
    (segId) => priorStatuses.get(segId.toString()) !== "impassable",
  );
  return { status, newlyImpassableSegmentIds };
}

// Auto-reroute, called after a transaction that ran applyLadder() commits:
// whichever source (field report, SACHET/IMD, manual evidence) pushed a
// segment's status to "impassable" for the first time should move trucks
// off it, the same way the map-click "log disruption" flow already does —
// a government flood warning that raises confidence past 0.80 but leaves
// routing untouched is exactly the gap PLAN_RECONCILIATION.md flagged for
// rescoreDisruption(). Only called when applyLadder reports a genuine
// open->impassable transition, so re-adding evidence to a disruption
// that's already rerouted trucks doesn't hit OSRM again for no reason.
//
// Deliberately NOT awaited by its callers (ingestReport/rescoreDisruption/
// addEvidence) — this loop calls OSRM once per affected truck sequentially,
// and a field officer submitting a report shouldn't sit there waiting on
// however many trucks happen to be nearby. The report/evidence/rescore is
// already fully committed by the time this runs; rerouting is a
// consequence that finishes on its own and announces itself over
// "disruption:rerouted" (emitRerouteBatchComplete), same as the manual
// map-click flow in createDisruptionAndRerouteTrucks.
function maybeAutoReroute(disruption_id, newlyImpassableSegmentIds) {
  if (!newlyImpassableSegmentIds.length) return;

  repo
    .findById(disruption_id)
    .then((disruption) => {
      const point = centroidLonLat(disruption?.geom_centroid);
      if (!point) return;
      return rerouteTrucksNearDisruption(disruption_id, {
        ...point,
        segmentIds: newlyImpassableSegmentIds,
        disruptionType: disruption.type,
      }).then((result) => {
        logger.info({ disruption_id, ...result }, "Auto-reroute triggered: disruption crossed into impassable");
        emitRerouteBatchComplete(disruption_id, result, disruption.zone_id);
      });
    })
    .catch((err) => {
      logger.error({ err, disruption_id }, "Auto-reroute after ladder escalation failed");
    });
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
  const { disruption_id, newlyImpassableSegmentIds } = await prisma.$transaction(async (tx) => {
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
    const { newlyImpassableSegmentIds } = await applyLadder(tx, { type: report.type, confidence, affected_segment_ids });

    return { disruption_id: disruption.disruption_id, newlyImpassableSegmentIds };
  });

  maybeAutoReroute(disruption_id, newlyImpassableSegmentIds);
  return disruption_id;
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

  const { result, newlyImpassableSegmentIds } = await prisma.$transaction(async (tx) => {
    const { confidence, breakdown } = await recomputeConfidence(tx, disruption_id, disruption.type);
    const affected_segment_ids = await recomputeImpact(tx, disruption_id);
    const ladder = await applyLadder(tx, { type: disruption.type, confidence, affected_segment_ids });
    return {
      result: {
        disruption_id,
        confidence,
        breakdown,
        status: ladder.status,
        affected_segment_count: affected_segment_ids.length,
      },
      newlyImpassableSegmentIds: ladder.newlyImpassableSegmentIds,
    };
  });

  maybeAutoReroute(disruption_id, newlyImpassableSegmentIds);
  return result;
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

  const { confidence, breakdown, newlyImpassableSegmentIds } = await prisma.$transaction(async (tx) => {
    await repo.appendEvidence(tx, disruption_id, {
      source_type: dto.source_type,
      reporter_id,
      supports: dto.supports,
      weight: null,
      captured_at: dto.captured_at ?? new Date(),
    });

    const result = await recomputeConfidence(tx, disruption_id, disruption.type);
    const affected_segment_ids = await recomputeImpact(tx, disruption_id);
    const ladder = await applyLadder(tx, { type: disruption.type, confidence: result.confidence, affected_segment_ids });
    return { ...result, newlyImpassableSegmentIds: ladder.newlyImpassableSegmentIds };
  });

  maybeAutoReroute(disruption_id, newlyImpassableSegmentIds);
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

// GET /deliveries/:id/reroutes (deliveries.controller.js calls straight into
// this service — cross-module call, same pattern field-report.service.js
// uses to call ingestReport). The old-vs-new path overlay on both maps
// reads this instead of only ever comparing against the trip's original
// planned_route_geom, which is stale after a second reroute.
export async function getTripReroutes(trip_id) {
  const rows = await repo.findReroutesForTrip(trip_id);
  return rows.map((r) => ({
    reroute_id: r.reroute_id,
    trip_id: r.trip_id,
    disruption_id: r.disruption_id,
    previous_route_geom: r.previous_route_geom ? JSON.parse(r.previous_route_geom) : null,
    new_route_geom: r.new_route_geom ? JSON.parse(r.new_route_geom) : null,
    previous_distance_km: r.previous_distance_km,
    new_distance_km: r.new_distance_km,
    previous_duration_s: r.previous_duration_s,
    new_duration_s: r.new_duration_s,
    reason: r.reason,
    created_at: r.created_at,
  }));
}

/**
 * Finds every active/in-transit truck near a disruption and reroutes each
 * one, 1 by 1, via OSRM — extracted from createDisruptionAndRerouteTrucks
 * (the map-click flow) so applyLadder()/maybeAutoReroute() above can reuse
 * the exact same logic for a disruption that reached "impassable" through
 * a field report or a SACHET/IMD alert instead of a manual click. Always
 * called AFTER the caller's transaction has committed — this makes network
 * calls to OSRM per truck and must not hold a DB transaction open for them.
 *
 * segmentIds, when passed (the auto-reroute path), narrows the truck
 * search to only the segments that just became impassable — bufferM falls
 * back to IMPACT_BUFFER_M, the same "what counts as affected" the
 * confidence engine's own recomputeImpact() uses, so a report-triggered
 * reroute and the impact panel agree on which trucks are "near" this
 * disruption.
 */
export async function rerouteTrucksNearDisruption(
  disruption_id,
  { lon, lat, bufferM = IMPACT_BUFFER_M, segmentIds = [], disruptionType = null },
) {
  const affectedTrips = await repo.findTrucksOnSegments(prisma, segmentIds, { lon, lat, bufferM });
  logger.info({ disruption_id, affectedTrucksCount: affectedTrips.length }, "Found trucks near disruption for reroute");

  const reroutedTrucks = [];

  for (const trip of affectedTrips) {
    let currentLoc = null;

    // A) Try Redis live GPS location
    if (trip.vehicle_id) {
      try {
        const redisLoc = await getLatestLocation(trip.vehicle_id);
        if (redisLoc?.lat != null && (redisLoc.lng != null || redisLoc.lon != null)) {
          currentLoc = { lat: Number(redisLoc.lat), lng: Number(redisLoc.lng ?? redisLoc.lon) };
        }
      } catch {
        // Fall through to DB
      }
    }

    // B) Try latest gps_ping in DB
    if (!currentLoc && trip.vehicle_id) {
      try {
        const ping = await prisma.$queryRaw`
          SELECT ST_X(geom) AS lng, ST_Y(geom) AS lat
            FROM gps_pings
           WHERE vehicle_id = ${trip.vehicle_id} OR trip_id = ${trip.trip_id}
           ORDER BY ts DESC
           LIMIT 1;
        `;
        if (ping[0]?.lat != null && ping[0]?.lng != null) {
          currentLoc = { lat: Number(ping[0].lat), lng: Number(ping[0].lng) };
        }
      } catch {
        // Fall through to shipment origin
      }
    }

    // C) Fallback to shipment origin or start of planned route
    if (!currentLoc) {
      if (trip.origin_lat != null && trip.origin_lng != null) {
        currentLoc = { lat: Number(trip.origin_lat), lng: Number(trip.origin_lng) };
      } else if (trip.planned_route_geom) {
        try {
          const plannedGeom =
            typeof trip.planned_route_geom === "string"
              ? JSON.parse(trip.planned_route_geom)
              : trip.planned_route_geom;
          if (plannedGeom?.coordinates?.[0]) {
            currentLoc = { lng: Number(plannedGeom.coordinates[0][0]), lat: Number(plannedGeom.coordinates[0][1]) };
          }
        } catch {
          // Ignore parse error
        }
      }
    }

    // Destination
    let destLoc = null;
    if (trip.dest_lat != null && trip.dest_lng != null) {
      destLoc = { lat: Number(trip.dest_lat), lng: Number(trip.dest_lng) };
    } else if (trip.planned_route_geom) {
      try {
        const plannedGeom =
          typeof trip.planned_route_geom === "string"
            ? JSON.parse(trip.planned_route_geom)
            : trip.planned_route_geom;
        const coords = plannedGeom?.coordinates;
        if (coords && coords.length > 0) {
          const lastPt = coords[coords.length - 1];
          destLoc = { lng: Number(lastPt[0]), lat: Number(lastPt[1]) };
        }
      } catch {
        // Ignore parse error
      }
    }

    if (!currentLoc || !destLoc) {
      logger.warn({ trip_id: trip.trip_id }, "Skipping truck re-route: missing origin/destination");
      reroutedTrucks.push({
        trip_id: trip.trip_id,
        vehicle_id: trip.vehicle_id,
        status: "skipped",
        reason: "Missing current location or destination coordinates",
      });
      continue;
    }

    // Re-route 1 by 1 via OSRM
    try {
      logger.info(
        { trip_id: trip.trip_id, vehicle_id: trip.vehicle_id, from: currentLoc, to: destLoc },
        "Requesting OSRM reroute for truck (1-by-1)"
      );

      const osrmRouteResult = await osrmClient.route({ origin: currentLoc, destination: destLoc });
      const bestRoute = osrmRouteResult?.routes?.[0];

      if (bestRoute) {
        const nodeIds = (bestRoute.legs ?? []).flatMap((leg) => leg.annotation?.nodes ?? []);
        const newSegmentIds = await repo.matchOsmNodesToSegments(prisma, nodeIds);
        const newDistanceKm = bestRoute.distance != null ? +(bestRoute.distance / 1000).toFixed(2) : null;
        const newDurationS = bestRoute.duration != null ? Math.round(bestRoute.duration) : null;

        const rerouteRecord = await repo.updateTripReroute(prisma, trip.trip_id, {
          geometry: bestRoute.geometry,
          segmentIds: newSegmentIds,
          duration_s: newDurationS,
        });

        // The truck's actual path immediately before THIS reroute — current
        // wins over planned since a trip already on its second reroute has
        // current_route_geom as the road it's really driving, not the stale
        // original plan. previousDurationS only exists once a prior
        // trip_reroutes row does (nothing upstream of a trip's first
        // reroute ever stored a real duration for the original plan).
        const previousGeometry = trip.current_route_geom
          ? JSON.parse(trip.current_route_geom)
          : trip.planned_route_geom
            ? JSON.parse(trip.planned_route_geom)
            : null;
        const previousDistanceKm = trip.current_route_geom ? trip.current_distance_km : trip.distance_km;
        const priorReroute = await repo.findLatestRerouteForTrip(prisma, trip.trip_id);
        const reason = disruptionType
          ? `${titleize(disruptionType)} disruption blocking the previous route`
          : "Disruption detected on the previous route";

        await repo.createRerouteHistory(prisma, {
          trip_id: trip.trip_id,
          disruption_id,
          previousGeometry,
          previousDistanceKm,
          previousDurationS: priorReroute?.new_duration_s ?? null,
          newGeometry: bestRoute.geometry,
          newDistanceKm,
          newDurationS,
          reason,
        });

        // Notify driver / dashboard
        if (trip.driver_id) {
          try {
            emitToUser(trip.driver_id, "TRIP_REROUTED", {
              trip_id: trip.trip_id,
              eta: rerouteRecord.eta,
              disruption_id,
              reason: "Disruption detected on previous route. New path assigned.",
            });
          } catch {
            // WS emit is optional
          }
        }

        reroutedTrucks.push({
          trip_id: trip.trip_id,
          vehicle_id: trip.vehicle_id,
          reg_no: trip.reg_no,
          driver_id: trip.driver_id,
          current_location: currentLoc,
          destination: destLoc,
          previous_segments_count: trip.planned_segment_ids?.length || 0,
          new_segments_count: newSegmentIds.length,
          distance_km: newDistanceKm,
          duration_minutes: newDurationS != null ? +(newDurationS / 60).toFixed(1) : null,
          eta: rerouteRecord.eta,
          reason,
          status: "rerouted",
        });
      } else {
        reroutedTrucks.push({
          trip_id: trip.trip_id,
          vehicle_id: trip.vehicle_id,
          status: "failed",
          reason: "No route returned by OSRM",
        });
      }
    } catch (err) {
      logger.error({ trip_id: trip.trip_id, err: err.message }, "OSRM truck reroute failed");
      reroutedTrucks.push({
        trip_id: trip.trip_id,
        vehicle_id: trip.vehicle_id,
        status: "failed",
        reason: err.message,
      });
    }
  }

  return {
    rerouted_trucks_count: reroutedTrucks.filter((t) => t.status === "rerouted").length,
    total_trucks_evaluated: affectedTrips.length,
    rerouted_trucks: reroutedTrucks,
  };
}

/**
 * Maps UI disruption type ('landslide' | 'flood' | 'construction' | 'traffic')
 * to the PostgreSQL DisruptionOrReportType enum and speed/rate rules.
 */
function resolveDisruptionTypeConfig(rawType) {
  const normalized = String(rawType || "landslide").trim().toLowerCase();
  if (normalized === "traffic" || normalized === "congestion" || normalized === "traffic_disruption") {
    return {
      uiType: "traffic",
      dbType: "traffic_disruption",
      severity: "high",
      segmentStatus: "heavy_avoid",
      isTraffic: true,
      speedDescription: "70% of current speed (30% reduction), rate reduced by 20% (80% of current rate)",
    };
  }
  if (normalized === "construction" || normalized === "road_blockage" || normalized === "road_damage") {
    return {
      uiType: normalized === "construction" ? "construction" : normalized,
      dbType: normalized === "construction" ? "road_blockage" : normalized,
      severity: "critical",
      segmentStatus: "impassable",
      isTraffic: false,
      speedDescription: "1.0 km/h speed & 0.01 rate (Type-A corridor blockage)",
    };
  }
  if (normalized === "flood") {
    return {
      uiType: "flood",
      dbType: "flood",
      severity: "critical",
      segmentStatus: "impassable",
      isTraffic: false,
      speedDescription: "1.0 km/h speed & 0.01 rate (Type-A corridor blockage)",
    };
  }
  return {
    uiType: "landslide",
    dbType: "landslide",
    severity: "critical",
    segmentStatus: "impassable",
    isTraffic: false,
    speedDescription: "1.0 km/h speed & 0.01 rate (Type-A corridor blockage)",
  };
}

/**
 * Handles Type-A (segment-specific) disruption creation from the web dashboard:
 * 1. Uses FRP regex + PostGIS gazetteer logic in Express to extract highway + landmarks
 *    (e.g. "Landslide on NH-13 between Bomdila and Dirang") and resolve segment coordinates.
 * 2. Updates current_speed & current_rate on those specific corridor segments in DB:
 *    - landslide / flood / construction -> current_speed = 1.0 km/h, current_rate = 0.01 (status = 'impassable')
 *    - traffic                          -> current_speed = 0.70 * current_speed, current_rate = 0.80 * current_rate (status = 'heavy_avoid')
 * 3. Sends incremental 4-column (from_node, to_node, speed, rate) customization webhook to OSRM router
 *    containing the newly disrupted segments' consecutive vertex pairs from segment_osm_nodes.
 * 4. Prints step-by-step terminal logs confirming when OSRM customization has completed.
 */
export async function createDisruptionAndRerouteTrucks(dto, requester) {
  const pipelineLogs = [];
  const logStep = (msg) => {
    pipelineLogs.push(msg);
    console.log(msg);
    logger.info(msg);
  };

  const inputText = (dto.text || dto.description || dto.title || "").trim();
  const typeCfg = resolveDisruptionTypeConfig(dto.type);
  const severity = dto.severity || typeCfg.severity;

  logStep("================================================================================");
  logStep(`[DISRUPTION PIPELINE] 1. EXTRACTING LOCATION (FRP REGEX + GAZETTEER)`);
  logStep(`  -> Selected Type: ${typeCfg.uiType.toUpperCase()} (DB enum: ${typeCfg.dbType}) | Rule: ${typeCfg.speedDescription}`);
  logStep(`  -> Input Text: "${inputText}"`);

  const corridorSpec = extractCorridorSpec(inputText, {
    highway_ref: dto.highway_ref,
    landmark_a: dto.landmark_a,
    landmark_b: dto.landmark_b,
  });

  if (!corridorSpec || (!corridorSpec.landmark_a && !corridorSpec.highway_ref)) {
    throw AppError.badRequest(
      `Could not extract corridor/landmarks from "${inputText}". Try formats like: "Landslide on NH-13 between Bomdila and Dirang", "Flood from Guwahati to Nagaon on NH-27", or "Traffic on NH-6 near Nongpoh"`,
    );
  }

  logStep(
    `  -> Regex Extracted: highway_ref=${corridorSpec.highway_ref || "N/A"}, landmark_a=${corridorSpec.landmark_a || "N/A"}, landmark_b=${corridorSpec.landmark_b || "N/A"}`,
  );

  // Geocode landmarks via Gazetteer
  const ptA = corridorSpec.landmark_a ? await geocodeLandmark(prisma, corridorSpec.landmark_a) : null;
  const ptB = corridorSpec.landmark_b ? await geocodeLandmark(prisma, corridorSpec.landmark_b) : null;

  if (corridorSpec.landmark_a && !ptA) {
    throw AppError.badRequest(`Gazetteer could not resolve landmark A: "${corridorSpec.landmark_a}"`);
  }
  if (corridorSpec.landmark_b && !ptB) {
    throw AppError.badRequest(`Gazetteer could not resolve landmark B: "${corridorSpec.landmark_b}"`);
  }

  if (ptA) {
    logStep(
      `  -> Gazetteer Landmark A: "${corridorSpec.landmark_a}" => (${ptA.lat.toFixed(5)}, ${ptA.lon.toFixed(5)}) [via ${ptA.provider}]`,
    );
  }
  if (ptB) {
    logStep(
      `  -> Gazetteer Landmark B: "${corridorSpec.landmark_b}" => (${ptB.lat.toFixed(5)}, ${ptB.lon.toFixed(5)}) [via ${ptB.provider}]`,
    );
  }

  // Resolve Type-A corridor segments between Landmark A and Landmark B
  const { segments: resolvedSegments, resolution_mode: resolutionMode } = await segmentsAlongHighwayCorridor(prisma, {
    highwayRef: corridorSpec.highway_ref,
    ptA,
    ptB,
  });

  if (!resolvedSegments.length) {
    throw AppError.badRequest(
      `No road segments found for corridor ${corridorSpec.highway_ref || ""} between ${corridorSpec.landmark_a || "N/A"} and ${corridorSpec.landmark_b || "N/A"}`,
    );
  }

  const impactedSegmentIds = resolvedSegments.map((s) => s.segment_id);
  const firstSeg = resolvedSegments[0];
  const lastSeg = resolvedSegments[resolvedSegments.length - 1];

  logStep(`[DISRUPTION PIPELINE] 2. TYPE-A CORRIDOR SEGMENTS RESOLVED (${resolutionMode})`);
  logStep(`  -> Matched Segments Count: ${impactedSegmentIds.length}`);
  logStep(
    `  -> Segment Span Coordinates: (${Number(firstSeg.start_lat).toFixed(5)}, ${Number(firstSeg.start_lon).toFixed(5)}) <-> (${Number(lastSeg.end_lat).toFixed(5)}, ${Number(lastSeg.end_lon).toFixed(5)})`,
  );
  logStep(
    `  -> Segment IDs: [${impactedSegmentIds.slice(0, 20).join(", ")}${impactedSegmentIds.length > 20 ? `, ... (${impactedSegmentIds.length} total)` : ""}]`,
  );

  // Collect impacted node IDs
  const nodeSet = new Set();
  for (const s of resolvedSegments) {
    if (s.source_node) nodeSet.add(s.source_node);
    if (s.target_node) nodeSet.add(s.target_node);
  }
  const impactedNodes = Array.from(nodeSet);

  // Create Type-A disruption in DB and update segment speeds & rates
  const { disruption, updatedSegments } = await prisma.$transaction(
    async (tx) => {
      const updated = await repo.applyDisruptionToSegments(tx, impactedSegmentIds, {
        isTraffic: typeCfg.isTraffic,
      });
      await repo.bulkUpsertSegmentState(tx, impactedSegmentIds, {
        status: typeCfg.segmentStatus,
        confidence: 0.95,
      });

      const disRow = await repo.createTypeADisruption(tx, {
        type: typeCfg.dbType,
        severity,
        title: inputText,
        description: inputText,
        segmentIds: impactedSegmentIds,
        confidence: 0.95,
        started_at: dto.started_at ?? new Date(),
        breakdown: {
          source: "dashboard_type_a_corridor",
          corridor_type: "TYPE_A",
          ui_type: typeCfg.uiType,
          resolution_mode: resolutionMode,
          highway_ref: corridorSpec.highway_ref,
          landmark_a: corridorSpec.landmark_a ? { name: corridorSpec.landmark_a, ...ptA } : null,
          landmark_b: corridorSpec.landmark_b ? { name: corridorSpec.landmark_b, ...ptB } : null,
          target_speed_kmh: typeCfg.isTraffic ? null : 1.0,
          target_rate: typeCfg.isTraffic ? null : 0.01,
          speed_multiplier: typeCfg.isTraffic ? 0.7 : null,
          rate_multiplier: typeCfg.isTraffic ? 0.8 : null,
          reported_by: requester?.id ?? null,
        },
      });

      return { disruption: disRow, updatedSegments: updated };
    },
    { timeout: 30000, maxWait: 10000 },
  );

  logStep(`[DISRUPTION PIPELINE] 3. DB SPEED & RATE UPDATE COMMITTED`);
  logStep(
    `  -> Disruption #${disruption.disruption_id} created (${typeCfg.uiType}, ${updatedSegments.length} segments updated: ${typeCfg.speedDescription}, status = ${typeCfg.segmentStatus})`,
  );

  // 4. Query only the newly disrupted segments' directed OSRM edges (osrm-customize mutates .osrm.ebg in-place)
  const deltaEdges = await repo.findDirectedEdgesForSegmentIds(prisma, impactedSegmentIds);
  logStep(`[DISRUPTION PIPELINE] 4. SENDING 4-COLUMN DELTA CUSTOMIZATION REQUEST TO OSRM ROUTER`);
  logStep(`  -> Directed OSRM edges (from_node, to_node, speed, rate) for this disruption: ${deltaEdges.length}`);

  const webhookPayload = {
    disruption_id: disruption.disruption_id,
    segments: deltaEdges.map((s) => ({
      segment_id: s.segment_id,
      from_node: s.from_node,
      to_node: s.to_node,
      base_speed: s.base_speed,
      current_speed: s.current_speed,
      speed_coefficient: s.speed_coefficient,
      speed: s.speed,
      base_rate: s.base_rate,
      current_rate: s.current_rate,
      rate: s.rate,
    })),
  };

  const webhookRes = await osrmClient.sendDisruptionWebhook(webhookPayload);
  const customized = Boolean(webhookRes.ok && webhookRes.data?.customized);

  if (customized) {
    logStep(`[DISRUPTION PIPELINE] ✅ 5. OSRM CUSTOMIZATION COMPLETED SUCCESSFULLY!`);
    logStep(
      `  -> Router Response: customized=${webhookRes.data.customized}, segments_count=${webhookRes.data.segments_count}, timestamp=${webhookRes.data.timestamp}`,
    );
    logStep(`  -> READY TO ROUTE: OSRM graph has been hot-swapped with updated (speed, rate) weights!`);
  } else {
    logStep(`[DISRUPTION PIPELINE] ⚠️ 5. OSRM CUSTOMIZATION WARNING / FAILED`);
    logStep(`  -> Router Response: ${JSON.stringify(webhookRes.data || webhookRes.error)}`);
  }
  logStep("================================================================================");

  // Trigger background truck rerouting around the corridor midpoint
  const centerPoint = ptA || ptB || { lon: Number(firstSeg.start_lon), lat: Number(firstSeg.start_lat) };
  rerouteTrucksNearDisruption(disruption.disruption_id, {
    lon: centerPoint.lon,
    lat: centerPoint.lat,
    bufferM: 1000,
    segmentIds: impactedSegmentIds,
    disruptionType: typeCfg.uiType,
  })
    .then((result) => {
      emitRerouteBatchComplete(disruption.disruption_id, result, disruption.zone_id);
    })
    .catch((err) => {
      logger.error({ err, disruption_id: disruption.disruption_id }, "Background truck reroute failed");
    });

  return {
    disruption: present(disruption),
    corridor: {
      highway_ref: corridorSpec.highway_ref,
      landmark_a: corridorSpec.landmark_a ? { name: corridorSpec.landmark_a, ...ptA } : null,
      landmark_b: corridorSpec.landmark_b ? { name: corridorSpec.landmark_b, ...ptB } : null,
      resolution_mode: resolutionMode,
      span_start: { lat: Number(firstSeg.start_lat), lon: Number(firstSeg.start_lon) },
      span_end: { lat: Number(lastSeg.end_lat), lon: Number(lastSeg.end_lon) },
    },
    impacted_segments_count: impactedSegmentIds.length,
    impacted_nodes_count: impactedNodes.length,
    impacted_segment_ids: impactedSegmentIds,
    impacted_node_ids: impactedNodes,
    speed_reduction: {
      target_speed_kmh: typeCfg.isTraffic ? null : 1.0,
      target_rate: typeCfg.isTraffic ? null : 0.01,
      speed_multiplier: typeCfg.isTraffic ? 0.7 : null,
      rate_multiplier: typeCfg.isTraffic ? 0.8 : null,
      description: typeCfg.speedDescription,
    },
    osrm_webhook: {
      sent: true,
      customized,
      synced_segments_count: deltaEdges.length,
      response: webhookRes.data || { status: webhookRes.ok ? "ok" : "warning", error: webhookRes.error },
    },
    pipeline_logs: pipelineLogs,
    rerouting: "in_progress",
  };
}

/**
 * Deletes a disruption, resets its segments' current_speed & current_rate back to
 * base_speed & base_rate in DB, and triggers OSRM customization with those restored edges.
 */
export async function deleteDisruption(disruption_id) {
  const pipelineLogs = [];
  const logStep = (msg) => {
    pipelineLogs.push(msg);
    console.log(msg);
    logger.info(msg);
  };

  logStep("================================================================================");
  logStep(`[DISRUPTION PIPELINE] 1. DELETING DISRUPTION #${disruption_id} & RESTORING BASE SPEEDS & RATES`);

  const restored = await prisma.$transaction(
    async (tx) => {
      return repo.deleteDisruptionAndRestoreSegments(tx, disruption_id);
    },
    { timeout: 30000, maxWait: 10000 },
  );

  if (!restored) {
    throw AppError.notFound("Disruption not found");
  }

  logStep(
    `  -> Deleted Disruption #${disruption_id} and restored ${restored.restored_segments_count} segments to (base_speed, base_rate) (status = open)`,
  );

  // Because osrm-customize mutates .osrm.ebg in-place, we only need to send the
  // restored edges at their (base_speed, base_rate) so OSRM overwrites them back to baseline.
  const restoredEdges = await repo.findDirectedEdgesForSegmentIds(prisma, restored.restored_segment_ids);

  logStep(`[DISRUPTION PIPELINE] 2. RE-RUNNING OSRM CUSTOMIZATION AFTER DELETION`);
  logStep(
    `  -> Restored directed OSRM edges (at base_speed & base_rate): ${restoredEdges.length}`,
  );

  const webhookPayload = {
    disruption_id,
    segments: restoredEdges.map((s) => ({
      segment_id: s.segment_id,
      from_node: s.from_node,
      to_node: s.to_node,
      base_speed: s.base_speed,
      current_speed: s.current_speed,
      speed_coefficient: s.speed_coefficient,
      speed: s.speed,
      base_rate: s.base_rate,
      current_rate: s.current_rate,
      rate: s.rate,
    })),
  };

  const webhookRes = await osrmClient.sendDisruptionWebhook(webhookPayload);
  const customized = Boolean(webhookRes.ok && webhookRes.data?.customized);

  if (customized) {
    logStep(`[DISRUPTION PIPELINE] ✅ 3. OSRM CUSTOMIZATION COMPLETED AFTER DELETION!`);
    logStep(
      `  -> Router Response: customized=${webhookRes.data.customized}, segments_count=${webhookRes.data.segments_count}, timestamp=${webhookRes.data.timestamp}`,
    );
    logStep(`  -> READY TO ROUTE: Restored baseline speeds & rates are now live in OSRM!`);
  } else {
    logStep(`[DISRUPTION PIPELINE] ⚠️ 3. OSRM CUSTOMIZATION WARNING / FAILED AFTER DELETION`);
    logStep(`  -> Router Response: ${JSON.stringify(webhookRes.data || webhookRes.error)}`);
  }
  logStep("================================================================================");

  return {
    ...restored,
    osrm_webhook: {
      sent: true,
      customized,
      synced_segments_count: restoredEdges.length,
      response: webhookRes.data || { status: webhookRes.ok ? "ok" : "warning", error: webhookRes.error },
    },
    pipeline_logs: pipelineLogs,
  };
}

/**
 * Bulk deletes ALL disruptions, resets all road segment speeds & rates to base_speed & base_rate in DB,
 * and triggers a single OSRM customization with all restored segments' (base_speed, base_rate) values
 * so OSRM's in-place .osrm.ebg graph restores baseline weights on every previously-slowed edge.
 */
export async function deleteAllDisruptions() {
  const pipelineLogs = [];
  const logStep = (msg) => {
    pipelineLogs.push(msg);
    console.log(msg);
    logger.info(msg);
  };

  logStep("================================================================================");
  logStep(`[DISRUPTION PIPELINE] 1. BULK DELETING ALL DISRUPTIONS & RESTORING ALL BASE SPEEDS & RATES`);

  const restored = await prisma.$transaction(
    async (tx) => {
      return repo.deleteAllDisruptionsAndRestoreSegments(tx);
    },
    { timeout: 30000, maxWait: 10000 },
  );

  logStep(
    `  -> Deleted ${restored.deleted_disruptions_count} disruptions and restored ${restored.restored_segments_count} road segments to (base_speed, base_rate) (status = open)`,
  );

  const restoredEdges = await repo.findDirectedEdgesForSegmentIds(prisma, restored.restored_segment_ids);
  logStep(
    `[DISRUPTION PIPELINE] 2. RE-RUNNING OSRM CUSTOMIZATION (${restoredEdges.length} RESTORED DIRECTED EDGES AT BASE_SPEED & BASE_RATE)`,
  );

  const webhookRes = await osrmClient.sendDisruptionWebhook({
    disruption_id: 0,
    segments: restoredEdges.map((s) => ({
      segment_id: s.segment_id,
      from_node: s.from_node,
      to_node: s.to_node,
      base_speed: s.base_speed,
      current_speed: s.current_speed,
      speed_coefficient: s.speed_coefficient,
      speed: s.speed,
      base_rate: s.base_rate,
      current_rate: s.current_rate,
      rate: s.rate,
    })),
  });
  const customized = Boolean(webhookRes.ok && webhookRes.data?.customized);

  if (customized) {
    logStep(`[DISRUPTION PIPELINE] ✅ 3. OSRM CUSTOMIZATION COMPLETED (CLEAN BASELINE)!`);
    logStep(
      `  -> Router Response: customized=${webhookRes.data.customized}, segments_count=${webhookRes.data.segments_count}, timestamp=${webhookRes.data.timestamp}`,
    );
    logStep(`  -> READY TO ROUTE: All disruptions cleared and baseline speeds & rates are now live in OSRM!`);
  } else {
    logStep(`[DISRUPTION PIPELINE] ⚠️ 3. OSRM CUSTOMIZATION WARNING / FAILED AFTER BULK DELETE`);
    logStep(`  -> Router Response: ${JSON.stringify(webhookRes.data || webhookRes.error)}`);
  }
  logStep("================================================================================");

  return {
    ...restored,
    osrm_webhook: {
      sent: true,
      customized,
      synced_segments_count: restoredEdges.length,
      response: webhookRes.data || { status: webhookRes.ok ? "ok" : "warning", error: webhookRes.error },
    },
    pipeline_logs: pipelineLogs,
  };
}
