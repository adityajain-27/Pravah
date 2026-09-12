import prisma from "../config/database.js";

function identity(row) {
  return `${row.station_or_grid_id}|${row.ts.toISOString()}|${row.is_forecast}|${row.valid_at?.toISOString() ?? ""}`;
}

/** Upsert by the existing table's natural IMD identity without a new table. */
export async function upsertImdObservation(row) {
  return prisma.$transaction(async (tx) => {
    // Serialises a same-record retry across API processes without adding a
    // schema constraint that could change existing non-IMD data semantics.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${identity(row)}))`;
    const existing = await tx.$queryRaw`
      SELECT id FROM weather_observations
       WHERE source = 'imd'::"WeatherSource"
         AND station_or_grid_id = ${row.station_or_grid_id}
         AND ts = ${row.ts}
         AND is_forecast = ${row.is_forecast}
         AND valid_at IS NOT DISTINCT FROM ${row.valid_at}
       LIMIT 1
    `;
    if (existing[0]) {
      await tx.$executeRaw`
        UPDATE weather_observations
           SET rain_mm = ${row.rain_mm}, temp_c = ${row.temp_c},
               geom = CASE WHEN ${row.latitude}::float8 IS NULL THEN geom
                    ELSE ST_SetSRID(ST_MakePoint(${row.longitude}, ${row.latitude}), 4326) END
         WHERE id = ${existing[0].id}
      `;
      return { id: existing[0].id, created: false };
    }
    const inserted = await tx.$queryRaw`
      INSERT INTO weather_observations
        (station_or_grid_id, ts, geom, rain_mm, temp_c, source, is_forecast, valid_at)
      VALUES (
        ${row.station_or_grid_id}, ${row.ts},
        CASE WHEN ${row.latitude}::float8 IS NULL THEN NULL
             ELSE ST_SetSRID(ST_MakePoint(${row.longitude}, ${row.latitude}), 4326) END,
        ${row.rain_mm}, ${row.temp_c}, 'imd'::"WeatherSource", ${row.is_forecast}, ${row.valid_at}
      ) RETURNING id
    `;
    return { id: inserted[0].id, created: true };
  });
}
