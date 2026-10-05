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
// "gps:update" (only for trips explicitly joined), "disruption:rerouted"
// (ws.emitter.js#emitRerouteBatchComplete, statewide + zone, fired once
// after a background truck-reroute batch finishes). There is no generic
// "disruption:new" event on the server — a new disruption always produces
// an alert, so refetching disruptions on "alert:new" is how the dashboard
// stays current, not a made-up event name.

import { io, type Socket } from "socket.io-client";
import { WS_URL } from "@/lib/config";
import { useAuthStore } from "@/store/authStore";

let socket: Socket | null = null;

export function getSocket(accessToken: string): Socket {
  // `active` is true while connecting or between reconnect attempts, so a second
  // caller (e.g. a trip map mounting mid-connect) shares the socket instead of
  // killing the one the realtime provider already attached listeners to.
  if (socket && (socket.connected || socket.active)) return socket;
  if (socket) socket.disconnect();

  socket = io(WS_URL, {
    // A FUNCTION, not a literal `{ token }`. socket.io calls this before every
    // connection attempt, so each reconnect re-reads the current token from the
    // store. Passing the string captured at connect time meant the handshake
    // kept replaying a token that expires in 15 minutes (env.ACCESS_TOKEN_TTL):
    // any reconnect after that — laptop sleep, wifi drop, or a background tab
    // being throttled and dropped — failed jwt.verify in ws.server.js's io.use
    // and never recovered, so "live" went permanently offline while HTTP
    // requests carried on refreshing fine.
    //
    // Falls back to the token passed in for the very first attempt, since the
    // caller reads it from the store one tick earlier anyway.
    auth: (cb: (data: { token: string | null }) => void) => {
      cb({ token: useAuthStore.getState().accessToken ?? accessToken });
    },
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
