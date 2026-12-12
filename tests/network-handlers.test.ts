import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { registerHandlers, type HandlerOptions } from '../src/backend/src/network/handlers';

// Tests live at the workspace root, so resolve the server package from the
// backend workspace instead of duplicating it as a root dependency.
const backendRequire = createRequire(new URL('../src/backend/package.json', import.meta.url));
const { Server: IOServer } = backendRequire('socket.io') as {
  Server: new (server: any, options?: any) => any;
};

const session = {
  room: {} as any,
  token: 'session-token',
  playerId: 'player-1',
};

function fakeManager() {
  const calls = {
    create: 0,
    join: 0,
    input: [] as unknown[],
  };
  const manager = {
    create: () => {
      calls.create += 1;
      return session;
    },
    join: () => {
      calls.join += 1;
      return session;
    },
    resume: () => session,
    leave: () => {},
    setRole: () => {},
    setReady: () => {},
    setOutfit: () => {},
    start: () => {},
    rematch: () => {},
    quit: () => {},
    next: () => {},
    selectCourse: () => {},
    input: (_id: string, msg: unknown) => {
      calls.input.push(msg);
    },
    disconnect: () => {},
  };
  return { manager, calls };
}

interface Harness {
  url: string;
  calls: ReturnType<typeof fakeManager>['calls'];
  close: () => Promise<void>;
}

async function startHarness(options: HandlerOptions = {}): Promise<Harness> {
  const http = createServer();
  const io = new IOServer(http, { maxHttpBufferSize: 100_000 });
  const { manager, calls } = fakeManager();
  registerHandlers(io as any, manager as any, options);

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(0, '127.0.0.1', () => resolve());
  });
  const address = http.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${address.port}`,
    calls,
    close: async () => {
      await new Promise<void>((resolve) => io.close(() => resolve()));
      if (http.listening) {
        await new Promise<void>((resolve) => http.close(() => resolve()));
      }
    },
  };
}

async function connect(url: string): Promise<ClientSocket> {
  const socket = createClient(url, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return socket;
}

function emitWithAck(socket: ClientSocket, event: string, ...args: unknown[]): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event} ack`)), 1_000);
    socket.emit(event, ...args, (result: any) => {
      clearTimeout(timer);
      resolve(result);
    });
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('a missing or malformed ack cannot crash the socket handler', async (t) => {
  const harness = await startHarness();
  const socket = await connect(harness.url);
  t.after(async () => {
    socket.close();
    await harness.close();
  });

  // No ack callbacks at all. Before the runtime guard, these threw inside the
  // event handler and took the process down.
  socket.emit('room:create', null);
  socket.emit('room:join', { code: 123, nickname: null });
  socket.emit('room:leave');
  socket.emit('player:role', { role: 'feet' });
  socket.emit('game:course', { courseId: null });
  socket.emit('game:input', null);
  await wait(50);

  const result = await emitWithAck(socket, 'room:create', { nickname: 'still here' });
  assert.equal(result.ok, true);
  assert.equal(harness.calls.create, 1, 'only the valid request should reach the manager');
});

test('room creation and joining are rate limited per socket', async (t) => {
  const harness = await startHarness({
    rateLimits: {
      create: { max: 2, windowMs: 10_000 },
      join: { max: 1, windowMs: 10_000 },
    },
  });
  const socket = await connect(harness.url);
  t.after(async () => {
    socket.close();
    await harness.close();
  });

  const creates = [];
  for (let i = 0; i < 3; i += 1) {
    creates.push(await emitWithAck(socket, 'room:create', { nickname: `p${i}` }));
  }
  assert.deepEqual(creates.map((r) => r.ok), [true, true, false]);
  assert.equal(creates[2].code, 'rate_limited');
  assert.equal(harness.calls.create, 2);

  const firstJoin = await emitWithAck(socket, 'room:join', { code: '123456', nickname: 'p' });
  const secondJoin = await emitWithAck(socket, 'room:join', { code: '123456', nickname: 'p' });
  assert.equal(firstJoin.ok, true);
  assert.equal(secondJoin.code, 'rate_limited');
  assert.equal(harness.calls.join, 1);
});

test('game input has a hard event-frequency ceiling', async (t) => {
  const harness = await startHarness({
    rateLimits: { input: { max: 3, windowMs: 10_000 } },
  });
  const socket = await connect(harness.url);
  t.after(async () => {
    socket.close();
    await harness.close();
  });

  for (let seq = 1; seq <= 6; seq += 1) {
    socket.emit('game:input', { seq, action: 'pedal', pressed: true });
  }
  await wait(50);

  assert.equal(harness.calls.input.length, 3);
});

test('the server refuses connections above the configured cap', async (t) => {
  const harness = await startHarness({ maxConnections: 1 });
  const first = await connect(harness.url);
  t.after(async () => {
    first.close();
    await harness.close();
  });

  const second = createClient(harness.url, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  const error = await new Promise<Error>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for the connection cap')), 1_000);
    second.once('connect', () => {
      clearTimeout(timer);
      reject(new Error('the second client should not connect'));
    });
    second.once('connect_error', (err) => {
      clearTimeout(timer);
      resolve(err);
    });
  });
  second.close();
  assert.match(error.message, /server_busy/);

  first.close();
  await wait(50);
  const third = await connect(harness.url);
  third.close();
});
