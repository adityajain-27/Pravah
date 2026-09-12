"use client";

// Real Socket.IO client against the Express server's integrations/websocket
// (server/src/integrations/websocket/ws.server.js). Auth is a JWT in the
// handshake, exactly as ws.server.js's `io.use` middleware expects — NOT a
// cookie, since ws.server.js reads socket.handshake.auth.token only.
//
// Server-side room membership (server auto-joins on connect):
//   user:<user_id>   — direct pings (notification:new)
//   zone:<zone_id>   — district-scoped broadcast (alert:new)
//   statewide        — admin/state_officer only (alert:new)
// trip:<trip_id> is opt-in via the "trip:join" event below, for gps:update.
//
// Real events this client can receive: "alert:new", "notification:new",
// "gps:update" (only for trips explicitly joined). There is no generic
// "disruption:new" event on the server — a new disruption always produces
// an alert, so refetching disruptions on "alert:new" is how the dashboard
// stays current, not a made-up event name.

import { io, type Socket } from "socket.io-client";
import { WS_URL } from "@/lib/config";

let socket: Socket | null = null;

export function getSocket(accessToken: string): Socket {
  if (socket && socket.connected) return socket;
  if (socket) socket.disconnect();

  socket = io(WS_URL, {
    auth: { token: accessToken },
    transports: ["websocket"],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
  });

  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

export function joinTrip(trip_id: number | string) {
  socket?.emit("trip:join", trip_id);
}

export function leaveTrip(trip_id: number | string) {
  socket?.emit("trip:leave", trip_id);
}
