/**
 * Keyboard mapping: each role owns a fixed set of keys. The only failure that
 * matters in play is a control leaking across roles, since that would let one
 * player drive another player's part of the bike.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoleKey } from '../src/frontend/src/lib/input/keyboard';

test('each role maps its keys and falls back to the character', () => {
  assert.equal(resolveRoleKey('feet','Space',' '), 'pedal');
  assert.equal(resolveRoleKey('beak','Space',' '), 'jump');
  assert.equal(resolveRoleKey('body','KeyA','a'), 'leanLeft');
  assert.equal(resolveRoleKey('body','KeyD','d'), 'leanRight');
  // Missing key codes (some layouts, some browsers) fall back to the character.
  assert.equal(resolveRoleKey('body','',"A"), 'leanLeft');
  assert.equal(resolveRoleKey('body','Unidentified','D'), 'leanRight');
});

test('controls never leak across roles', () => {
  assert.equal(resolveRoleKey('feet','KeyD','d'), undefined);
  assert.equal(resolveRoleKey('body','Space',' '), undefined);
  assert.equal(resolveRoleKey('','Space',' '), undefined);
});
