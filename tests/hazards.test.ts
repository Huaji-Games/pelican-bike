import test from 'node:test';import assert from 'node:assert/strict';import {hazardPhase,sceneryFrame} from '../src/shared/src/environment';
const wave:any={type:'tide',cycleMs:4800,activeMs:1600,warningMs:900,offsetMs:0};
test('tide has a visible warning before a repeating active window',()=>{assert.equal(hazardPhase(wave,0),'safe');assert.equal(hazardPhase(wave,2300),'warning');assert.equal(hazardPhase(wave,3200),'active');assert.equal(hazardPhase(wave,4800),'safe');assert.equal(hazardPhase(wave,8000),'active');assert.equal(hazardPhase({type:'thorns'} as any,0),'active');});
test('background cycles all twelve cached frames and wraps without accumulating',()=>{assert.deepEqual(Array.from({length:12},(_,i)=>sceneryFrame(i*125)),Array.from({length:12},(_,i)=>i));assert.equal(sceneryFrame(1500),0);assert.equal(sceneryFrame(1500*100+250),2);});

import Matter from 'matter-js';import {Simulation} from '../src/backend/src/game/simulation';import {PHYSICS} from '../src/backend/src/game/config';
const flat={id:'trap',name:'trap',spawn:{x:500,y:420},finishX:6000,terrain:[{from:{x:0,y:420},to:{x:7000,y:420}}],obstacles:[],checkpoints:[500]};
const obstacle={type:'thorns',x:440,y:385,width:140,height:35};
const idle={pedal:false,lean:0,jump:false};
test('thorns affect ground contact once per entry and airborne riders can clear them',()=>{
  for(const elevated of [false,true]){const sim:any=new Simulation({...flat,obstacles:[obstacle]} as any,{...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0});try{if(elevated)for(const b of [sim.chassis,sim.rear,sim.front])Matter.Body.translate(b,{x:0,y:-180});for(let i=0;i<6;i++)sim.step(idle,1/60);assert.equal(sim.snapshot('m',0,'playing').bike.hazardHits,elevated?0:1);}finally{sim.dispose();}}
});
test('inactive tide is harmless while its active phase collides authoritatively',()=>{
  for(const offsetMs of [0,3200]){const sim=new Simulation({...flat,obstacles:[{...obstacle,type:'tide',offsetMs}]} as any,{...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0});try{sim.step(idle,1/60);assert.equal(sim.snapshot('m',0,'playing').bike.hazardHits,offsetMs?1:0);}finally{sim.dispose();}}
});

test('a trap impact actually reduces bike velocity instead of only flashing a label',()=>{
  const sim:any=new Simulation({...flat,obstacles:[obstacle]} as any,{...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0});try{sim.driveSpeed=300;for(const b of [sim.chassis,sim.rear,sim.front])Matter.Body.setVelocity(b,{x:5,y:0});sim.step(idle,1/60);assert.equal(sim.snapshot('m',0,'playing').bike.hazardHits,1);assert.ok(sim.chassis.velocity.x<3);assert.ok(sim.driveSpeed<160);}finally{sim.dispose();}
});
