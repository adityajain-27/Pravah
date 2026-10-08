import prisma from "../../config/database.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import {
  SNAP_MIN_RADIUS_M,
  SNAP_ACCURACY_MULTIPLIER,
  SNAP_AMBIGUITY_MARGIN_M,
  FIELD_REPORT_AUTO_CONFIRM_SCORE,
} from "../../shared/constants/index.js";
import * as repo from "./field-report.repository.js";
import { ingestReport } from "../incidents/incidents.service.js";
import {
  buildPhotoKey,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
} from "../../integrations/object-storage/storage.client.js";
import * as ml from "../../integrations/ml-service/ml.client.js";

// repo rows carry geom as a GeoJSON string (ST_AsGeoJSON) and BigInt ids as
// text (cast in the SQL itself) — reshape to the { lon, lat } shape the API
// accepts on the way in, same convention as shipment.service.js#present.
function present(row) {
  if (!row) return row;
  const { geom, ...rest } = row;
  const [lon, lat] = geom ? JSON.parse(geom).coordinates : [null, null];
  return { ...rest, lon, lat };
}

async function snapToSegment(tx, { lon, lat, gps_accuracy_m }) {
  const radiusM = Math.max(SNAP_MIN_RADIUS_M, SNAP_ACCURACY_MULTIPLIER * (gps_accuracy_m ?? 0));
  const [best, second] = await repo.findCandidateSegments(tx, { lon, lat, radiusM });

  if (!best) return { segment_id: null, dist_m: null, reason: "NO_SEGMENT_NEARBY" };
  if (second && second.dist_m - best.dist_m < SNAP_AMBIGUITY_MARGIN_M) {
    return { segment_id: null, dist_m: null, reason: "SNAP_AMBIGUOUS" };
  }
  return { segment_id: BigInt(best.segment_id), dist_m: best.dist_m, reason: null };
}

// Idempotent on client_report_id — catch the unique-constraint violation
// rather than check-then-insert, since a mobile client on a bad connection
// can retry a submit before the first attempt's response even lands.
// docs/SERVER_PLAN.md §8.3.1: this makes the retry provably safe rather than
// racy, and returning the original report (not a 409) lets the phone clear
// its outbox entry as if the first attempt had succeeded — which it did.
// Called before submitReport() — the client PUTs the photo to R2 with the
// returned URL, then submits the field report with `key` in its
// photo_keys array. The key is server-generated (buildPhotoKey), never
// client-supplied, so a caller can't overwrite another report's photo or
// craft a path-traversal key.
export async function createPhotoUploadUrl(content_type, user) {
  const key = buildPhotoKey(user.id, content_type);
  const upload_url = await createPresignedUploadUrl({ key, contentType: content_type });
  if (!upload_url) {
    throw AppError.unavailable("Object storage is not configured");
  }
  return { key, upload_url };
}

export async function submitReport(dto, user) {
  let report;
  let duplicate = false;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await repo.create(tx, { ...dto, reporter_id: user.id });
      const snap = await snapToSegment(tx, dto);
      if (snap.segment_id == null) return row;
      return repo.setSnap(tx, row.report_id, snap);
    });
    report = present(created);
  } catch (err) {
    // create() goes through $queryRaw, not the typed client — a unique
    // violation there surfaces as P2010 (raw query failed) wrapping
    // Postgres's own 23505 code, not P2002 (that code is typed-client-only).
    if (err.code === "P2010" && err.meta?.code === "23505") {
      const existing = await repo.findByClientId(dto.client_report_id);
      if (existing) {
        report = present(existing);
        duplicate = true;
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  // The ML pipeline is the canonical field-report processor. If it is
  // unavailable, retain the old Node confidence path so a submitted report
  // still produces a disruption instead of disappearing.
  if (!duplicate) {
    try {
      const imageKey = dto.photo_keys?.[0];
      const image_url = imageKey ? await createPresignedDownloadUrl(imageKey) : null;
      const result = await ml.processFieldReport({
        report_id: String(report.report_id),
        text: dto.note || null,
        image_url,
        latitude: report.lat,
        longitude: report.lon,
        gps_accuracy_meters: dto.gps_accuracy_m,
        timestamp: report.captured_at,
        metadata: {
          client_report_id: report.client_report_id,
          reporter_id: report.reporter_id,
          reporter_role: user.role,
        },
      });
      const score = Number(
        result?.score
        ?? result?.multimodal_understanding?.validation?.score,
      );
      if (Number.isFinite(score)) {
        report = {
          ...report,
          ...(await applyScore(report.report_id, score)),
        };
      }
    } catch (err) {
      logger.error({ err, report_id: report.report_id }, "ML field-report processing failed; using Node fallback");
      await ingestReport(report);
    }
  }

  return { report, duplicate };
}

export async function listReports({ page, limit, status, type }, scope) {
  const where = { status, type };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    repo.list({ where, districtId: scope.districtId, skip, take: limit }),
    repo.count({ where, districtId: scope.districtId }),
  ]);

  return { rows: rows.map(present), page, limit, total };
}

