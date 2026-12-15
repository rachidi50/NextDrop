import { io, type Socket } from 'socket.io-client';
let socket: Socket | null = null;
export function getSocket() {
  if (socket) return socket;
  const s = (socket = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 5000 }));
  // The server closes connections after a password change. Come back with the current cookie.
  s.on('disconnect', (why) => { if (why === 'io server disconnect') setTimeout(() => { if (socket === s) s.connect(); }, 800); });
  return s;
}
/** After signing in or receiving a guest cookie, reconnect so the server sees the new cookie. */
export function resetSocket() { socket?.disconnect(); socket = null; }
