#!/usr/bin/env node
// Role bots for local debugging.
//
// Examples:
//   pnpm bots -- --me feet                 # bots create a room, fill body+beak
//   pnpm bots -- --me beak --room 123456   # join your room, fill feet+body
//   pnpm bots -- --roles feet,body,beak    # three bots, no human
//
// The human host starts manually. If a bot created the room, it is the host and
// starts automatically once all three players are ready.
import { io } from 'socket.io-client';
import { balanceInput, jumpTargets, shouldPedal } from './course-driver.mjs';

const ALL_ROLES = ['feet', 'body', 'beak'];
const ROLE_LABEL = { feet: '脚', body: '身体', beak: '嘴' };

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  printHelp();
  process.exit(0);
}

const url = (
  args.url ??
  process.env.BOT_URL ??
  process.env.BACKEND_URL ??
  `http://127.0.0.1:${process.env.BACKEND_PORT ?? process.env.PORT ?? 3001}`
).replace(/\/+$/, '');
const devBase = (
  args.dev ??
  process.env.BOT_WEB_URL ??
  `http://localhost:${process.env.FRONTEND_PORT ?? 5173}`
).replace(/\/+$/, '');
const humanRole = args.me ?? null;
const explicitRoles = args.roles ? parseRoles(args.roles) : null;
const botRoles = explicitRoles ?? (humanRole ? ALL_ROLES.filter((r) => r !== humanRole) : [...ALL_ROLES]);
const useAutoStart = !args['no-start'];

if (humanRole && !ALL_ROLES.includes(humanRole)) {
  die(`--me 必须是 ${ALL_ROLES.join(' / ')} 之一`);
}
if (botRoles.length === 0) die('至少需要一个 bot 角色');
if (new Set(botRoles).size !== botRoles.length) die('--roles 有重复角色');
if (humanRole && botRoles.includes(humanRole)) {
  die(`--me ${humanRole} 与 --roles 冲突：bot 不能占用你要调试的角色`);
}
if (args.room && !/^\d{6}$/.test(args.room)) die('--room 必须是 6 位数字房间码');

const suffix = String(Math.floor(Math.random() * 9000) + 1000);
const bots = [];
const timers = [];
let roomCode = args.room ?? '';
let latestRoom = null;
let latest = null;
let botHost = null;
let autoStarted = false;
let matchLogged = false;
let prevAngle = 0;
let prevTime = 0;
let angularSpeed = 0;
let lastJumpAt = 0;
let closing = false;

