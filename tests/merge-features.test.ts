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
