import type { Server, Socket } from 'socket.io';
import type {
  Ack,
  AckResult,
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@pelicant/shared';
import type { RoomManager } from '../rooms/manager';
import { RoomError } from '../rooms/errors';
import {
  KeyedSlidingWindowLimiter,
  SlidingWindowLimiter,
  resolveRateLimit,
  type RateLimitOverrides,
} from './limits';
import {
  readCourse,
  readCreate,
  readInput,
  readJoin,
  readOutfit,
  readReady,
  readResume,
  readRole,
  type Parsed,
} from './validate';

type IO = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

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
  const connectLimit = new KeyedSlidingWindowLimiter(resolveRateLimit('connect', options.rateLimits));

  // Middleware runs before the connection event. Count live namespace sockets
  // instead of reserving a slot here: a handshake can still fail in a later
  // middleware, and that path is not guaranteed to emit `disconnect`.
  io.use((socket, next) => {
    if (!connectLimit.allow(clientKey(socket))) {
      next(new Error('rate_limited'));
      return;
    }
    if (io.of('/').sockets.size >= maxConnections) {
      next(new Error('server_busy'));
      return;
    }
    next();
  });

  io.on('connection', (socket: GameSocket) => {
    const createLimit = new SlidingWindowLimiter(resolveRateLimit('create', options.rateLimits));
    const joinLimit = new SlidingWindowLimiter(resolveRateLimit('join', options.rateLimits));
    const lifecycleLimit = new SlidingWindowLimiter(resolveRateLimit('lifecycle', options.rateLimits));
    const inputLimit = new SlidingWindowLimiter(resolveRateLimit('input', options.rateLimits));

    socket.on('room:create', (payload, ack) => {
      if (!guard(ack, createLimit)) return;
      handle(ack, readCreate(payload), (nickname) => manager.create(socket, nickname));
    });

    socket.on('room:join', (payload, ack) => {
      if (!guard(ack, joinLimit)) return;
      handle(ack, readJoin(payload), ({ code, nickname }) => manager.join(socket, code, nickname));
    });

    socket.on('session:resume', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      handle(ack, readResume(payload), (token) => manager.resume(socket, token));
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
      handleVoid(ack, readRole(payload), (role) => manager.setRole(socket.id, role));
    });

    socket.on('player:ready', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      handleVoid(ack, readReady(payload), (ready) => manager.setReady(socket.id, ready));
    });

    socket.on('player:outfit', (payload, ack) => {
      if (!guard(ack, lifecycleLimit)) return;
      handleVoid(ack, readOutfit(payload), (patch) => manager.setOutfit(socket.id, patch));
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
      handleVoid(ack, readCourse(payload), (courseId) => manager.selectCourse(socket.id, courseId));
    });

    socket.on('game:input', (msg) => {
      if (!inputLimit.allow()) return;
      const parsed = readInput(msg);
      if (!parsed.ok) return;
      manager.input(socket.id, parsed.value);
    });

    socket.on('disconnect', () => {
      manager.disconnect(socket.id);
    });
  });
}

function clientKey(socket: GameSocket): string {
  // Production sits behind a reverse proxy, so prefer the first forwarded hop.
  // This is an abuse guardrail, not authentication.
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  const header = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = header?.split(',')[0]?.trim();
  return first || socket.handshake.address || 'unknown';
}

function guard(ack: unknown, limiter: SlidingWindowLimiter): boolean {
  if (limiter.allow()) return true;
  reply(ack, { ok: false, code: 'rate_limited', message: '请求过于频繁，请稍后再试' });
  return false;
}

function handle<P, T>(ack: unknown, parsed: Parsed<P>, fn: (value: P) => T): void {
  if (!parsed.ok) {
    reply(ack, { ok: false, code: 'bad_request', message: '请求格式不正确' });
    return;
  }
  respond(ack, () => fn(parsed.value));
}

function handleVoid<P>(ack: unknown, parsed: Parsed<P>, fn: (value: P) => void): void {
  handle(ack, parsed, (value) => {
    fn(value);
    return null;
  });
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
