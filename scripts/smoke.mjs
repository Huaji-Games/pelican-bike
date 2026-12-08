// End-to-end smoke test: three socket.io clients create a room, pick roles,
// ready up, start a match, pedal/jump, and expect a win.
//
// Usage: start the server, then `pnpm smoke`.
import { io } from 'socket.io-client';

const URL =
  process.env.SMOKE_URL ??
  process.env.BACKEND_URL ??
  `http://127.0.0.1:${process.env.PORT ?? 3001}`;
const TIMEOUT_MS = 35_000;

const log = (...args) => console.log('[smoke]', ...args);

function connect() {
  return new Promise((resolve, reject) => {
    const socket = io(URL, { transports: ['websocket'], reconnection: false });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}

function ack(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timed out`)), 5000);
    const done = (res) => {
      clearTimeout(timer);
      if (res.ok) resolve(res.data);
      else reject(new Error(`${event}: ${res.code} ${res.message}`));
    };
    if (payload === undefined) socket.emit(event, done);
    else socket.emit(event, payload, done);
  });
}

const sockets = await Promise.all([connect(), connect(), connect()]);
const [feet, body, beak] = sockets;
const suffix = Math.floor(Math.random() * 9000 + 1000);

try {
  const created = await ack(feet, 'room:create', { nickname: `脚${suffix}` });
  const roomCode = created.room.code;
  await ack(body, 'room:join', { code: roomCode, nickname: `身${suffix}` });
  await ack(beak, 'room:join', { code: roomCode, nickname: `嘴${suffix}` });
  log('room', roomCode);

  await ack(feet, 'player:role', { role: 'feet' });
  await ack(body, 'player:role', { role: 'body' });
  await ack(beak, 'player:role', { role: 'beak' });
  await ack(feet, 'player:ready', { ready: true });
  await ack(body, 'player:ready', { ready: true });
  await ack(beak, 'player:ready', { ready: true });

  await ack(feet, 'game:start');
  log('match started');

  let latest = null;
  let finish = null;
  feet.on('game:state', (snapshot) => {
    latest = snapshot;
  });
  feet.on('game:finish', (result) => {
    finish = result;
  });

  let seq = 0;
  const send = (socket, action, pressed) => {
    seq += 1;
    socket.emit('game:input', { seq, action, pressed });
  };

  const pedalTimer = setInterval(() => send(feet, 'pedal', true), 80);
  let lastJumpAt = 0;
  const jumpTimer = setInterval(() => {
    if (!latest?.bike.canJump) return;
    if (Date.now() - lastJumpAt < 1200) return;
    const x = latest.bike.x;
    if ((x > 1400 && x < 1490) || (x > 3100 && x < 3190)) {
      lastJumpAt = Date.now();
      send(beak, 'jump', true);
      setTimeout(() => send(beak, 'jump', false), 80);
    }
  }, 30);

  const startedAt = Date.now();
  while (!finish && Date.now() - startedAt < TIMEOUT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  clearInterval(pedalTimer);
  clearInterval(jumpTimer);
  send(feet, 'pedal', false);

  if (!finish) {
    log('FAIL: no finish event within', TIMEOUT_MS, 'ms');
    process.exitCode = 1;
  } else {
    log('finish', finish.result, finish.reason);
    log(
      'stats',
      `${(finish.elapsedMs / 1000).toFixed(1)}s`,
      `${Math.round(finish.progress * 100)}%`,
      'crashes=' + finish.crashCount,
    );
    if (finish.result !== 'win') process.exitCode = 1;
  }
} catch (err) {
  console.error('[smoke] error', err);
  process.exitCode = 1;
} finally {
  for (const socket of sockets) socket.disconnect();
}