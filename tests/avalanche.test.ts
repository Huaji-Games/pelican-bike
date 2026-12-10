import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';
const map={id:'flat',name:'flat',spawn:{x:100,y:420},finishX:6000,terrain:[{from:{x:0,y:420},to:{x:7000,y:420}}],obstacles:[],checkpoints:[100]};
const idle={pedal:false,lean:0,jump:false};const dt=1/60;
function at(sim:any,x:number){const dx=x-sim.snapshot('m',0,'playing').bike.x;for(const body of [sim.chassis,sim.front,sim.rear])Matter.Body.translate(body,{x:dx,y:0})}
function speed(sim:Simulation){const before=sim.snapshot('m',0,'playing').chaseX;sim.step(idle,dt);return (sim.snapshot('m',1,'playing').chaseX-before)/dt}
function near(got:number,want:number){assert.ok(Math.abs(got-want)<0.1, 'speed '+got+' expected '+want)}
// A missing difficulty field means difficulty 1, which is the plain config.
const base=PHYSICS.chaseSpeed, peak=PHYSICS.chaseMaxSpeed;
test('avalanche starts exactly chaseStartGap behind the bike',()=>{const sim=new Simulation(map);try{const s=sim.snapshot('m',0,'countdown');assert.equal(s.bike.x-s.chaseX,PHYSICS.chaseStartGap)}finally{sim.dispose()}});
test('avalanche ramps from the base speed to the cap as progress grows',()=>{
  const sim=new Simulation(map);
  try{
    near(speed(sim),base);
    at(sim,3050);near(speed(sim),(base+peak)/2);
    at(sim,6200);near(speed(sim),peak);
  }finally{sim.dispose()}
});
test('checkpoint resets cannot slow the avalanche down',()=>{const sim:any=new Simulation(map);try{at(sim,3050);near(speed(sim),(base+peak)/2);sim.crash();near(speed(sim),(base+peak)/2)}finally{sim.dispose()}});
