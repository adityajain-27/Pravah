import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import vehicleRoutes from "../modules/vehicles/vehicle.routes.js";
import shipmentRoutes from "../modules/shipments/shipment.routes.js";
import deliveryRoutes from "../modules/deliveries/deliveries.routes.js";

const router = Router();
router.use("/auth", authRoutes);
router.use("/vehicles", vehicleRoutes);
router.use("/shipments", shipmentRoutes);
router.use("/deliveries", deliveryRoutes);

export default router;