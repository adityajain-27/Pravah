import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import vehicleRoutes from "../modules/vehicles/vehicle.routes.js";
import shipmentRoutes from "../modules/shipments/shipment.routes.js";

const router = Router();
router.use("/auth", authRoutes);
router.use("/vehicles", vehicleRoutes);
router.use("/shipments", shipmentRoutes);

export default router;
