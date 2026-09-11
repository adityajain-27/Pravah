import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import vehicleRoutes from "../modules/vehicles/vehicle.routes.js";

const router = Router();
router.use("/auth", authRoutes);
router.use("/vehicles", vehicleRoutes);

export default router;