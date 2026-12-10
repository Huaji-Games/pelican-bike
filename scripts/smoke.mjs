import {jumpTargets,shouldPedal,balanceInput} from './course-driver.mjs';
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
  // smoke test keeps working when the course list changes.
  const list=await (await fetch(URL+'/api/maps')).json();
  const mapId=Array.isArray(list?.maps)&&list.maps[0]?list.maps[0]:'coast-01';
  const map=await (await fetch(URL+'/api/maps/'+mapId)).json();
  const targets=jumpTargets(map);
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
  const send = (socket, action, pressed) => {
    seq += 1;
    socket.emit('game:input', { seq, action, pressed });
  };

  const pedalTimer = setInterval(() => send(feet, 'pedal', !latest || shouldPedal(map,latest.bike)), 80);
  let lastJumpAt = 0;
  let previousAngle = 0;
  let previousTime = 0;
  let angularSpeed = 0;
  feet.on('game:state', state => {
    const seconds = (state.elapsedMs - previousTime)/1000;
    if(seconds>0) angularSpeed = Math.atan2(Math.sin(state.bike.angle-previousAngle),Math.cos(state.bike.angle-previousAngle))/seconds;
    previousAngle=state.bike.angle; previousTime=state.elapsedMs;
  });
  const jumpTimer = setInterval(() => {
    if (!latest) return;
    const lean=balanceInput(latest.bike,angularSpeed);
    send(body,'leanLeft',lean<0);
    send(body,'leanRight',lean>0);
    if (!latest.bike.canJump) return;
    if (Date.now() - lastJumpAt < 700) return;
    const x = latest.bike.x;
    if (targets.some(target=>x>target&&x<target+45)) {
      log('try jump',x,latest.bike.angle);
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