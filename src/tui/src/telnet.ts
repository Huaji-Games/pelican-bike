import net from 'node:net';
import { Game, ROWS, type PeerSnapshot } from './game';
import type { Lang } from './i18n';

const MAX_CONNECTIONS = 24;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
// 15 fps keeps telnet bandwidth sane while still feeling alive. The simulation
// is time-based, so a slow client never changes physics.
const FRAME_MS = 1000 / 15;

// Disable line wrap: every row is exactly 80 cells and gets rewritten in place.
const ENTER_SCREEN = '\x1b[?1049h\x1b[?7l\x1b[?25l\x1b[2J\x1b[H';
const LEAVE_SCREEN = '\x1b[0m\x1b[?7h\x1b[?25h\x1b[?1049l';

export interface TuiServerOptions {
  port: number;
  host: string;
  /** Default UI language; individual players can toggle it with L. */
  lang?: Lang;
}

export interface TuiServer {
  server: net.Server;
  close: () => void;
}

interface Rider {
  id: string;
  label: string;
  game: Game;
}

export function startTuiServer({ port, host, lang = 'zh' }: TuiServerOptions): TuiServer {
  const sockets = new Set<net.Socket>();
  const riders = new Map<net.Socket, Rider>();
  const worldSeed = (Date.now() ^ Math.imul(process.pid, 0x9e3779b1)) >>> 0;
  let nextRider = 0;
  const accept = (socket: net.Socket): void => {
    nextRider += 1;
    handleConnection(socket, sockets, riders, lang, worldSeed, nextRider);
  };
  const server = net.createServer(accept);
  const extraServers: net.Server[] = [];

  server.listen(port, host, () => {
    console.log(`[tui] listening on ${host}:${port}`);
    const bound = server.address();
    const boundPort = typeof bound === 'object' && bound ? bound.port : port;
    // Binding 0.0.0.0 (or 127.0.0.1) is IPv4-only. Some clients resolve
    // `localhost` to ::1 and get connection refused, which looks like "the
    // second player can't join". Add a matching IPv6 socket on the same port,
    // but never fail startup when this host has IPv6 disabled.
    const companion =
      host === '0.0.0.0'
        ? { host: '::', ipv6Only: true, label: '[::]' }
        : host === '127.0.0.1'
          ? { host: '::1', ipv6Only: false, label: '[::1]' }
          : null;
    if (companion) {
      const extra = net.createServer(accept);
      extra.on('error', (error: NodeJS.ErrnoException) => {
        if (error.code !== 'EADDRNOTAVAIL' && error.code !== 'EAFNOSUPPORT') {
          console.log(`[tui] ${companion.label} listener unavailable: ${error.message}`);
        }
      });
      extra.listen(
        {
          port: boundPort,
          host: companion.host,
          ...(companion.ipv6Only ? { ipv6Only: true } : {}),
        },
        () => {
          console.log(`[tui] listening on ${companion.label}:${boundPort}`);
        },
      );
      extraServers.push(extra);
    }
  });

  return {
    server,
    close() {
      for (const socket of sockets) {
        try {
          socket.write(LEAVE_SCREEN);
          socket.end();
        } catch {
          // Socket already gone; nothing to clean up.
        }
      }
      sockets.clear();
      riders.clear();
      server.close();
      for (const extra of extraServers) extra.close();
    },
  };
}

