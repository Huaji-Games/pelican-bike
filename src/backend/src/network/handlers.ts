import type { Server, Socket } from 'socket.io';
import type {
  Ack,
  AckResult,
  ClientToServerEvents,
  InterServerEvents,
  InputAction,
  ServerToClientEvents,
  SocketData,
} from '@pelicant/shared';
import type { RoomManager } from '../rooms/manager';
import { RoomError } from '../rooms/errors';
import {
  SlidingWindowLimiter,
  resolveRateLimit,
  type RateLimitOverrides,
} from './limits';

type IO = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const ACTIONS: InputAction[] = ['pedal', 'leanLeft', 'leanRight', 'jump'];
const DEFAULT_MAX_CONNECTIONS = 600;

export interface HandlerOptions {
  maxConnections?: number;
  rateLimits?: RateLimitOverrides;
}

export function registerHandlers(
  io: IO,
  manager: RoomManager,
  options: HandlerOptions = {},
): void {
  const maxConnections = options.maxConnections ?? DEFAULT_MAX_CONNECTIONS;
  let liveConnections = 0;

  // Socket.IO middleware runs before the connection event, so a rejected
  // handshake never allocates room/session state.
  io.use((socket, next) => {
    if (liveConnections >= maxConnections) {
      next(new Error('server_busy'));
      return;
    }
    liveConnections += 1;
    socket.once('disconnect', () => {
      liveConnections = Math.max(0, liveConnections - 1);
    });
    next();
  });

  io.on('connection', (socket: GameSocket) => {
    const createLimit = new SlidingWindowLimiter(resolveRateLimit('create', options.rateLimits));
    const joinLimit = new SlidingWindowLimiter(resolveRateLimit('join', options.rateLimits));
    const lifecycleLimit = new SlidingWindowLimiter(resolveRateLimit('lifecycle', options.rateLimits));
    const inputLimit = new SlidingWindowLimiter(resolveRateLimit('input', options.rateLimits));

    socket.on('room:create', (payload, ack) => {
      if (!guard(ack, createLimit)) return;
      respond(ack, () => manager.create(socket, payload.nickname));
    });

    socket.on('room:join', (payload, ack) => {
      if (!guard(ack, joinLimit)) return;
      respond(ack, () => manager.join(socket, payload.code, payload.nickname));
    });

    socket.on('session:resume', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respond(ack, () => manager.resume(socket, payload.token));
    });

    socket.on('room:leave', (ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respond(ack, () => {
        manager.leave(socket.id);
        return { ok: true as const };
      });
    });

    socket.on('player:role', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.setRole(socket.id, payload.role));
    });

    socket.on('player:ready', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.setReady(socket.id, payload.ready));
    });

    socket.on('player:outfit', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.setOutfit(socket.id, payload ?? {}));
    });

    socket.on('game:start', (ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.start(socket.id));
    });

    socket.on('game:rematch', (ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.rematch(socket.id));
    });

    socket.on('game:quit', (ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.quit(socket.id));
    });

    socket.on('game:next', (ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.next(socket.id));
    });

    socket.on('game:course', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      respondVoid(ack, () => manager.selectCourse(socket.id, payload.courseId));
    });

    socket.on('game:input', (msg) => {
      if (!inputLimit.allow()) return;
      if (!msg || !ACTIONS.includes(msg.action) ||
        !Number.isSafeInteger(msg.seq) || msg.seq <= 0 ||
        typeof msg.pressed !== 'boolean') return;
      manager.input(socket.id, msg);
    });

    socket.on('disconnect', () => {
      manager.disconnect(socket.id);
    });
  });
}

function guard(ack: unknown, limiter: SlidingWindowLimiter): boolean {
  if (limiter.allow()) return true;
  reply(ack, { ok: false, code: 'rate_limited', message: '请求过于频繁，请稍后再试' });
  return false;
}

function respond<T>(ack: unknown, fn: () => T): void {
  if (typeof ack !== 'function') return;
  try {
    reply(ack, { ok: true, data: fn() });
  } catch (err) {
    if (err instanceof RoomError) {
      reply(ack, { ok: false, code: err.code, message: err.message });
      return;
    }
    console.error('unhandled socket error', err);
    reply(ack, { ok: false, code: 'internal', message: '服务器内部错误' });
  }
}

function respondVoid(ack: unknown, fn: () => void): void {
  respond(ack, () => {
    fn();
    return null;
  });
}

// The network layer is untrusted: an ACK can be missing, malformed, or fail
// after the peer disappears. Never let a broken reply escape the event handler.
function reply<T>(ack: unknown, result: AckResult<T>): void {
  if (typeof ack !== 'function') return;
  try {
    (ack as Ack<T>)(result);
  } catch (err) {
    console.error('socket ack failed', err);
  }
}
