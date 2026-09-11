import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import vehicleRoutes from "../modules/vehicles/vehicle.routes.js";
import shipmentRoutes from "../modules/shipments/shipment.routes.js";
import deliveryRoutes from "../modules/deliveries/deliveries.routes.js";
import alertRoutes, { internalAlertsRouter } from "../modules/alerts/alerts.routes.js";
import notificationRoutes from "../modules/notifications/notification.routes.js";
import infrastructureRoutes from "../modules/infrastructure/infrastructure.routes.js";
import gpsRoutes from "../modules/gps/gps.routes.js";

const router = Router();
router.use("/auth", authRoutes);
router.use("/vehicles", vehicleRoutes);
router.use("/shipments", shipmentRoutes);
router.use("/deliveries", deliveryRoutes);
router.use("/alerts", alertRoutes);
router.use("/notifications", notificationRoutes);
router.use("/infrastructure", infrastructureRoutes);
router.use("/gps", gpsRoutes);

// Not end-user facing — see middleware/internal-auth.middleware.js.
// Deliberately its own top-level prefix (not nested under /alerts) so it's
// obvious at a glance in logs/monitoring which calls are inter-service.
router.use("/internal/alerts", internalAlertsRouter);

export default router;
