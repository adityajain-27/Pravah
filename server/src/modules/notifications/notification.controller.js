import * as service from "./notification.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function listMine(req, res) {
  const { page, limit } = req.validatedQuery;
  const { rows, total } = await service.listMyNotifications(req.user.id, { page, limit });
  res.json(paginated(rows, { page, limit, total }));
}

export async function markRead(req, res) {
  const result = await service.markNotificationRead(req.params.id, req.user.id);
  res.json(ok(result));
}
