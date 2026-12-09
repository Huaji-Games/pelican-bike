import net from 'node:net';
import { Game } from './game';

const MAX_CONNECTIONS = 24;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const FRAME_MS = 1000 / 15;

const ENTER_SCREEN = '\x1b[?1049h\x1b[?25l\x1b[2J\x1b[H';
const LEAVE_SCREEN = '\x1b[0m\x1b[?25h\x1b[?1049l';

export interface TuiServerOptions {
  port: number;
  host: string;
}

export interface TuiServer {
  server: net.Server;
  close: () => void;
}

export function startTuiServer({ port, host }: TuiServerOptions): TuiServer {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => handleConnection(socket, sockets));

  server.listen(port, host, () => {
    console.log(`[tui] listening on ${host}:${port}`);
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
      server.close();
    },
  };
}

function handleConnection(socket: net.Socket, sockets: Set<net.Socket>): void {
  if (sockets.size >= MAX_CONNECTIONS) {
    socket.end('Server is full, please try again later.\r\n');
    return;
  }

  sockets.add(socket);
  socket.setNoDelay(true);

  // Ask the client for character-at-a-time input and no local echo.
  socket.write(Buffer.from([255, 251, 1, 255, 251, 3])); // IAC WILL ECHO, IAC WILL SGA
  socket.write(ENTER_SCREEN);

  const game = new Game();
  let previous: string[] = [];
  let lastInput = Date.now();
  let lastTick = performance.now();
  let closed = false;
  let timer: NodeJS.Timeout | undefined;

  const paint = (): void => {
    if (closed) return;
    const lines = game.render();
    let output = '';
    for (let row = 0; row < lines.length; row += 1) {
      const line = lines[row]!.replace(/\s+$/, '');
      if (line === previous[row]) continue;
      previous[row] = line;
      output += `\x1b[${row + 1};1H${line}\x1b[K`;
    }
    if (output) socket.write(output);
  };

  const cleanup = (): void => {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    sockets.delete(socket);
  };

  const quit = (): void => {
    if (closed) return;
    cleanup();
    socket.end(`${LEAVE_SCREEN}Thanks for riding!\r\n`);
  };

  timer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    game.tick(dt);
    paint();
    if (Date.now() - lastInput > IDLE_TIMEOUT_MS) quit();
  }, FRAME_MS);

  socket.on('data', (chunk) => {
    lastInput = Date.now();
    const text = stripTelnet(chunk).toString('latin1');
    // Arrow up in normal and application cursor mode.
    for (const key of text.replace(/\x1b\[A|\x1bOA/g, ' ')) {
      if (key === 'q' || key === 'Q' || key === '\x03') {
        quit();
        return;
      }
      if (key === 'r' || key === 'R') {
        game.press('restart');
        continue;
      }
      if (
        key === ' ' ||
        key === 'w' ||
        key === 'W' ||
        key === 'k' ||
        key === 'K' ||
        key === '\r' ||
        key === '\n'
      ) {
        game.press('jump');
      }
    }
  });

  socket.on('error', cleanup);
  socket.on('close', cleanup);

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
