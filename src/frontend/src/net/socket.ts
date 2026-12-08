import { io, type Socket } from 'socket.io-client';
import type {
  AckResult,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@pelicant/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const socket: GameSocket = io({
  autoConnect: true,
  transports: ['websocket'],
  reconnection: true,
  reconnectionDelay: 500,
  reconnectionDelayMax: 4000,
});

export function request<T>(emit: (ack: (res: AckResult<T>) => void) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('请求超时')), 8000);
    emit((res) => {
      window.clearTimeout(timer);
      if (res.ok) resolve(res.data);
      else reject(new Error(res.message));
    });
  });
}