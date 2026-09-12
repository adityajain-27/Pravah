import { Router } from "express";
import { requireInternalAuth } from "../middleware/internal-auth.middleware.js";
import { ingestImd } from "./imd.service.js";

export const internalDataIngestionRouter = Router();
internalDataIngestionRouter.post("/imd/sync", requireInternalAuth, async (req, res, next) => {
  try {
    res.status(202).json({ data: await ingestImd() });
  } catch (error) {
    next(error);
  }
});
