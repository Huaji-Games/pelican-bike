import test from 'node:test';
import assert from 'node:assert/strict';
import { dangerState } from '../src/frontend/src/lib/game/danger';
test('warning appears at 300 and below only during an active match',()=>{assert.equal(dangerState(301,true),null);assert.ok(dangerState(300,true));assert.ok(dangerState(1,true));assert.equal(dangerState(0,false),null)});
test('warning becomes stronger and faster as the chaser approaches',()=>{const far=dangerState(300,true)!;const near=dangerState(1,true)!;assert.ok(near.min>far.min);assert.ok(near.max>far.max);assert.ok(near.period<far.period)});