try {
  log(`backend ${url}`);
  const map = await fetchJson(`${url}/api/maps/${await defaultMapId(url)}`);
  const targets = jumpTargets(map);

  for (const role of botRoles) {
    const socket = await connect();
    const nickname = `${args.nickname ?? 'Bot'}${ROLE_LABEL[role]}${suffix}`;
    const info = roomCode
      ? await ack(socket, 'room:join', { code: roomCode, nickname })
      : await ack(socket, 'room:create', { nickname });
    roomCode = info.room.code;
    bots.push({ socket, role, info, seq: 0 });
    log(`bot ${ROLE_LABEL[role]} joined as ${nickname}`);
  }

  for (const bot of bots) {
    await ack(bot.socket, 'player:role', { role: bot.role });
  }
  for (const bot of bots) {
    await ack(bot.socket, 'player:ready', { ready: true });
  }

  latestRoom = bots[0].info.room;
  botHost = bots.find((bot) => bot.info.playerId === latestRoom.hostId) ?? null;

  log(`room ${roomCode}`);
  log(`bots: ${botRoles.map((r) => ROLE_LABEL[r]).join(' / ')}`);
  if (humanRole) log(`left for you: ${ROLE_LABEL[humanRole]}`);
  const devUp = await isUp(devBase);
  log(
    `dev  ${devBase}/?room=${roomCode}` +
      (devUp ? '' : '  (未检测到 5173：请先在另一个终端运行 pnpm dev:web)'),
  );
  log(`prod ${url}/?room=${roomCode}  (需先 pnpm build && pnpm start)`);
  if (botHost && useAutoStart) log('bot is host; will auto-start when all three are ready');
  if (humanRole && botHost === null) log('you are host; start the match when ready');

  const stateSocket = bots[0].socket;
  stateSocket.on('game:state', (snapshot) => {
    if (!latest || snapshot.matchId !== latest.matchId) {
      prevAngle = snapshot.bike.angle;
      prevTime = snapshot.elapsedMs;
      angularSpeed = 0;
    } else {
      const seconds = (snapshot.elapsedMs - prevTime) / 1000;
      if (seconds > 0) {
        const delta = Math.atan2(
          Math.sin(snapshot.bike.angle - prevAngle),
          Math.cos(snapshot.bike.angle - prevAngle),
        );
        angularSpeed = delta / seconds;
      }
      prevAngle = snapshot.bike.angle;
      prevTime = snapshot.elapsedMs;
    }
    latest = snapshot;

    if (snapshot.phase === 'playing' && !matchLogged) {
      matchLogged = true;
      log('match started');
    }
  });

  stateSocket.on('game:finish', (finish) => {
    // Allow the bot host to start the next match after a rematch.
    autoStarted = false;
    log(
      `finish ${finish.result} / ${finish.reason} · ${(finish.elapsedMs / 1000).toFixed(1)}s · ` +
        `${Math.round(finish.progress * 100)}% · crashes=${finish.crashCount}`,
    );
    log('bots stay connected for the next match; Ctrl+C to stop');
  });

  for (const bot of bots) {
    bot.socket.on('disconnect', (reason) => {
      log(`bot ${ROLE_LABEL[bot.role]} disconnected: ${reason}`);
      process.exitCode = 1;
      cleanup();
      process.exit(1);
    });
  }
  // Every client receives the same room:update; listen on one socket so the
  // auto-start check cannot race with itself.
  stateSocket.on('room:update', (room) => {
    void handleRoom(stateSocket, room);
  });

  const feetBot = bots.find((bot) => bot.role === 'feet');
  const bodyBot = bots.find((bot) => bot.role === 'body');
  const beakBot = bots.find((bot) => bot.role === 'beak');

  if (feetBot) {
    timers.push(
      setInterval(() => {
        send(feetBot, 'pedal', latest ? shouldPedal(map, latest.bike) : false);
      }, 80),
    );
  }

  if (bodyBot) {
    timers.push(
      setInterval(() => {
        if (!latest) return;
        const lean = balanceInput(latest.bike, angularSpeed);
        send(bodyBot, 'leanLeft', lean < 0);
        send(bodyBot, 'leanRight', lean > 0);
      }, 50),
    );
  }

  if (beakBot) {
    timers.push(
      setInterval(() => {
        if (!latest || !latest.bike.canJump) return;
        if (Date.now() - lastJumpAt < 700) return;
        const x = latest.bike.x;
        if (targets.some((target) => x > target && x < target + 45)) {
          lastJumpAt = Date.now();
          send(beakBot, 'jump', true);
          setTimeout(() => send(beakBot, 'jump', false), 80);
        }
      }, 30),
    );
  }

  async function handleRoom(bot, room) {
    latestRoom = room;
    if (room.code !== roomCode) return;

    botHost = bots.find((candidate) => candidate.info.playerId === room.hostId) ?? null;

    if (room.phase === 'lobby') {
      matchLogged = false;
      for (const candidate of bots) {
        const player = room.players.find((p) => p.id === candidate.info.playerId);
        if (player && player.role && !player.ready) {
          try {
            await ack(candidate.socket, 'player:ready', { ready: true });
          } catch (err) {
            log(`re-ready failed: ${err.message}`);
          }
        }
      }

      if (useAutoStart && botHost && !autoStarted) {
        const allReady =
          room.players.length === 3 &&
          room.players.every((p) => p.connected && p.role && p.ready);
        if (allReady) {
          autoStarted = true;
          try {
            await ack(botHost.socket, 'game:start');
            log('bot host started the match');
          } catch (err) {
            autoStarted = false;
            log(`auto-start failed: ${err.message}`);
          }
        }
      }
    }
  }

  const stop = () => {
    cleanup();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  // Join/role/ready updates happened before we subscribed. Ask for one fresh
  // room:update so the auto-start check sees the complete roster.
  await ack(bots[0].socket, 'player:ready', { ready: true });

  // Keep the process alive for repeated matches.
  await new Promise(() => {});
} catch (err) {
  console.error('[bots] error:', err instanceof Error ? err.message : err);
  cleanup();
  process.exit(1);
}

function send(bot, action, pressed) {
  bot.seq += 1;
  bot.socket.emit('game:input', { seq: bot.seq, action, pressed });
}

function cleanup() {
  if (closing) return;
  closing = true;
  for (const timer of timers) clearInterval(timer);
  for (const bot of bots) bot.socket.disconnect();
}

function connect() {
  return new Promise((resolve, reject) => {
    const socket = io(url, { transports: ['websocket'], reconnection: false });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error(`连接 ${url} 超时`));
    }, 8000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(new Error(`连接 ${url} 失败: ${err.message}`));
    });
  });
}

