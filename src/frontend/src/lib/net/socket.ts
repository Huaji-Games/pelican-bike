import { browser } from '$app/env';
import { io, type Socket } from 'socket.io-client';
import type {
  AckResult,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@pelicant/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let instance: GameSocket | null = null;

/**
 * Lazily created so the SvelteKit prerender step never touches the network.
 */
export function getSocket(): GameSocket {
  if (!browser) throw new Error('socket is only available in the browser');
  instance ??= io({
    autoConnect: true,
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });
  return instance;
}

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