export async function listMyReports({ page, limit, status, type }, user) {
  const where = { status, type };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    repo.listByReporter({ where, reporterId: user.id, skip, take: limit }),
    repo.countByReporter({ where, reporterId: user.id }),
  ]);

  return { rows: rows.map(present), page, limit, total };
}

export async function getReportById(report_id) {
  const report = await repo.findById(report_id);
  if (!report) throw AppError.notFound("Field report not found");
  return present(report);
}

// Confirming/rejecting a report is also how a reporter's Beta-distribution
// reliability prior moves — this is the only module that produces that
// event, so it owns the write (user.service.js only ever reads it back).
export async function updateStatus(report_id, { status, note }, requester) {
  const existing = await repo.findById(report_id);
  if (!existing) throw AppError.notFound("Field report not found");
  if (existing.status !== "pending") {
    throw AppError.conflict(`Report is already ${existing.status}`);
  }

  const updated = await repo.updateStatus(report_id, status, { note, reviewerId: requester.id });
  if (!updated) throw AppError.conflict("Report was just decided by someone else");

  if (existing.reporter_id) {
    // Beta-distribution update: a confirmation is one success (α+1), a
    // rejection is one failure (β+1) — the plain conjugate-prior update,
    // same alpha/beta fields user.service.js#getReliability reads.
    const isConfirm = status === "confirmed";
    await repo.adjustReporterReliability(existing.reporter_id, {
      alphaDelta: isConfirm ? 1 : 0,
      betaDelta: isConfirm ? 0 : 1,
      confirmedDelta: isConfirm ? 1 : 0,
      rejectedDelta: isConfirm ? 0 : 1,
    });
  }

  return present(updated);
}

// Entry point for POST /internal/field-reports/:id/score — called by the
// ML service once it's finished scoring a report (async, not synchronous
// with submit; scoring isn't instant). score >= threshold trusts the
// report directly for routing with no officer in the loop; below it, the
// report is left "pending" for the existing manual updateStatus() path.
//
// Deliberately does NOT touch the reporter's reliability_alpha/beta —
// that adjustment in updateStatus() represents an officer's judgment call
// on a specific report, not a generic "trust this data" signal. Folding
// ML auto-confirms into the same counters would let a well-scored report
// inflate a reporter's trust score without any human ever having
// reviewed their reporting history.
export async function applyScore(report_id, score) {
  const existing = await repo.findById(report_id);
  if (!existing) throw AppError.notFound("Field report not found");
  if (existing.status !== "pending") {
    logger.info(`Score ignored — report ${report_id} is already ${existing.status}`);
    return { report_id, status: existing.status, applied: false };
  }

  if (score < FIELD_REPORT_AUTO_CONFIRM_SCORE) {
    return { report_id, status: "pending", applied: false };
  }

  const updated = await repo.updateStatus(report_id, "confirmed", { note: null, reviewerId: null });
  return { report_id, status: updated?.status ?? "confirmed", applied: !!updated };
}

// The reporter resolves an ambiguous snap by picking a segment themselves —
// only from the set the original attempt actually returned as a candidate,
// enforced by re-running the same radius query rather than trusting an
// arbitrary segment_id off the wire.
export async function resolveSnap(report_id, segment_id, user) {
  const raw = await repo.findById(report_id);
  if (!raw) throw AppError.notFound("Field report not found");
  const report = present(raw);

  if (report.reporter_id !== user.id) {
    throw AppError.forbidden("Only the original reporter can resolve this report's road");
  }
  if (report.snapped_segment_id != null) {
    throw AppError.conflict("Report is already snapped to a road");
  }

  const radiusM = Math.max(SNAP_MIN_RADIUS_M, SNAP_ACCURACY_MULTIPLIER * (report.gps_accuracy_m ?? 0));
  const candidates = await repo.findCandidateSegments(prisma, {
    lon: report.lon,
    lat: report.lat,
    radiusM,
  });
  const match = candidates.find((c) => BigInt(c.segment_id) === segment_id);
  if (!match) throw AppError.badRequest("segment_id is not a valid candidate for this report's location");

  const updated = await repo.setSnap(prisma, report_id, { segment_id, dist_m: match.dist_m });
  return present(updated);
}