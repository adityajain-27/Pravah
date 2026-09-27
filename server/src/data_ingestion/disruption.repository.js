import { Prisma } from "@prisma/client";
import prisma from "../config/database.js";

function pointSql(latitude, longitude) {
  return latitude == null || longitude == null
    ? Prisma.sql`NULL`
    : Prisma.sql`ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)`;
}

/**
 * Canonical external-source persistence. Source details live in the existing
 * Disruption.confidence_breakdown JSON column because the schema has no
 * separate source-metadata field; the DB source_ref remains the idempotency
 * key for the source record.
 */
export async function upsertExternalDisruption(event) {
  return prisma.$transaction(async (tx) => {
    const found = await tx.$queryRaw`
      SELECT disruption_id, status FROM disruptions
       WHERE source_ref = ${event.source_ref}
       LIMIT 1 FOR UPDATE
    `;
    const metadata = { source_metadata: event.metadata };
    let disruptionId;
    const title = event.metadata?.station_or_area
      ? `${event.type.replace(/_/g, " ")} — ${event.metadata.station_or_area}`
      : null;
    const description = event.metadata?.description ?? null;

    if (found[0]) {
      disruptionId = found[0].disruption_id;
      await tx.$executeRaw`
        UPDATE disruptions
           SET type = ${event.type}::"DisruptionOrReportType",
               severity = ${event.severity}::"Severity",
               status = ${event.status}::"DisruptionStatus",
               started_at = ${event.started_at}, expected_clear_at = ${event.expected_clear_at},
               resolved_at = CASE WHEN ${event.status} = 'resolved' THEN now() ELSE NULL END,
               geom = COALESCE(${pointSql(event.latitude, event.longitude)}, geom),
               confidence = ${event.confidence},
               confidence_breakdown = COALESCE(confidence_breakdown, '{}'::jsonb) || ${JSON.stringify(metadata)}::jsonb,
               title = COALESCE(${title}, title),
               description = COALESCE(${description}, description)
         WHERE disruption_id = ${disruptionId}
      `;
    } else {
      const inserted = await tx.$queryRaw`
        INSERT INTO disruptions
          (type, severity, status, geom, confidence, confidence_breakdown, source_ref, started_at, expected_clear_at, resolved_at, title, description)
        VALUES (
          ${event.type}::"DisruptionOrReportType", ${event.severity}::"Severity", ${event.status}::"DisruptionStatus",
          ${pointSql(event.latitude, event.longitude)}, ${event.confidence}, ${JSON.stringify(metadata)}::jsonb,
          ${event.source_ref}, ${event.started_at}, ${event.expected_clear_at},
          CASE WHEN ${event.status} = 'resolved' THEN now() ELSE NULL END,
          ${title}, ${description}
        ) RETURNING disruption_id
      `;
      disruptionId = inserted[0].disruption_id;
    }

    // Keep retries idempotent: identical source confirmation becomes one evidence row.
    const evidence = await tx.$queryRaw`
      SELECT evidence_id FROM disruption_evidence
       WHERE disruption_id = ${disruptionId}
         AND source_type = 'weather'::"EvidenceSourceType"
         AND captured_at = ${event.started_at}
       LIMIT 1
    `;
    if (!evidence[0]) {
      await tx.$executeRaw`
        INSERT INTO disruption_evidence (disruption_id, source_type, supports, weight, captured_at)
        VALUES (${disruptionId}, 'weather'::"EvidenceSourceType", ${event.status !== "resolved"}, ${event.confidence}, ${event.started_at})
      `;
    }
    return { disruption_id: disruptionId, created: !found[0] };
  });
}
