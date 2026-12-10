import test from 'node:test';
import assert from 'node:assert/strict';
import { chaserAppearance } from '../src/frontend/src/lib/game/chaserAppearance';
test('coast uses a tsunami and forest uses a wolf',()=>{assert.deepEqual(chaserAppearance('beach'),{wave:1,wolf:0,label:'海啸'});assert.deepEqual(chaserAppearance('forest'),{wave:0,wolf:1,label:'凶狼'})});
test('a course never mixes the two pursuers',()=>{
  // The old version faded tsunami into wolf at the halfway point, which only
  // made sense while every course changed biome mid-run.
  for(const biome of ['beach','forest'] as const){
    const a=chaserAppearance(biome);
    assert.ok(a.wave===0||a.wave===1,'pursuer must be fully switched, never blended');
    assert.equal(a.wave+a.wolf,1);
  }
});
