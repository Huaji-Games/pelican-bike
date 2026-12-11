import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, COLS, ROWS } from '../src/tui/src/game';
import { displayWidth } from '../src/tui/src/screen';
import { gapAt } from '../src/tui/src/world';

const stripAnsi = (line: string): string => line.replace(/\x1b\[[0-9;]*m/g, '');

test('the terminal ride paints an 80 by 24 frame in plain and colour modes', () => {
  const game = new Game(1, { lang: 'en' });
  const plain = game.render();
  assert.equal(plain.length, ROWS);
  for (const row of plain) assert.equal(displayWidth(row), COLS);
  assert.match(plain[0]!, /SCORE 000000/);

  const ansi = game.renderAnsi();
  assert.equal(ansi.length, ROWS);
  assert.ok(ansi.some((row) => row.includes('\x1b[')), 'colour frames should carry SGR codes');
  assert.deepEqual(ansi.map(stripAnsi), plain, 'colour must not change the visible grid');

  const screen = plain.join('\n');
  assert.match(screen, /PELICAN'T RIDE/);
  assert.doesNotMatch(screen, /SINGLE PLAYER/);
  assert.match(screen, /PRESS SPACE TO START/);
});

test('chinese frames keep 80 terminal columns and can switch back to english', () => {
  const game = new Game(1, { lang: 'zh' });
  const plain = game.render();
  assert.equal(plain.length, ROWS);
  for (const row of plain) assert.equal(displayWidth(row), COLS, row);
  const screen = plain.join('\n');
  assert.match(screen, /按空格开始/);
  assert.match(screen, /无限流/);
  assert.doesNotMatch(screen, /SINGLE PLAYER/);
  assert.equal(game.state().lang, 'zh');
  assert.deepEqual(game.renderAnsi().map(stripAnsi), plain, 'ANSI must not shift wide glyphs');

  game.press('language');
  assert.equal(game.state().lang, 'en');
  assert.match(game.render().join('\n'), /PRESS SPACE TO START/);
  game.press('language');
  assert.match(game.render().join('\n'), /按空格开始/);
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

test('an obstacle costs speed and lets the surge gain, but does not end the run', () => {
  const game = new Game(8) as any;
  game.press('jump');
  for (let i = 0; i < 90; i += 1) game.tick(1 / 60);
  const before = game.state();

  game.hazards = [
    {
      kind: 'spikes',
      wx: game.scroll + 12,
      w: 6,
      h: 2,
      art: ['/\\/\\/\\', '^^^^^^'],
      alt: 0,
      drift: 0,
      bob: 0,
      dead: false,
      passed: false,
    },
  ];
  game.tick(1 / 60);
  const after = game.state();
  assert.equal(after.phase, 'running', 'hazards must not end the ride');
  assert.equal(after.hits, 1);
  assert.ok(after.speed < before.speed, 'a hit should bleed speed');
  assert.ok(after.tide > before.tide, 'the surge should close in after a hit');
});

test('a fall into a chasm remounts on the far side instead of ending the run', () => {
  const game = new Game(9, { calm: true }) as any;
  game.press('jump');
  for (let i = 0; i < 120; i += 1) game.tick(1 / 60);
  game.nextRelic = Number.MAX_SAFE_INTEGER;

  let gap = null;
  for (let n = 0; n < 6000 && gap === null; n += 7) gap = gapAt(game.scroll + n);
  assert.ok(gap, 'the generated course needs at least one chasm');
  game.scroll = gap.start + Math.floor(gap.width / 2) - 15;
  game.y = ROWS + 3;
  game.airborne = true;
  game.vy = 4;
  game.speed = 8;

  for (let i = 0; i < 240; i += 1) game.tick(1 / 60);
  const after = game.state();
  assert.equal(after.phase, 'running');
  assert.ok(after.hits >= 1, 'falling should count as a hit');
  assert.equal(after.airborne, false, 'the rider should be back on the road');
});

test('a rider who never touches the controls is eventually caught by the surge', () => {
  const game = new Game(10);
  game.press('jump');
  let guard = 0;
  while (game.state().phase !== 'over' && guard < 60 * 400) {
    if (game.state().phase === 'blessing') game.press('choose1');
    game.tick(1 / 30);
    guard += 1;
  }
  const end = game.state();
  assert.equal(end.phase, 'over');
  assert.match(end.cause, /surge/);
  assert.ok(end.distance > 0);
});

test('another rider appears as a ghost and a clip costs speed once', () => {
  const game = new Game(11, { calm: true, sharedSeed: true }) as any;
  game.press('jump');
  for (let i = 0; i < 90; i += 1) game.tick(1 / 60);
  const before = game.state();

  game.setPeers([
    {
      id: 'r2',
      label: 'P2',
      scroll: game.scroll,
      y: game.y,
      airborne: false,
      phase: 'running',
    },
  ]);
  game.tick(1 / 60);
  const after = game.state();
  assert.equal(after.peers, 1);
  assert.ok(after.hits >= 1, 'clipping another rider should count as a bump');
  assert.ok(after.speed < before.speed, 'a rider bump should cost speed');
  const frame = game.render();
  assert.ok(frame.some((row) => row.includes('[P2]')), 'the other rider should be visible');
  for (const row of frame) assert.equal(displayWidth(row), COLS);

  const hits = game.state().hits;
  game.tick(1 / 60);
  assert.equal(game.state().hits, hits, 'the cooldown should let riders fade through');
});

test('riding in another rider slipstream raises the drafting flag', () => {
  const game = new Game(12, { calm: true }) as any;
  game.press('jump');
  for (let i = 0; i < 90; i += 1) game.tick(1 / 60);
  const before = game.state();
  game.setPeers([
    {
      id: 'r3',
      label: 'P3',
      scroll: game.scroll + 16,
      y: game.y,
      airborne: false,
      phase: 'running',
    },
  ]);
  game.tick(1 / 60);
  const after = game.state();
  assert.equal(after.drafting, true);
  assert.ok(after.speed >= before.speed, 'a slipstream should not slow the rider');
});

test('diving switches to the dive pose and resets on landing', () => {
  const game = new Game(13, { calm: true }) as any;
  game.press('jump');
  for (let i = 0; i < 10; i += 1) game.tick(1 / 60);
  game.press('jump');
  game.tick(0.05);
  assert.equal(game.state().airborne, true);
  game.press('tuck');
  assert.equal(game.state().diving, true);
  assert.match(game.render().join('\n'), /\(o>~~\)/);

  let guard = 0;
  while (game.state().airborne && guard < 300) {
    game.tick(1 / 60);
    guard += 1;
  }
  assert.equal(game.state().airborne, false);
  assert.equal(game.state().diving, false);
});

test('mode selection cycles from infinite through fixed distances', () => {
  const game = new Game(14, { calm: true, lang: 'en' });
  assert.equal(game.state().mode, 'infinite');
  assert.equal(game.state().target, 0);
  assert.match(game.render().join('\n'), /MODE {2}∞/);

  game.press('mode');
  assert.equal(game.state().mode, 'fixed');
  assert.equal(game.state().target, 300);
  assert.match(game.render().join('\n'), /MODE {2}300 m/);

  game.press('mode');
  assert.equal(game.state().target, 600);
  game.press('mode');
  assert.equal(game.state().target, 1000);
  game.press('mode');
  assert.equal(game.state().mode, 'infinite');
  assert.equal(game.state().target, 0);

  // The choice is frozen once the ride starts.
  game.press('mode');
  game.press('jump');
  const target = game.state().target;
  game.press('mode');
  assert.equal(game.state().target, target);
});

test('fixed mode ends with a finish at the chosen distance', () => {
  const game = new Game(15, { calm: true, lang: 'en', mode: 'fixed', targetMeters: 300 });
  assert.equal(game.state().mode, 'fixed');
  assert.equal(game.state().target, 300);
  game.press('jump');

  let guard = 0;
  let sawFinishBanner = false;
  while (game.state().phase !== 'over' && guard < 60 * 240) {
    if (game.state().phase === 'blessing') game.press('choose1');
    game.tick(1 / 60);
    if (game.state().distance > 280 && game.state().distance < 300) {
      sawFinishBanner ||= game.render().join('\n').includes('F=');
    }
    guard += 1;
  }

  const end = game.state();
  assert.equal(end.phase, 'over');
  assert.equal(end.cause, 'finish');
  assert.equal(end.distance, 300, `finished at ${end.distance}m`);
  assert.ok(sawFinishBanner, 'the finish line should appear before the ride ends');
  const frame = game.render().join('\n');
  assert.match(frame, /FINISHED/);
  assert.match(frame, /0300m\/0300m/);
  for (const row of game.render()) assert.equal(displayWidth(row), COLS);

  // Changing the next race's mode must not rewrite the finished result.
  game.press('mode');
  assert.equal(game.state().target, 600);
  assert.equal(game.state().distance, 300);
  const frozen = game.render().join('\n');
  assert.match(frozen, /0300m\/0300m/);
  assert.doesNotMatch(frozen, /0600m\/0600m/);
});

test('braking scrubs speed for a short window', () => {
  const game = new Game(16, { calm: true });
  game.press('jump');
  for (let i = 0; i < 180; i += 1) game.tick(1 / 60);
  const before = game.state();

  game.press('brake');
  assert.equal(game.state().braking, true);
  game.tick(0.1);
  const braking = game.state();
  assert.ok(braking.speed < before.speed, 'braking should scrub speed');

  for (let i = 0; i < 60; i += 1) game.tick(1 / 60);
  assert.equal(game.state().braking, false, 'the brake should release by itself');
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
