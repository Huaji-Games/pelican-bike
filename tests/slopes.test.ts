import test from 'node:test';import assert from 'node:assert/strict';import Matter from 'matter-js';import {Simulation} from '../src/backend/src/game/simulation';import {PHYSICS} from '../src/backend/src/game/config';import {readFileSync} from 'node:fs';
const idle={pedal:false,lean:0,jump:false};
const flat={id:'landing',name:'landing',spawn:{x:500,y:420},finishX:6000,terrain:[{from:{x:0,y:420},to:{x:7000,y:420}}],obstacles:[],checkpoints:[500]};
function config(){return {...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0};}
test('ground contact follows the slope normal during fast uphill motion',()=>{const s:any=new Simulation({...flat,terrain:[{from:{x:0,y:820},to:{x:4000,y:-780}}]},config());try{const norm=Math.hypot(.4,1);Matter.Body.setPosition(s.rear,{x:1000-.4/norm*24,y:420-1/norm*24});Matter.Body.setVelocity(s.rear,{x:6,y:-2.4});assert.equal(s.wheelGrounded(s.rear),true);}finally{s.dispose();}});
test('a fast nose-down landing crashes while a controlled aligned landing survives',()=>{
  for(const hard of [false,true]){const s:any=new Simulation(flat,config());try{for(let i=0;i<30;i++)s.step(idle,1/60);const center={...s.chassis.position};for(const b of [s.chassis,s.rear,s.front]){if(hard)Matter.Body.rotate(b,.65,center);Matter.Body.translate(b,{x:0,y:hard?-120:-45});Matter.Body.setVelocity(b,{x:hard?8:4,y:hard?8:2});}for(let i=0;i<40;i++)s.step(idle,1/60);assert.equal(s.getCrashCount(),hard?1:0);}finally{s.dispose();}}
});
test('course has higher solid obstacles and multiple pronounced climbs and descents',()=>{const map=JSON.parse(readFileSync(new URL('../src/backend/maps/mountain-01.json',import.meta.url),'utf8'));const slopes=map.terrain.map((s:any)=>(s.to.y-s.from.y)/(s.to.x-s.from.x));assert.ok(slopes.filter((n:number)=>n>.3).length>=4);assert.ok(slopes.filter((n:number)=>n<-.2).length>=4);const solids=map.obstacles.filter((o:any)=>['reef','log','driftwood'].includes(o.type));assert.ok(Math.max(...solids.map((o:any)=>o.height))>=80);assert.ok(solids.filter((o:any)=>o.height>=65).length>=6);});

import {jumpTargets,balanceInput} from '../scripts/course-driver.mjs';
test('holding pedal through the first descent crashes even with jump and balance coordination',()=>{
 const map=JSON.parse(readFileSync(new URL('../src/backend/maps/mountain-01.json',import.meta.url),'utf8'));const s:any=new Simulation(map);let last=0;try{for(let i=0;i<900&&!s.getOutcome()&&s.getCrashCount()===0;i++){const b=s.snapshot('m',i,'playing').bike;const jump=b.canJump&&jumpTargets(map).some((x:number)=>b.x>x&&b.x<x+40)&&i-last>35;if(jump)last=i;s.step({pedal:true,lean:balanceInput(b,s.chassis.angularVelocity*60),jump},1/60);}assert.equal(s.getCrashCount(),1);assert.ok(['hard_landing','overspeed_descent'].includes(s.snapshot('m',0,'playing').bike.lastCrashReason));}finally{s.dispose();}
});

test('checkpoints restore onto flat ground clear of obstacles and traps',()=>{
 const map=JSON.parse(readFileSync(new URL('../src/backend/maps/mountain-01.json',import.meta.url),'utf8'));
 for(const x of map.checkpoints){assert.ok(map.terrain.some((s:any)=>s.from.x<=x-55&&s.to.x>=x+55&&Math.abs(s.to.y-s.from.y)<1));assert.ok(!map.obstacles.some((o:any)=>x+55>o.x&&x-55<o.x+o.width));}
});
