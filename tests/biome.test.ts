import test from 'node:test';
import assert from 'node:assert/strict';
import { forestBlend } from '../src/frontend/src/lib/game/biome';
test('beach lasts through 45%, forest takes over by 55%, midpoint is evenly mixed',()=>{assert.equal(forestBlend(0),0);assert.equal(forestBlend(.45),0);assert.ok(Math.abs(forestBlend(.5)-.5)<1e-10);assert.equal(forestBlend(.55),1);assert.equal(forestBlend(1),1)});
test('transition is continuous and monotonic across halfway',()=>{let previous=0;for(let i=0;i<=1000;i++){const value=forestBlend(i/1000);assert.ok(value>=previous);assert.ok(value-previous<.016);previous=value}assert.equal(forestBlend(-1),0);assert.equal(forestBlend(2),1)});
