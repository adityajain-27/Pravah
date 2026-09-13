import { io, type Socket } from 'socket.io-client';
import * as SecureStore from 'expo-secure-store';

// Real Socket.IO client against the Express server's integrations/websocket
// (server/src/integrations/websocket/ws.server.js). Auth is the JWT in the
// handshake — ws.server.js's io.use middleware reads
// socket.handshake.auth.token and nothing else.
//
// The server auto-joins this socket to:
//   user:<user_id>  — direct messages ("trip:assigned", "notification:new")
//   zone:<zone_id>  — district broadcasts ("alert:new")
//
// Events a driver receives here:
//   "trip:assigned"    — dispatch just assigned them a trip (deliveries.service.js)
//   "alert:new"        — a disruption alert for their zone
//   "notification:new" — queued notification landed
//
// The API base URL includes /api/v1; Socket.IO connects to the bare origin,
// so that suffix is stripped the same way client/web/lib/config.ts does it.

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://api.pravah-ner.tech/api/v1';
const WS_URL = (process.env.EXPO_PUBLIC_WS_URL || API_URL.replace(/\/api\/v1\/?$/, '')).replace(/\/$/, '');

let socket: Socket | null = null;

/** Connects (or reuses) the driver's socket. Safe to call repeatedly. */
export async function connectSocket(): Promise<Socket | null> {
  if (socket?.connected) return socket;

  const token = await SecureStore.getItemAsync('accessToken');
  if (!token) return null;

  if (socket) socket.disconnect();
  socket = io(WS_URL, {
    auth: { token },
    transports: ['websocket'],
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

// Subscribes to "trip:assigned" and returns an unsubscribe function, so a
// screen can wire it straight into useEffect's cleanup. Connects lazily on
// first use — the socket may not exist yet when a screen mounts.
export function onTripAssigned(handler: (payload: any) => void): () => void {
  let active = true;
  let bound: Socket | null = null;

  connectSocket().then((s) => {
    // The screen may have unmounted while we were awaiting the token read.
    if (!s || !active) return;
    bound = s;
    s.on('trip:assigned', handler);
  });

  return () => {
    active = false;
    bound?.off('trip:assigned', handler);
  };
}

/** Same shape, for the alerts screen. */
export function onAlert(handler: (payload: any) => void): () => void {
  let active = true;
  let bound: Socket | null = null;

  connectSocket().then((s) => {
    if (!s || !active) return;
    bound = s;
    s.on('alert:new', handler);
  });

  return () => {
    active = false;
    bound?.off('alert:new', handler);
  };
}
