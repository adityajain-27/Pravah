import * as service from "./gps.service.js";
import { ok } from "../../shared/utils/response.js";

export async function createPing(req, res) {
  const result = await service.recordPing(req.body, req.user);
  res.status(201).json(ok(result));
}

export async function createPingsBatch(req, res) {
  const result = await service.recordPings(req.body.pings, req.user);
  res.status(201).json(ok(result));
}

export async function latestForVehicle(req, res) {
  const result = await service.getLatestForVehicle(req.params.vehicleId, req.user);
  res.json(ok(result));
}

export async function historyForTrip(req, res) {
  const { since, limit } = req.validatedQuery;
  const result = await service.getHistoryForTrip(req.params.tripId, { since, limit }, req.user);
  res.json(ok(result));
}
