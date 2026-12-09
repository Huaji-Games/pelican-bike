import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoleKey } from '../src/frontend/src/lib/input/keyboard';

test('physical key codes preserve existing role controls', () => {
  assert.equal(resolveRoleKey('feet', 'Space', ' '), 'pedal');
  assert.equal(resolveRoleKey('beak', 'Space', ' '), 'jump');
  assert.equal(resolveRoleKey('body', 'KeyA', 'a'), 'leanLeft');
  assert.equal(resolveRoleKey('body', 'KeyD', 'd'), 'leanRight');
});
test('missing or unfamiliar codes fall back to key including uppercase letters', () => {
  assert.equal(resolveRoleKey('body', 'Unidentified', 'D'), 'leanRight');
  assert.equal(resolveRoleKey('body', '', 'A'), 'leanLeft');
  assert.equal(resolveRoleKey('beak', '', ' '), 'jump');
});
test('arrow keys remain usable and controls never leak across roles', () => {
  assert.equal(resolveRoleKey('body', '', 'ArrowLeft'), 'leanLeft');
  assert.equal(resolveRoleKey('body', 'ArrowRight', 'ArrowRight'), 'leanRight');
  assert.equal(resolveRoleKey('feet', 'KeyD', 'd'), undefined);
  assert.equal(resolveRoleKey('body', 'Space', ' '), undefined);
  assert.equal(resolveRoleKey('', 'Space', ' '), undefined);
});
