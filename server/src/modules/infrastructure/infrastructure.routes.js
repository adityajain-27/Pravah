import { Router } from "express";
import roadRoutes from "./roads/road.routes.js";
import bridgeRoutes from "./bridges/bridge.routes.js";

const router = Router();

router.use("/roads", roadRoutes);
router.use("/bridges", bridgeRoutes);

export default router;
