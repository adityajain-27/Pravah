import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import userRoutes from "../modules/users/user.routes.js";
import vehicleRoutes from "../modules/vehicles/vehicle.routes.js";
import shipmentRoutes from "../modules/shipments/shipment.routes.js";
import deliveryRoutes from "../modules/deliveries/deliveries.routes.js";
import fieldReportRoutes, { internalFieldReportRouter } from "../modules/field-reports/field-report.routes.js";
import alertRoutes, { internalAlertsRouter } from "../modules/alerts/alerts.routes.js";
import notificationRoutes from "../modules/notifications/notification.routes.js";
import gpsRoutes from "../modules/gps/gps.routes.js";
import roadRoutes from "../modules/infrastructure/roads/road.routes.js";
import bridgeRoutes from "../modules/infrastructure/bridges/bridge.routes.js";
import incidentRoutes from "../modules/incidents/incidents.routes.js";
import predictionRoutes from "../modules/predictions/prediction.routes.js";
import situationalAwarenessRoutes from "../modules/situational-awareness/situational-awareness.routes.js";
import routingRoutes from "../modules/routing/routing.routes.js";
import simulationRoutes from "../modules/simulation/simulation.routes.js";
import { internalDataIngestionRouter } from "../data_ingestion/routes.js";

const router = Router();
router.use("/auth", authRoutes);
// FCM/push device registration is PATCH /users/:id { fcm_token } — both
// clients call it right after login (client/mobile/src/services/
// pushNotifications.ts, client/web/lib/pushNotifications.ts), so leaving
// this unmounted silently kills the entire push channel.
router.use("/users", userRoutes);
router.use("/vehicles", vehicleRoutes);
router.use("/shipments", shipmentRoutes);
router.use("/deliveries", deliveryRoutes);
// Same router, second mount point. The mobile driver app calls GET /trips
// (client/mobile/src/services/tripService.ts) — which 404'd silently,
// because tripService catches the error and falls back to hardcoded demo
// trips, so the app looked connected while showing fake data. "trips" is
// also the honest name for the resource (the table and the Prisma model
// are both `trips`); /deliveries stays mounted so nothing already pointed
// at it breaks.
router.use("/trips", deliveryRoutes);
router.use("/field-reports", fieldReportRoutes);
router.use("/alerts", alertRoutes);
router.use("/notifications", notificationRoutes);
router.use("/gps", gpsRoutes);
router.use("/roads", roadRoutes);
router.use("/bridges", bridgeRoutes);
router.use("/disruptions", incidentRoutes);
router.use("/predictions", predictionRoutes);
router.use("/situational-awareness", situationalAwarenessRoutes);
router.use("/routes", routingRoutes);
router.use("/simulation", simulationRoutes);

import { env } from "../config/env.js";

const schedulerRouter = Router();
schedulerRouter.get("/status", async (_req, res, next) => {
  try {
    const r = await fetch(`${env.ML_SERVICE_URL}/analysis/scheduler/status`);
    const data = await r.json();
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});
schedulerRouter.post("/on", async (_req, res, next) => {
  try {
    const r = await fetch(`${env.ML_SERVICE_URL}/analysis/scheduler/on`, { method: "POST" });
    const data = await r.json();
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});
schedulerRouter.post("/off", async (_req, res, next) => {
  try {
    const r = await fetch(`${env.ML_SERVICE_URL}/analysis/scheduler/off`, { method: "POST" });
    const data = await r.json();
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.use("/scheduler", schedulerRouter);

// Not end-user facing — see middleware/internal-auth.middleware.js.
// Deliberately its own top-level prefix (not nested under /alerts) so it's
// obvious at a glance in logs/monitoring which calls are inter-service.
router.use("/internal/alerts", internalAlertsRouter);
router.use("/internal/field-reports", internalFieldReportRouter);
router.use("/internal/data-ingestion", internalDataIngestionRouter);

export default router;

