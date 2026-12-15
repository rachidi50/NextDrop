import { io, type Socket } from 'socket.io-client';
let socket: Socket | null = null;
export function getSocket() { return (socket ??= io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 5000 })); }
/** After signing in or receiving a guest cookie, reconnect so the server sees the new cookie. */
export function resetSocket() { socket?.disconnect(); socket = null; }
