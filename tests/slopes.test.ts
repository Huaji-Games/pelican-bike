import test from 'node:test';import assert from 'node:assert/strict';import Matter from 'matter-js';import { inflateMap } from '../src/shared/src/types';import {Simulation} from '../src/backend/src/game/simulation';import {PHYSICS} from '../src/backend/src/game/config';import {readFileSync} from 'node:fs';
const idle={pedal:false,lean:0,jump:false};
const flat={id:'landing',name:'landing',spawn:{x:500,y:420},finishX:6000,terrain:[{from:{x:0,y:420},to:{x:7000,y:420}}],obstacles:[],checkpoints:[500]};
function config(){return {...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0};}
test('ground contact follows the slope normal during fast uphill motion',()=>{const s:any=new Simulation({...flat,terrain:[{from:{x:0,y:820},to:{x:4000,y:-780}}]},config());try{const norm=Math.hypot(.4,1);Matter.Body.setPosition(s.rear,{x:1000-.4/norm*24,y:420-1/norm*24});Matter.Body.setVelocity(s.rear,{x:6,y:-2.4});assert.equal(s.wheelGrounded(s.rear),true);}finally{s.dispose();}});
test('an upside-down landing with head contact crashes while an aligned landing survives',()=>{
  for(const hard of [false,true]){const s:any=new Simulation(flat,config());try{for(let i=0;i<30;i++)s.step(idle,1/60);const center={...s.chassis.position};for(const b of [s.chassis,s.rear,s.front]){if(hard)Matter.Body.rotate(b,Math.PI,center);Matter.Body.translate(b,{x:0,y:hard?-120:-45});Matter.Body.setVelocity(b,{x:hard?8:4,y:hard?8:2});}for(let i=0;i<40;i++)s.step(idle,1/60);assert.equal(s.getCrashCount(),hard?1:0);}finally{s.dispose();}}
});
test('the hardest course has real climbs and descents and solid obstacles to clear',()=>{
  // The old assertion was written against a hand-made map with four 30-degree
  // ramps. The generated courses are smooth curves, so ask for a sustained
  // amount of climbing instead of a count of steep segments.
  const map=inflateMap(JSON.parse(readFileSync(new URL('../src/backend/maps/woods-03.json',import.meta.url)) as any));
  const climb=map.terrain.reduce((n:number,s:any)=>n+Math.max(0,(s.to.y-s.from.y)/(s.to.x-s.from.x)),0);
  const fall=map.terrain.reduce((n:number,s:any)=>n+Math.max(0,-(s.to.y-s.from.y)/(s.to.x-s.from.x)),0);
  assert.ok(climb>4,`the hardest course should climb the equivalent of 4+ straight ramps, got ${climb.toFixed(1)}`);
  assert.ok(fall>4,`and descend as much, got ${fall.toFixed(1)}`);
  const solids=map.obstacles.filter((o:any)=>['reef','log','driftwood','tall','long'].includes(o.type));
  assert.ok(Math.max(...solids.map((o:any)=>o.height))>=85,'a tall barrier must be present');
  assert.ok(solids.filter((o:any)=>o.height>=65).length>=6,'and enough of them to matter');
});

import {jumpTargets,balanceInput} from '../scripts/course-driver.mjs';
test('skilled balance and jumping can save a full-speed run without an automatic overspeed reset',()=>{
 const map=inflateMap(JSON.parse(readFileSync(new URL('../src/backend/maps/coast-01.json',import.meta.url)) as any));const s:any=new Simulation(map);let last=0;try{for(let i=0;i<6000&&!s.getOutcome();i++){const b=s.snapshot('m',i,'playing').bike;const jump=b.canJump&&jumpTargets(map).some((x:number)=>b.x>x&&b.x<x+45)&&i-last>35;if(jump)last=i;s.step({pedal:true,lean:balanceInput(b,s.chassis.angularVelocity*60),jump},1/60);}assert.equal(s.getOutcome()?.result,'win');assert.equal(s.getCrashCount(),0);}finally{s.dispose();}
});

test('checkpoints restore onto gentle ground clear of obstacles and traps',()=>{
  // Generated courses are curves, so "flat" is now "gentle": the bike must be
  // able to settle without sliding, and nothing may be sitting on the respawn.
  for(const id of ['coast-01','coast-02','coast-03','woods-01','woods-02','woods-03']){
    const map=inflateMap(JSON.parse(readFileSync(new URL(`../src/backend/maps/${id}.json`,import.meta.url)) as any));
    for(const x of map.checkpoints){
      const seg=map.terrain.find((s:any)=>s.from.x<=x&&s.to.x>=x);
      assert.ok(seg,`${id} checkpoint ${x} must sit on terrain`);
      const slope=Math.abs((seg.to.y-seg.from.y)/(seg.to.x-seg.from.x));
      assert.ok(slope<.25,`${id} checkpoint ${x} sits on a ${slope.toFixed(2)} gradient`);
      assert.ok(!map.obstacles.some((o:any)=>x+55>o.x&&x-55<o.x+o.width),`${id} checkpoint ${x} is blocked`);
    }
  }
});
