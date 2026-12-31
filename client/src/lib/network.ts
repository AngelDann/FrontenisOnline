import type { ClientToServerEvents, ServerToClientEvents } from '@frontenis/shared';
import { io, type Socket } from 'socket.io-client';
import { loadAuthToken } from './auth';

export type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socketInstance: TypedSocket | null = null;

export function getSocket(): TypedSocket {
  if (!socketInstance) {
    // En desarrollo Vite hace proxy de /socket.io hacia :3001.
    // En producción el mismo servidor Express entrega el frontend y Socket.IO.
    socketInstance = io({
      transports: ['websocket', 'polling'],
      upgrade: true,
      rememberUpgrade: true,
      withCredentials: true,
      auth: (cb) => {
        cb({ token: loadAuthToken() ?? undefined });
      },
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.3,
    });
  }
  return socketInstance;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
