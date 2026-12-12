import {createDriverState,driveInput,hazardsOf} from './course-driver.mjs';
// End-to-end smoke test: three socket.io clients create a room, pick roles,
// ready up, start a match, pedal/jump, and expect a win.
//
// Usage: start the server, then `npm run smoke`.
import { io } from 'socket.io-client';

const URL = process.env.SMOKE_URL ?? 'http://127.0.0.1:3001';
const TIMEOUT_MS = 90_000;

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

  // Ask the server for its default course instead of hard-coding an id, so the
  // smoke test keeps working when the course list changes. The server hands out
  // the inflated map (terrain as {from,to} segments), which is exactly what the
  // shared planner reads.
  const list=await (await fetch(URL+'/api/maps')).json();
  const mapId=Array.isArray(list?.maps)&&list.maps[0]?list.maps[0]:'coast-01';
  const map=await (await fetch(URL+'/api/maps/'+mapId)).json();
  const hazards=hazardsOf(map);
  const state=createDriverState();
  let latest = null;
  let finish = null;
  feet.on('game:state', (snapshot) => {
    latest = snapshot;
    if(process.env.SMOKE_TRACE && snapshot.tick%15===0) log('trace',Math.round(snapshot.bike.x),snapshot.bike.angle.toFixed(2),snapshot.bike.jumpStatus,snapshot.bike.jumpCount,snapshot.crashCount,'speed',Math.round(snapshot.bike.speed),'traps',snapshot.bike.hazardHits);
  });
  feet.on('game:finish', (result) => {
    finish = result;
  });

  let seq = 0;
  // The server holds the last press, so inputs are state rather than events.
  // They are still resent periodically: the room clears held inputs on its own
  // transitions (countdown -> racing), and a client that only ever sent changes
  // would never recover the press it thought was already down.
  const held = {pedal:false, leanLeft:false, leanRight:false, jump:false};
  const sentAt = {pedal:0, leanLeft:0, leanRight:0, jump:0};
  const send = (socket, action, pressed, now) => {
    if (held[action] === pressed && now - sentAt[action] < 200) return;
    held[action] = pressed;
    sentAt[action] = now;
    seq += 1;
    socket.emit('game:input', { seq, action, pressed });
  };

  // Same planner the course sweep uses: the smoke test is checking that three
  // clients can drive one bike through the socket layer, not that a crude
  // distance heuristic happens to survive the course.
  let previousAngle = 0;
  let previousMs = 0;
  let lastAt = Date.now();
  const driverTimer = setInterval(() => {
    const now = Date.now();
    const dtMs = Math.min(60, now - lastAt);
    lastAt = now;
    if (!latest) return;
    const seconds = (latest.elapsedMs - previousMs) / 1000;
    if (seconds > 0) {
      const delta = latest.bike.angle - previousAngle;
      state.angularSpeed = Math.atan2(Math.sin(delta), Math.cos(delta)) / seconds;
    }
    previousAngle = latest.bike.angle;
    previousMs = latest.elapsedMs;
    const input = driveInput(map, latest.bike, hazards, state, dtMs);
    send(feet, 'pedal', input.pedal, now);
    send(body, 'leanLeft', input.lean < 0, now);
    send(body, 'leanRight', input.lean > 0, now);
    send(beak, 'jump', input.jump, now);
  }, 16);

  const startedAt = Date.now();
  while (!finish && Date.now() - startedAt < TIMEOUT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  clearInterval(driverTimer);
  const stoppedAt = Date.now();
  send(feet, 'pedal', false, stoppedAt);
  send(body, 'leanLeft', false, stoppedAt);
  send(body, 'leanRight', false, stoppedAt);
  send(beak, 'jump', false, stoppedAt);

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