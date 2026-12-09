import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const map=JSON.parse(readFileSync(new URL('../src/backend/maps/mountain-01.json',import.meta.url),'utf8'));
test('course has a longer escalating sequence rather than two short gaps',()=>{assert.equal(map.finishX,18000);const gaps=map.terrain.slice(1).map((s:any,i:number)=>s.from.x-map.terrain[i].to.x).filter((n:number)=>n>0);assert.ok(gaps.length>=6);assert.ok(Math.max(...gaps)>=180);assert.ok(map.obstacles.length>=20);});
test('coast and forest use distinct physical obstacles and traps',()=>{for(const type of ['reef','driftwood','tide'])assert.ok(map.obstacles.some((o:any)=>o.type===type&&o.x<9000));for(const type of ['root','log','thorns'])assert.ok(map.obstacles.some((o:any)=>o.type===type&&o.x>9000));assert.ok(!map.obstacles.some((o:any)=>o.type==='bomb'));});
