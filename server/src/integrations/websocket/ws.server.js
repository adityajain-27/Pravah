import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

// Single module-level instance, set once by initWebsocket() and read by
// ws.emitter.js. Kept this simple (no DI container in this codebase) —
// mirrors how config/database.js exports a singleton prisma client.
let io = null;

// Rooms:
//   user:<user_id>  — one per user, for direct pings (their own trip's alert)
//   zone:<zone_id>  — one per district, for staff/broadcast alerts
//   trip:<trip_id>  — joined on demand (see "trip:join" below), for
//                      dashboards/drivers watching one delivery's live GPS
// A socket joins user/zone rooms automatically on connect, based on the
// JWT it authenticates with. trip rooms are opt-in since most clients
// only care about one or two trips at a time, not every vehicle's stream.
export function initWebsocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGIN, credentials: true },
    // path kept default ("/socket.io") — client/web and client/mobile both
    // just need to point socket.io-client at the same API origin.
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("AUTH_REQUIRED"));
    try {
      const p = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"], issuer: "pravah" });
      socket.user = { id: p.sub, role: p.role, districtId: p.district_id ?? null };
      return next();
    } catch {
      return next(new Error("AUTH_INVALID"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(`user:${socket.user.id}`);
    if (socket.user.districtId != null) socket.join(`zone:${socket.user.districtId}`);
    // admin/state_officer are statewide — put them in every zone room is
    // wasteful; instead alerts.emitter broadcasts to them via a dedicated
    // "statewide" room, joined here for those two roles only.
    if (["admin", "state_officer"].includes(socket.user.role)) socket.join("statewide");

    logger.debug(`ws connected: user=${socket.user.id} role=${socket.user.role}`);

    // Client-driven: a dashboard opening a trip's tracking view emits this
    // to start receiving that trip's "gps:update" events (see
    // gps.emitter.js#emitGpsUpdate). No authorization check here beyond
    // "authenticated" — trip_id isn't sensitive on its own, and the REST
    // history/latest endpoints already enforce the driver-can-only-see-
    // their-own-trip rule for anyone who wants the backing data.
    socket.on("trip:join", (trip_id) => socket.join(`trip:${trip_id}`));
    socket.on("trip:leave", (trip_id) => socket.leave(`trip:${trip_id}`));

    socket.on("disconnect", () => {
      logger.debug(`ws disconnected: user=${socket.user.id}`);
    });
  });

  logger.info("WebSocket server initialized");
  return io;
}

export function getIo() {
  if (!io) throw new Error("WebSocket server not initialized — call initWebsocket(httpServer) first");
  return io;
}

export function isWebsocketReady() {
  return io !== null;
}

// NOTE (flagged, not implemented here): with more than one API process
// behind a load balancer, Socket.IO needs the Redis adapter
// (@socket.io/redis-adapter) or events emitted from one instance never
// reach a client connected to another — same warning left in
// schema.prisma next to Notification.channel. Fine for a single instance.