function ack(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} 超时`)), 5000);
    const done = (res) => {
      clearTimeout(timer);
      if (res.ok) resolve(res.data);
      else reject(new Error(`${event}: ${res.code} ${res.message}`));
    };
    if (payload === undefined) socket.emit(event, done);
    else socket.emit(event, payload, done);
  });
}

/**
 * Ask the server which courses it has instead of hard-coding one. The bots only
 * need a map to plan jumps on, and the default course id has changed before.
 */
async function defaultMapId(target) {
  const list = await fetchJson(`${target}/api/maps`);
  const ids = Array.isArray(list?.maps) ? list.maps : [];
  if (!ids.length) throw new Error('服务端没有可用的赛道');
  return ids[0];
}

async function fetchJson(target) {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const res = await fetch(target, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
      if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  const cause =
    lastError && typeof lastError === 'object' && 'cause' in lastError
      ? lastError.cause?.message ?? lastError.message
      : String(lastError);
  throw new Error(
    `无法访问 ${target}（${cause}）。请确认后端已启动并监听该端口；` +
      '如果端口不是 3001，用 --url http://127.0.0.1:<端口> 指定。',
  );
}

async function isUp(target) {
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') continue;
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq >= 0) {
      out[token.slice(2, eq)] = token.slice(eq + 1);
      continue;
    }
    const key = token.slice(2);
    if (key === 'help' || key === 'no-start') {
      out[key] = true;
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`--${key} 缺少参数`);
    }
    out[key] = value;
    i += 1;
  }
  return out;
}

function parseRoles(raw) {
  return raw
    .split(',')
    .map((role) => role.trim())
    .filter(Boolean);
}

function log(...args) {
  console.log('[bots]', ...args);
}

function die(message) {
  console.error('[bots]', message);
  printHelp();
  process.exit(1);
}

function printHelp() {
  console.log(`
用法:
  pnpm bots -- --me <feet|body|beak> [--room 123456] [--url URL]
  pnpm bots -- --roles feet,body,beak [--no-start]

参数:
  --me <role>      你要亲自调试的角色；bot 自动补另外两个
  --roles <list>   显式指定 bot 角色，逗号分隔
  --room <code>    加入已有房间；不填则由 bot 创建房间
  --url <url>      后端地址，默认 http://127.0.0.1:3001
  --dev <url>      开发页面地址，默认 http://localhost:5173
  --nickname <s>   bot 昵称前缀，默认 Bot
  --no-start       即使 bot 是房主也不自动开始
  --help           显示本帮助

示例:
  pnpm bots -- --me feet
  pnpm bots -- --me body --room 123456
  pnpm bots -- --roles feet,beak
`);
}