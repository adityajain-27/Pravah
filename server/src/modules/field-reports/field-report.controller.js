import * as service from "./field-report.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function getPhotoUploadUrl(req, res) {
  const result = await service.createPhotoUploadUrl(req.body.content_type, req.user);
  res.json(ok(result));
}

export async function submit(req, res) {
  const { report, duplicate } = await service.submitReport(req.body, req.user);
  // A retried idempotent submit is a success from the phone's perspective
  // (docs/SERVER_PLAN.md §8.3.1) — 200, not 201, so it doesn't look like a
  // failure and get retried forever.
  res.status(duplicate ? 200 : 201).json(ok(report));
}

export async function list(req, res) {
  const { page, limit, status, type } = req.validatedQuery;
  const { rows, total } = await service.listReports({ page, limit, status, type }, req.scope);
  res.json(paginated(rows, { page, limit, total }));
}

export async function listMine(req, res) {
  const { page, limit, status, type } = req.validatedQuery;
  const { rows, total } = await service.listMyReports({ page, limit, status, type }, req.user);
  res.json(paginated(rows, { page, limit, total }));
}

export async function getById(req, res) {
  // No districtScope on this route (see field-report.routes.js) — a single
  // report already visible on the map is visible to any authenticated
  // user by id, so lookup is unrestricted.
  const report = await service.getReportById(req.params.id);
  res.json(ok(report));
}

export async function updateStatus(req, res) {
  const report = await service.updateStatus(req.params.id, req.body, req.user);
  res.json(ok(report));
}

export async function resolveSnap(req, res) {
  const report = await service.resolveSnap(req.params.id, req.body.segment_id, req.user);
  res.json(ok(report));
}

// Called by the ML service, not any end-user client — see
// field-report.routes.js (requireInternalAuth, not requireAuth) and
// field-report.service.js#applyScore.
export async function applyScore(req, res) {
  const result = await service.applyScore(req.params.id, req.body.score);
  res.status(202).json(ok(result));
}