import test from 'node:test';
import assert from 'node:assert/strict';
import { chaserAppearance } from '../src/frontend/src/lib/game/chaserAppearance';
test('coast uses a tsunami and forest uses a wolf',()=>{assert.deepEqual(chaserAppearance(.2),{wave:1,wolf:0,label:'海啸'});assert.deepEqual(chaserAppearance(.8),{wave:0,wolf:1,label:'凶狼'})});
test('chaser fades smoothly with the scenery halfway',()=>{const a=chaserAppearance(.5);assert.ok(Math.abs(a.wave-.5)<1e-10);assert.ok(Math.abs(a.wolf-.5)<1e-10)});
