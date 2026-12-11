import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { Simulation } from '../src/backend/src/game/simulation';
import { createMatchStats, recordMatchStats, pickHighlight } from '../src/frontend/src/lib/game/highlights';
import { Game, COLS, ROWS } from '../src/tui/src/game';
import { displayWidth } from '../src/tui/src/screen';
import { startTuiServer } from '../src/tui/src/telnet';

test('result stats use authoritative jumpCount even when the beak pulse is not sampled', () => {
  const sim = new Simulation({ id: 'stats', name: 'stats', spawn: { x: 100, y: 420 }, finishX: 6000,
    terrain: [{ from: { x: 0, y: 420 }, to: { x: 7000, y: 420 } }], obstacles: [], checkpoints: [100] });
  try {
    const snapshot = sim.snapshot('m', 0, 'playing');
    snapshot.bike.jumpCount = 4; snapshot.bike.speed = 500;
    snapshot.activity = { feet: true, body: 0, beak: false };
    const stats = createMatchStats(); recordMatchStats(stats, snapshot);
    assert.equal(stats.jumps, 4);
    assert.equal(stats.maxSpeedKmh, 45);
    const highlight = pickHighlight(stats, { matchId: 'm', result: 'win', reason: 'finish', elapsedMs: 50000, progress: 1, crashCount: 0 });
    assert.equal(highlight?.tag, '零失误', 'must not incorrectly claim no jumps');
  } finally { sim.dispose(); }
});

test('the telnet room accepts a second rider and frees the slot when one leaves', async () => {
  const tui = startTuiServer({ port: 0, host: '127.0.0.1', lang: 'en' });
  await once(tui.server, 'listening');
  const address = tui.server.address();
  assert.ok(address && typeof address !== 'string');

  interface Client {
    socket: net.Socket;
    read: () => string;
  }
  const open = async (): Promise<Client> => {
    const socket = net.connect(address.port, '127.0.0.1');
    let data = '';
    socket.setEncoding('latin1');
    socket.on('data', (chunk) => { data += chunk; });
    socket.on('error', () => undefined);
    await once(socket, 'connect');
    return { socket, read: () => data };
  };
  const waitFor = async (client: Client, needle: string, ms = 4000): Promise<void> => {
    const deadline = Date.now() + ms;
    while (!client.read().includes(needle)) {
      if (Date.now() > deadline) throw new Error(`socket never received ${needle}`);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  };

  const a = await open();
  const b = await open();
  try {
    await waitFor(a, "PELICAN'T RIDE");
    await waitFor(b, "PELICAN'T RIDE");
    a.socket.write(' ');
    b.socket.write(' ');
    await waitFor(a, 'SURGE');
    await waitFor(b, 'SURGE');
    await waitFor(b, 'RIDERS', 3000);

    // The survivor keeps receiving frames after the first rider drops.
    const before = b.read().length;
    a.socket.destroy();
    const deadline = Date.now() + 3000;
    while (b.read().length === before && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.ok(b.read().length > before, 'the surviving rider must keep receiving frames');

    // A third rider can still join, proving the slot was released.
    const c = await open();
    try {
      await waitFor(c, "PELICAN'T RIDE");
    } finally {
      c.socket.destroy();
    }
  } finally {
    a.socket.destroy();
    b.socket.destroy();
    const closed = once(tui.server, 'close');
    tui.close();
    await closed;
  }
});

test('the terminal runner starts, jumps, and restarts with an 80 by 24 frame', () => {
  const game = new Game(1, { lang: 'en' });
  assert.match(game.render().join('\n'), /PRESS SPACE TO START/);
  game.press('jump'); game.tick(.1);
  assert.doesNotMatch(game.render().join('\n'), /PRESS SPACE TO START/);
  const standing = game.render().join('\n'); game.press('jump'); game.tick(.1);
  assert.notEqual(game.render().join('\n'), standing);
  game.press('restart'); const frame = game.render();
  assert.equal(frame.length, ROWS); assert.ok(frame.every(row => displayWidth(row) === COLS));
  assert.match(frame[0]!, /SCORE 000000/);
  assert.doesNotMatch(frame.join('\n'), /SINGLE PLAYER/);
});

test('telnet clients receive the game screen and can quit cleanly', async () => {
  const tui = startTuiServer({ port: 0, host: '127.0.0.1', lang: 'en' });
  await once(tui.server, 'listening');
  const address = tui.server.address(); assert.ok(address && typeof address !== 'string');
  const socket = net.connect(address.port, '127.0.0.1');
  try {
    let received = '';
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => { socket.destroy(); reject(new Error('No terminal frame')); }, 3000);
      socket.on('error', reject);
      socket.on('data', data => { received += data.toString('latin1'); if (received.includes('PRESS SPACE TO START')) { clearTimeout(timeout); resolve(); } });
    });
    assert.doesNotMatch(received, /SINGLE PLAYER/);
    const ended = once(socket, 'end'); socket.write('q'); await ended;
    assert.match(received, /Thanks for riding!/);
  } finally {
    socket.destroy(); const closed = once(tui.server, 'close'); tui.close(); await closed;
  }
});
