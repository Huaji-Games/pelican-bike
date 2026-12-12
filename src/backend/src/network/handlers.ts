import type { Server, Socket } from 'socket.io';
import type {
  Ack,
  ClientToServerEvents,
  InterServerEvents,
  InputAction,
  ServerToClientEvents,
  SocketData,
} from '@pelicant/shared';
import type { RoomManager } from '../rooms/manager';
import { RoomError } from '../rooms/errors';

type IO = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const ACTIONS: InputAction[] = ['pedal', 'leanLeft', 'leanRight', 'jump'];

export function registerHandlers(io: IO, manager: RoomManager): void {
  io.on('connection', (socket: GameSocket) => {
    socket.on('room:create', (payload, ack) => {
      respond(ack, () => manager.create(socket, payload.nickname));
    });

    socket.on('room:join', (payload, ack) => {
      respond(ack, () => manager.join(socket, payload.code, payload.nickname));
    });

    socket.on('session:resume', (payload, ack) => {
      respond(ack, () => manager.resume(socket, payload.token));
    });

    socket.on('room:leave', (ack) => {
      respond(ack, () => {
        manager.leave(socket.id);
        return { ok: true as const };
      });
    });

    socket.on('player:role', (payload, ack) => {
      respondVoid(ack, () => manager.setRole(socket.id, payload.role));
    });

    socket.on('player:ready', (payload, ack) => {
      respondVoid(ack, () => manager.setReady(socket.id, payload.ready));
    });

    socket.on('player:outfit', (payload, ack) => {
      respondVoid(ack, () => manager.setOutfit(socket.id, payload ?? {}));
    });

    socket.on('game:start', (ack) => {
      respondVoid(ack, () => manager.start(socket.id));
    });

    socket.on('game:rematch', (ack) => {
      respondVoid(ack, () => manager.rematch(socket.id));
    });

    socket.on('game:quit', (ack) => {
      respondVoid(ack, () => manager.quit(socket.id));
    });

    socket.on('game:next', (ack) => {
      respondVoid(ack, () => manager.next(socket.id));
    });

    socket.on('game:course', (payload, ack) => {
      respondVoid(ack, () => manager.selectCourse(socket.id, payload.courseId));
    });

    socket.on('game:input', (msg) => {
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

function respond<T>(ack: Ack<T>, fn: () => T): void {
  try {
    ack({ ok: true, data: fn() });
  } catch (err) {
    ackFailure(ack, err);
  }
}

function respondVoid(ack: Ack<null>, fn: () => void): void {
  try {
    fn();
    ack({ ok: true, data: null });
  } catch (err) {
    ackFailure(ack, err);
  }
}

function ackFailure<T>(ack: Ack<T>, err: unknown): void {
  if (err instanceof RoomError) {
    ack({ ok: false, code: err.code, message: err.message });
    return;
  }
  console.error('unhandled socket error', err);
  ack({ ok: false, code: 'internal', message: '服务器内部错误' });
}