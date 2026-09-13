import prisma from "../../config/database.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import { LADDER, IMPACT_BUFFER_M, DEDUPE_RADIUS_M, DEDUPE_WINDOW_HOURS } from "../../shared/constants/index.js";
import { computeConfidence } from "./incidents.confidence.js";
import * as repo from "./incidents.repository.js";
import * as osrmClient from "../../integrations/osrm/osrm.client.js";
import { getLatestLocation } from "../../integrations/redis/redis.gps.js";
import { emitToUser } from "../../integrations/websocket/ws.emitter.js";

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

/**
 * Handles disruption creation from frontend:
 * 1. Takes coordinates (lon, lat)
 * 2. Draws a 1km geodesic buffer around it and assigns as geom in table disruptions
 * 3. Calculates which segment nodes are impacted and reduces current speed to 0.7% of base speed
 * 4. Sends a webhook to OSRM containing all segments where speed coefficient != 1
 * 5. Current location and destination of all trucks using those segments are sent 1 by 1 to OSRM for re-routing
 */
export async function createDisruptionAndRerouteTrucks(dto, requester) {
  // 1. Resolve coordinates
  let lon = dto.lon ?? dto.lng ?? dto.longitude;
  let lat = dto.lat ?? dto.latitude;

  if (dto.coordinates) {
    if (Array.isArray(dto.coordinates) && dto.coordinates.length >= 2) {
      lon = dto.coordinates[0];
      lat = dto.coordinates[1];
    } else if (typeof dto.coordinates === "object") {
      lat = dto.coordinates.lat ?? lat;
      lon = dto.coordinates.lng ?? dto.coordinates.lon ?? lon;
    }
  }

  if (lon == null || lat == null) {
    throw AppError.badRequest("Disruption coordinates (lon, lat) are required");
  }

  lon = Number(lon);
  lat = Number(lat);

  // Buffer: default 1km (1000m)
  const bufferM = Number(dto.buffer_m ?? (dto.buffer_km != null ? dto.buffer_km * 1000 : 1000));

  // Speed factor: 0.7% of base_speed = 0.007
  const speedFactor = Number(
    dto.speed_factor ?? (dto.speed_reduction_percent != null ? dto.speed_reduction_percent / 100 : 0.007)
  );

  logger.info({ lon, lat, bufferM, speedFactor }, "Processing new disruption with buffer and re-routing");

  // 2 & 3. Create disruption in DB with 1km buffer geom and reduce speeds of impacted segments
  const { disruption, impactedSegments, impactedSegmentIds, impactedNodes, snappedInfo } = await prisma.$transaction(
    async (tx) => {
      // Snap to nearest road segment within 1.5km to ensure buffer anchors onto the actual road
      const snapped = await repo.snapToNearestRoad(tx, { lon, lat, maxDistanceM: 1500 });
      const centerLon = snapped ? snapped.snapped_lon : lon;
      const centerLat = snapped ? snapped.snapped_lat : lat;

      // Create disruption with 1km buffer
      const disRow = await repo.createWith1KmBuffer(tx, {
        type: dto.type || "landslide",
        severity: dto.severity || "critical",
        lon: centerLon,
        lat: centerLat,
        bufferM,
        zone_id: dto.zone_id ?? null,
        source_ref: dto.source_ref ?? null,
        confidence: 0.95,
        started_at: dto.started_at ?? new Date(),
        expected_clear_at: dto.expected_clear_at ?? null,
        breakdown: {
          source: "disruption_controller",
          title: dto.title ?? null,
          description: dto.description ?? null,
          buffer_m: bufferM,
          speed_factor: speedFactor,
          reported_by: requester?.id ?? null,
          snapped_to_road: !!snapped,
          snapped_segment_id: snapped?.segment_id ?? null,
          snapped_segment_name: snapped?.name ?? null,
          snap_distance_m: snapped?.snap_distance_m ?? 0,
          original_coordinates: { lon, lat },
          buffer_center_coordinates: { lon: centerLon, lat: centerLat },
        },
      });

      // Find intersecting segments and nodes within the 1km buffer around the road center
      const segments = await repo.findImpactedSegmentsAndNodes(tx, { lon: centerLon, lat: centerLat, bufferM });
      const segmentIds = segments.map((s) => s.segment_id);

      // Collect impacted node IDs
      const nodeSet = new Set();
      for (const s of segments) {
        if (s.source_node) nodeSet.add(s.source_node);
        if (s.target_node) nodeSet.add(s.target_node);
      }
      const nodes = Array.from(nodeSet);

      // Reduce speed to 0.7% of base_speed (minimum 0.10 km/h)
      if (segmentIds.length > 0) {
        await repo.reduceSegmentSpeeds(tx, segmentIds, speedFactor);
        await repo.setAffectedSegments(tx, disRow.disruption_id, segmentIds.map((id) => BigInt(id)));

        // Update segment_state to impassable
        await repo.bulkUpsertSegmentState(tx, segmentIds, { status: "impassable", confidence: 0.95 });
      }

      return {
        disruption: disRow,
        impactedSegments: segments,
        impactedSegmentIds: segmentIds,
        impactedNodes: nodes,
        snappedInfo: snapped
          ? {
              snapped: true,
              snapped_segment_id: snapped.segment_id,
              segment_name: snapped.name,
              snap_distance_m: +snapped.snap_distance_m.toFixed(1),
              snapped_point: { lon: centerLon, lat: centerLat },
              original_point: { lon, lat },
            }
          : {
              snapped: false,
              snap_distance_m: 0,
              original_point: { lon, lat },
            },
      };
    },
    { timeout: 30000, maxWait: 10000 }
  );

  logger.info(
    {
      disruption_id: disruption.disruption_id,
      snapped: snappedInfo.snapped,
      impactedSegmentsCount: impactedSegmentIds.length,
      impactedNodesCount: impactedNodes.length,
    },
    "Disruption saved with road-snapped 1km buffer and segment speeds reduced"
  );

  // 4. Query all segments where speed coefficient is not 1 (current_speed < base_speed)
  const nonUnitSegments = await repo.findAllNonUnitSpeedSegments(prisma);
  logger.info({ nonUnitSegmentsCount: nonUnitSegments.length }, "Queried segments with speed coefficient != 1");

  // Send webhook to OSRM / router service
  const webhookPayload = {
    disruption_id: disruption.disruption_id,
    segments: nonUnitSegments.map((s) => ({
      segment_id: s.segment_id,
      from_node: s.from_node,
      to_node: s.to_node,
      base_speed: s.base_speed,
      current_speed: s.current_speed,
      speed_coefficient: s.speed_coefficient,
      speed: s.speed, // clamped to >= 1.0 for OSRM graph
    })),
  };

  const webhookRes = await osrmClient.sendDisruptionWebhook(webhookPayload);

  // 5. Find all trucks which were using those segments
  const centerPoint = snappedInfo.snapped ? snappedInfo.snapped_point : { lon, lat };
  const affectedTrips = await repo.findTrucksOnSegments(prisma, impactedSegmentIds, {
    lon: centerPoint.lon,
    lat: centerPoint.lat,
    bufferM,
  });
  logger.info({ affectedTrucksCount: affectedTrips.length }, "Found trucks using impacted segments");

  // 6. Send each truck 1 by 1 (1 truck at a time) to OSRM for re-routing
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

        const rerouteRecord = await repo.updateTripReroute(prisma, trip.trip_id, {
          geometry: bestRoute.geometry,
          segmentIds: newSegmentIds,
          duration_s: bestRoute.duration != null ? Math.round(bestRoute.duration) : null,
        });

        // Notify driver / dashboard
        if (trip.driver_id) {
          try {
            emitToUser(trip.driver_id, "TRIP_REROUTED", {
              trip_id: trip.trip_id,
              eta: rerouteRecord.eta,
              disruption_id: disruption.disruption_id,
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
          distance_km: bestRoute.distance != null ? +(bestRoute.distance / 1000).toFixed(2) : null,
          duration_minutes: bestRoute.duration != null ? +(bestRoute.duration / 60).toFixed(1) : null,
          eta: rerouteRecord.eta,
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
    disruption: present(disruption),
    snapped_road: snappedInfo,
    buffer_km: bufferM / 1000,
    impacted_segments_count: impactedSegmentIds.length,
    impacted_nodes_count: impactedNodes.length,
    impacted_segment_ids: impactedSegmentIds,
    impacted_node_ids: impactedNodes,
    speed_reduction: {
      speed_factor: speedFactor,
      description: `${(speedFactor * 100).toFixed(2)}% of base speed`,
    },
    osrm_webhook: {
      sent: true,
      synced_segments_count: nonUnitSegments.length,
      response: webhookRes.data || { status: webhookRes.ok ? "ok" : "warning", error: webhookRes.error },
    },
    rerouted_trucks_count: reroutedTrucks.filter((t) => t.status === "rerouted").length,
    total_trucks_evaluated: affectedTrips.length,
    rerouted_trucks: reroutedTrucks,
  };
}