function handleConnection(
  socket: net.Socket,
  sockets: Set<net.Socket>,
  riders: Map<net.Socket, Rider>,
  lang: Lang,
  worldSeed: number,
  riderNumber: number,
): void {
  if (sockets.size >= MAX_CONNECTIONS) {
    socket.end('Server is full, please try again later.\r\n');
    return;
  }

  sockets.add(socket);
  socket.setNoDelay(true);
  // Reap half-open peers instead of holding their slot forever.
  socket.setKeepAlive(true, 20_000);

  // Ask the client for character-at-a-time input and no local echo.
  socket.write(Buffer.from([255, 251, 1, 255, 251, 3])); // IAC WILL ECHO, IAC WILL SGA
  socket.write(ENTER_SCREEN);

  const rider: Rider = {
    id: `r${riderNumber}`,
    label: `P${riderNumber}`,
    game: new Game(worldSeed, { lang, sharedSeed: true }),
  };
  riders.set(socket, rider);
  const game = rider.game;
  console.log(`[tui] ${rider.label} joined (${riders.size} riding)`);
  let previous: string[] = [];
  let lastInput = Date.now();
  let lastTick = performance.now();
  let closed = false;
  let timer: NodeJS.Timeout | undefined;

  const paint = (): void => {
    if (closed) return;
    const lines = game.colourEnabled ? game.renderAnsi() : game.render();
    let output = '';
    for (let row = 0; row < lines.length; row += 1) {
      if (lines[row] === previous[row]) continue;
      previous[row] = lines[row]!;
      // Full-width rows, wrap disabled: no erase-to-end needed and no risk of
      // eating the last column after the cursor clamps at 80.
      output += `\x1b[${row + 1};1H${lines[row]}`;
    }
    if (output) socket.write(output);
  };

  const cleanup = (): void => {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    sockets.delete(socket);
    riders.delete(socket);
    console.log(`[tui] rider left (${riders.size} riding)`);
  };

  const quit = (): void => {
    if (closed) return;
    cleanup();
    const bye = game.language === 'zh' ? '感谢骑行！' : 'Thanks for riding!';
    socket.end(`${LEAVE_SCREEN}${bye}\r\n`);
  };

  timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    const peers: PeerSnapshot[] = [];
    for (const [otherSocket, other] of riders) {
      if (otherSocket === socket) continue;
      const live = other.game.riderState();
      if (live.phase !== 'running') continue;
      peers.push({ id: other.id, label: other.label, ...live });
    }
    game.setPeers(peers);
    game.tick(dt);
    paint();
    if (Date.now() - lastInput > IDLE_TIMEOUT_MS) quit();
  }, FRAME_MS);

  socket.on('data', (chunk) => {
    lastInput = Date.now();
    const text = stripTelnet(chunk)
      .toString('latin1')
      // Map cursor keys to the same letters before the character loop.
      .replace(/\x1b\[A|\x1bOA|\x1b\[1A|\x1b\[1;[25]A/g, 'w')
      .replace(/\x1b\[B|\x1bOB|\x1b\[1B|\x1b\[2B|\x1b\[1;[25]B/g, 's')
      .replace(/\x1b\[C|\x1bOC|\x1b\[1C|\x1b\[1;[25]C/g, 'd')
      .replace(/\x1b\[D|\x1bOD|\x1b\[1D|\x1b\[1;[25]D/g, 'a');

    for (const key of text) {
      if (key === 'q' || key === 'Q' || key === '\x03') {
        quit();
        return;
      }
      if (key === 'r' || key === 'R') {
        game.press('restart');
        continue;
      }
      if (key === 'c' || key === 'C') {
        game.press('color');
        // Force a full repaint after switching between plain and ANSI frames.
        previous = [];
        continue;
      }
      if (key === 'l' || key === 'L') {
        game.press('language');
        // Wide glyphs change cell boundaries, so repaint the whole grid.
        previous = [];
        continue;
      }
      if (key === 'm' || key === 'M') {
        game.press('mode');
        previous = [];
        continue;
      }
      if (key === '1') {
        game.press('choose1');
        continue;
      }
      if (key === '2') {
        game.press('choose2');
        continue;
      }
      if (key === '3') {
        game.press('choose3');
        continue;
      }
      if (
        key === ' ' ||
        key === 'w' ||
        key === 'W' ||
        key === '\r' ||
        key === '\n'
      ) {
        game.press('jump');
        continue;
      }
      if (key === 'd' || key === 'D') {
        game.press('boost');
        continue;
      }
      if (key === 's' || key === 'S') {
        game.press('tuck');
      }
      if (key === 'a' || key === 'A') {
        game.press('brake');
      }
    }
  });

  socket.on('error', cleanup);
  socket.on('close', cleanup);

  // A first full frame so the screen is never blank while waiting for a tick.
  previous = new Array<string>(ROWS).fill('');
  paint();
}

/** Drop telnet IAC negotiation so it never leaks into the game input. */
function stripTelnet(data: Buffer): Buffer {
  const out: number[] = [];
  for (let i = 0; i < data.length; i += 1) {
    const byte = data[i]!;
    if (byte !== 0xff) {
      out.push(byte);
      continue;
    }
    if (i + 1 >= data.length) break;
    const command = data[i + 1]!;
    if (command === 0xff) {
      out.push(0xff);
      i += 1;
      continue;
    }
    if (command >= 251 && command <= 254) {
      // WILL/WONT/DO/DONT + option byte.
      i += 2;
      continue;
    }
    if (command === 250) {
      // Subnegotiation: skip until IAC SE.
      i += 2;
      while (i < data.length - 1 && !(data[i] === 0xff && data[i + 1] === 240)) i += 1;
      i += 1;
      continue;
    }
    // Remaining two-byte commands.
    i += 1;
  }
  return Buffer.from(out);
}
