/**
 * The terminal build is a separate, self-contained rider. Keep only the rules a
 * player would call broken: frames stay 80x24, the ride advances and jumps, the
 * surge eventually catches an idle rider, and a clip costs speed but never ends
 * the run. Poses, banners and colour codes are left to eyeballing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, COLS, ROWS } from '../src/tui/src/game';
import { displayWidth } from '../src/tui/src/screen';

const stripAnsi = (line:string) => line.replace(/\x1b\[[0-9;]*m/g, '');

test('every frame stays 80 by 24 in plain and colour modes', () => {
  for (const lang of ['en','zh'] as const) {
    const game = new Game(1, { lang });
    const plain = game.render();
    assert.equal(plain.length, ROWS);
    for (const row of plain) assert.equal(displayWidth(row), COLS, row);
    assert.deepEqual(game.renderAnsi().map(stripAnsi), plain, 'colour must not shift glyphs');
  }
});

test('a calm ride advances, jumps up and lands again', () => {
  const game = new Game(2, { calm: true });
  game.press('jump');
  for (let i=0;i<10;i++) game.tick(1/60);
  const before = game.state();
  assert.equal(before.phase, 'running');
  assert.equal(before.airborne, false);

  game.press('jump');
  game.tick(.05);
  assert.equal(game.state().airborne, true, 'a jump must leave the road');
  assert.ok(game.state().y < before.y, 'row numbers shrink while the bike rises');

  let guard = 0;
  while (game.state().airborne && guard < 300) { game.tick(1/60); guard++; }
  assert.equal(game.state().airborne, false, 'and it must come back down');
  assert.ok(game.state().distance >= before.distance);
});

test('an obstacle costs speed but never ends the run', () => {
  const game = new Game(5);
  game.press('jump');
  let sawHit = false;
  for (let i=0;i<60*60 && game.state().phase !== 'over';i++) {
    if (game.state().phase === 'blessing') game.press('choose1');
    game.tick(1/30);
    if (game.state().hits > 0) sawHit = true;
  }
  assert.ok(sawHit, 'the ride should have hit something over a minute');
  // Either it is still running, or the surge caught it - never a crash-out.
  assert.ok(!game.state().cause || /surge|finish/.test(game.state().cause), `unexpected end: ${game.state().cause}`);
});

test('a rider who never touches the controls is eventually caught by the surge', () => {
  const game = new Game(10);
  game.press('jump');
  let guard = 0;
  while (game.state().phase !== 'over' && guard < 60*400) {
    if (game.state().phase === 'blessing') game.press('choose1');
    game.tick(1/30);
    guard++;
  }
  assert.equal(game.state().phase, 'over');
  assert.match(game.state().cause, /surge/);
});

test('mode selection cycles and freezes once the ride starts', () => {
  const game = new Game(14, { calm: true, lang: 'en' });
  assert.equal(game.state().mode, 'infinite');
  game.press('mode');
  assert.equal(game.state().target, 300);
  game.press('mode');
  assert.equal(game.state().target, 600);
  game.press('jump');
  const target = game.state().target;
  game.press('mode');
  assert.equal(game.state().target, target, 'the choice must lock once riding');
});

test('the same seed replays the same calm course', () => {
  const a = new Game(6, { calm: true }), b = new Game(6, { calm: true });
  a.press('jump'); b.press('jump');
  for (let i=0;i<600;i++) { a.tick(1/60); b.tick(1/60); }
  assert.deepEqual(a.state(), b.state());
});
