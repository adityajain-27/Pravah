import { SOURCE_AUTHORITY, ROLE_PRIOR, DECAY_TAU_HOURS, CORROBORATION_K } from "../../shared/constants/index.js";

// Pure. No prisma, no req, no Date.now() — `now` is injected by the caller
// so this is testable as a table of inputs -> expected confidence, per
// docs/SERVER_PLAN.md §8.4.2 (Plan.md §6.2's worked formula, adapted to the
// real EvidenceSourceType enum — see shared/constants/index.js's note on
// why field_report has no flat SOURCE_AUTHORITY entry).
//
// @param evidence Array<{ source_type, supports, captured_at, reporter_id?,
//                          reporter?: { role, alpha, beta } }>
// @param ctx { type: DisruptionOrReportType, now: Date }
export function computeConfidence(evidence, { type, now }) {
  const tau = DECAY_TAU_HOURS[type] ?? 72;
  const supporting = [];
  const contradicting = [];

  for (const e of evidence) {
    const authority = authorityFor(e);
    const reliability = e.reporter ? shrinkToRolePrior(e.reporter) : 1.0;
    const ageHours = (now - new Date(e.captured_at)) / 3_600_000;
    const recency = Math.exp(-ageHours / tau);
    const weight = authority * reliability * recency;
    (e.supports ? supporting : contradicting).push({ ...e, authority, reliability, recency, weight });
  }

  const independent = countIndependent(supporting);
  const corroboration = 1 + CORROBORATION_K * Math.log(1 + Math.max(0, independent - 1));

  const support = Math.max(0, ...supporting.map((e) => e.weight), 0) * corroboration;
  const against = Math.max(0, ...contradicting.map((e) => e.weight), 0);

  // Asymmetric: contradiction lowers confidence but a LOWER-authority
  // contradiction never fully flips a HIGHER-authority active disruption.
  const topSupport = Math.max(0, ...supporting.map((e) => e.authority), 0);
  const topAgainst = Math.max(0, ...contradicting.map((e) => e.authority), 0);
  const canFlip = topAgainst >= topSupport;

  const confidence = clamp01(canFlip ? support - against : support - 0.5 * against);

  return {
    confidence: round2(confidence),
    needs_verification: contradicting.length > 0 && !canFlip,
    // THE DEMO: Disruption.confidence_breakdown renders the verification
    // queue's bar chart from exactly this shape — see schema.prisma's
    // comment on that column.
    breakdown: {
      authority: round2(topSupport),
      reliability: round2(Math.max(0, ...supporting.map((e) => e.reliability), 0)),
      recency: round2(Math.max(0, ...supporting.map((e) => e.recency), 0)),
      corroboration: round2(corroboration),
      independent_reports: independent,
      contradicting: contradicting.length,
    },
  };
}

// field_report has no flat authority number — it comes from the specific
// reporter's role + track record. Every other source type is a fixed
// constant (see shared/constants/index.js's SOURCE_AUTHORITY comment).
function authorityFor(e) {
  if (e.source_type === "field_report") {
    return e.reporter ? ROLE_PRIOR[e.reporter.role] ?? 0.5 : 0.5;
  }
  return SOURCE_AUTHORITY[e.source_type] ?? 0.5;
}

// Few reports ⇒ trust the role prior more than the observed alpha/beta
// ratio (Plan.md §6.2) — a reporter with 1 confirm and 0 rejects shouldn't
// swing straight to "fully trusted" off a single data point.
function shrinkToRolePrior({ role, alpha, beta }) {
  const observed = alpha / (alpha + beta);
  const prior = ROLE_PRIOR[role] ?? 0.5;
  const n = alpha + beta;
  const w = n / (n + 5); // 5 = pseudo-count; tune during rehearsal
  return w * observed + (1 - w) * prior;
}

// "5 people in one truck convoy ≠ 5 independent observers" (Plan.md §6.2) —
// dedupe by reporter_id when there is one; non-human sources (weather,
// fleet_telemetry, ml_prediction, news) dedupe by source_type instead,
// since e.g. two weather readings aren't independent confirmations either.
function countIndependent(evidence) {
  const seen = new Set();
  for (const e of evidence) {
    if (e.reporter_id) seen.add(`u:${e.reporter_id}`);
    else seen.add(`s:${e.source_type}`);
  }
  return seen.size;
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const round2 = (x) => Math.round(x * 100) / 100;
