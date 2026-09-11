import { Prisma } from "@prisma/client";
import { AppError } from "../shared/errors/app.error.js";
import { logger } from "../config/logger.js";
import { isProd } from "../config/env.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    error: { code: "NO_ROUTE", message: `${req.method} ${req.originalUrl} is not an endpoint` },
  });
}

export function errorHandler(err, req, res, next) {   // 4 args — Express detects this
  // 1. Our own, expected errors
  if (err instanceof AppError) {
    if (err.status >= 500) logger.error({ err, reqId: req.id }, err.message);
    else logger.warn({ code: err.code, reqId: req.id }, err.message);
    return res.status(err.status).json({
      ok: false, error: { code: err.code, message: err.message, details: err.details },
    });
  }

  // 2. Malformed JSON body / oversized payload
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ ok: false, error: { code: "MALFORMED_JSON", message: "Body is not valid JSON" } });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ ok: false, error: { code: "PAYLOAD_TOO_LARGE", message: "Body exceeds 1mb" } });
  }

  // 3. Prisma errors → HTTP, so a DB constraint never leaks as a 500
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const map = {
      P2002: [409, "DUPLICATE",      `Already exists: ${err.meta?.target}`],
      P2003: [409, "FK_VIOLATION",   `Referenced record missing: ${err.meta?.field_name}`],
      P2025: [404, "NOT_FOUND",      "Record not found"],
      P2000: [400, "VALUE_TOO_LONG", `Value too long: ${err.meta?.column_name}`],
    };
    const [status, code, message] = map[err.code] || [500, "DB_ERROR", "Database error"];
    logger.warn({ prisma: err.code, meta: err.meta, reqId: req.id }, message);
    return res.status(status).json({ ok: false, error: { code, message } });
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    logger.error({ err }, "cannot reach database");
    return res.status(503).json({ ok: false, error: { code: "DB_UNAVAILABLE", message: "Database unavailable" } });
  }

  // 4. Anything else is a genuine bug — log loudly, tell the client nothing
  logger.error({ err, reqId: req.id, path: req.originalUrl }, "unhandled error");
  return res.status(500).json({
    ok: false,
    error: { code: "INTERNAL", message: "Something went wrong",
             ...(isProd ? {} : { details: { message: err.message, stack: err.stack?.split("\n").slice(0, 5) } }) },
  });
}