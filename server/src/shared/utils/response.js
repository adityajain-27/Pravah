export const ok = (data, meta) => (meta ? { ok: true, data, meta } : { ok: true, data });

export const paginated = (rows, { page, limit, total }) => ({
  ok: true,
  data: rows,
  meta: { page, limit, total, pages: Math.ceil(total / limit), hasNext: page * limit < total },
});
