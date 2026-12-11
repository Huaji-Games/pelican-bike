import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, COLS, ROWS } from '../src/tui/src/game';

const stripAnsi = (line: string): string => line.replace(/\x1b\[[0-9;]*m/g, '');

test('the terminal ride paints an 80 by 24 frame in plain and colour modes', () => {
  const game = new Game(1);
  const plain = game.render();
  assert.equal(plain.length, ROWS);
  for (const row of plain) assert.equal(row.length, COLS);
  assert.match(plain[0]!, /SCORE 000000/);

  const ansi = game.renderAnsi();
  assert.equal(ansi.length, ROWS);
  assert.ok(ansi.some((row) => row.includes('\x1b[')), 'colour frames should carry SGR codes');
  assert.deepEqual(ansi.map(stripAnsi), plain, 'colour must not change the visible grid');

  const screen = plain.join('\n');
  assert.match(screen, /PELICAN'T RIDE/);
  assert.match(screen, /SINGLE PLAYER/);
  assert.match(screen, /PRESS SPACE TO START/);
});

test('a calm ride advances, jumps upward and lands again', () => {
  const game = new Game(2, { calm: true });
  game.press('jump');
  for (let i = 0; i < 10; i += 1) game.tick(1 / 60);

  const before = game.state();
  assert.equal(before.phase, 'running');
  assert.equal(before.airborne, false);

  game.press('jump');
  game.tick(0.05);
  const airborne = game.state();
  assert.equal(airborne.airborne, true);
  assert.ok(airborne.y < before.y, 'row numbers shrink while the bike rises');

  let guard = 0;
  while (game.state().airborne && guard < 300) {
    game.tick(1 / 60);
    guard += 1;
  }
  const landed = game.state();
  assert.equal(landed.airborne, false);
  assert.ok(landed.distance >= before.distance);
});

test('a relic gate freezes the ride and the chosen relic sticks', () => {
  const game = new Game(3, { calm: true });
  game.press('jump');

  let guard = 0;
  while (game.state().phase === 'running' && guard < 60 * 120) {
    game.tick(1 / 60);
    guard += 1;
  }

  const gate = game.state();
  assert.equal(gate.phase, 'blessing');
  assert.equal(gate.offers.length, 3);

  game.press('choose1');
  const after = game.state();
  assert.equal(after.phase, 'running');
  assert.equal(after.offers.length, 0);
  assert.equal(Object.keys(after.relics).length, 1);
  assert.ok(after.y > 0);
});

test('the colour key toggles ANSI output without touching the plain grid', () => {
  const game = new Game(7);
  assert.equal(game.colourEnabled, true);
  const plain = game.render();
  game.press('color');
  assert.equal(game.colourEnabled, false);
  assert.deepEqual(game.render(), plain);
  game.press('color');
  assert.equal(game.colourEnabled, true);
});

test('boosting spends stamina and buys distance from the tide', () => {
  const game = new Game(4, { calm: true });
  game.press('jump');
  game.tick(0.1);
  const before = game.state();

  game.press('boost');
  game.tick(0.1);
  const after = game.state();
  assert.ok(after.stamina < before.stamina, 'boost must cost stamina');
  assert.ok(after.tide < before.tide, 'boost pushes the tide back');
});

test('an unattended ride always ends with a cause', () => {
  const game = new Game(5);
  game.press('jump');
  let guard = 0;
  while (game.state().phase === 'running' && guard < 60 * 240) {
    game.tick(1 / 30);
    guard += 1;
  }
  const end = game.state();
  assert.equal(end.phase, 'over');
  assert.ok(end.distance > 0);
  assert.ok(end.cause.length > 0);
});

test('the same seed replays the same calm course', () => {
  const a = new Game(6, { calm: true });
  const b = new Game(6, { calm: true });
  a.press('jump');
  b.press('jump');
  for (let i = 0; i < 600; i += 1) {
    a.tick(1 / 60);
    b.tick(1 / 60);
  }
  assert.deepEqual(a.state(), b.state());
});
