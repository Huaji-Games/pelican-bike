import {jumpTargets,shouldPedal,balanceInput} from '../scripts/course-driver.mjs';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { inflateMap } from '../src/shared/src/types';
import { Simulation, gradeDrift } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';
const map = {id:'physics',name:'physics',spawn:{x:500,y:420},finishX:10000,terrain:[{from:{x:0,y:420},to:{x:11000,y:420}}],obstacles:[],checkpoints:[500]};
const idle = {pedal:false,lean:0,jump:false};
function sim(t:any) { const s:any=new Simulation(map,{...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0}); t.after(()=>s.dispose()); for(let i=0;i<30;i++)s.step(idle,1/60); return s; }
function bike(s:any) {return s.snapshot('m',0,'playing').bike;}
function lift(s:any) {for(const b of [s.chassis,s.rear,s.front]) Matter.Body.translate(b,{x:0,y:-250});}
test('direct speed drive accelerates then gradually stops after release',t=>{const s=sim(t);for(let i=0;i<150;i++)s.step({...idle,pedal:true},1/60);const before=s.chassis.velocity.x;assert.ok(before>3);s.step(idle,1/60);assert.ok(s.chassis.velocity.x>before*.7,'release must not stop instantly');for(let i=0;i<119;i++)s.step(idle,1/60);assert.ok(Math.abs(s.chassis.velocity.x)<.25,'release should gradually stop the bike');});
test('beak impulse lifts the assembly and creates visible nose-up rotation',t=>{const s=sim(t);const y=s.chassis.position.y;s.step({...idle,jump:true},1/60);for(let i=0;i<8;i++)s.step(idle,1/60);assert.ok(s.chassis.position.y<y-20);assert.ok(s.chassis.angle<-.04);assert.ok(Math.abs(s.chassis.velocity.x)<.5,'mouth must not provide free forward propulsion');});
test('airborne forward lean rotates nose down; backward lean rotates nose up',t=>{
  for(const lean of [-1,1]){
    const s=sim(t);
    // Lean is a continuous posture now, so build it up the way a player does:
    // hold the key until the weight has actually shifted, then leave the ground.
    for(let i=0;i<30;i++)s.step({...idle,lean},1/60);
    assert.ok(s.snapshot('m',0,'playing').bike.lean*lean>.6,'posture must actually shift');
    lift(s);
    const before=s.chassis.angle;
    for(let i=0;i<12;i++)s.step({...idle,lean},1/60);
    assert.ok((s.chassis.angle-before)*lean>.04,`airborne lean ${lean} must keep rotating the frame`);
    assert.ok(Math.abs(s.chassis.angularVelocity)<.12);
  }
});
test('body posture holds where the player leaves it on flat ground',t=>{const s=sim(t);for(let i=0;i<40;i++)s.step({...idle,lean:1},1/60);const held=s.snapshot('m',0,'playing').bike.lean;assert.ok(held>.95);for(let i=0;i<180;i++)s.step(idle,1/60);assert.ok(Math.abs(s.snapshot('m',0,'playing').bike.lean-held)<.05,'a released posture must not spring back toward neutral');});
test('grade drift grows with the slope and keeps the climbing sign',t=>{
  const rad=(deg:number)=>deg*Math.PI/180;
  const shallow=gradeDrift(rad(10),PHYSICS), mid=gradeDrift(rad(25),PHYSICS), steep=gradeDrift(rad(36),PHYSICS);
  assert.ok(shallow>0&&mid>0&&steep>0,'descending grades must push the weight forward');
  assert.ok(shallow<mid&&mid<steep,'a steeper grade must drag the posture harder');
  assert.ok(steep/shallow>4,'the response must be super-linear so gentle hills stay calm');
  for(const deg of [10,25,36]) assert.ok(gradeDrift(rad(-deg),PHYSICS)<0,'climbing must push the weight backwards');
  assert.equal(gradeDrift(0,PHYSICS),0,'flat ground must not drag the posture at all');
});
test('a steeper climb drags the posture back faster',t=>{
  const run=(deg:number)=>{
    const slope=Math.tan(deg*Math.PI/180);
    const mp={...map,spawn:{x:500,y:200},terrain:[{from:{x:0,y:200},to:{x:1000,y:200}},{from:{x:1000,y:200},to:{x:30000,y:200-29000*slope}}]};
    const s:any=new Simulation(mp,{...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0,killY:1e9});
    t.after(()=>s.dispose());
    for(let i=0;i<300&&s.chassis.position.x<1200;i++)s.step({...idle,pedal:true},1/60);
    const start=s.snapshot('m',0,'playing').bike.lean;
    for(let i=0;i<25;i++)s.step({...idle,pedal:true},1/60);
    return s.snapshot('m',0,'playing').bike.lean-start;
  };
  const gentle=run(10), steep=run(30);
  assert.ok(gentle<0&&steep<0,'climbing must move the posture backwards');
  assert.ok(Math.abs(steep)>Math.abs(gentle)*2,`the steep climb must drag harder (${steep.toFixed(3)} vs ${gentle.toFixed(3)})`);
});
test('ground grade drags the posture back on climbs and forward on descents',t=>{
  // Flat lead-in so the bike spawns on the road, then a long steady grade.
  const climb={...map,spawn:{x:500,y:2000},terrain:[{from:{x:0,y:2000},to:{x:1000,y:2000}},{from:{x:1000,y:2000},to:{x:26000,y:2000-25000*.5}}]};
  const descent={...map,spawn:{x:500,y:200},terrain:[{from:{x:0,y:200},to:{x:1000,y:200}},{from:{x:1000,y:200},to:{x:26000,y:200+25000*.5}}]};
  const measure=(mp:any)=>{
    const s:any=new Simulation(mp,{...PHYSICS,chaseSpeed:0,chaseMaxSpeed:0,killY:1e9});
    t.after(()=>s.dispose());
    // Ride into the grade with no steering at all; the grade alone must tilt it.
    for(let i=0;i<180;i++)s.step({...idle,pedal:true},1/60);
    return s.snapshot('m',0,'playing').bike.lean;
  };
  assert.ok(measure(climb)<-.2,'climbing must drag the weight backwards');
  assert.ok(measure(descent)>.2,'descending must drag the weight forwards');
});
test('pedalling in midair cannot add horizontal velocity',t=>{const a=sim(t),b=sim(t);lift(a);lift(b);for(const s of [a,b])for(const body of [s.chassis,s.rear,s.front])Matter.Body.setVelocity(body,{x:5,y:-3});for(let i=0;i<12;i++){a.step({...idle,pedal:true},1/60);b.step(idle,1/60);}assert.ok(Math.abs(a.chassis.velocity.x-b.chassis.velocity.x)<.01);});
test('jump cannot fire a second time in the air after cooldown',t=>{const s=sim(t);s.step({...idle,jump:true},1/60);lift(s);for(let i=0;i<24;i++)s.step(idle,1/60);s.step({...idle,jump:true},1/60);assert.equal(bike(s).jumpCount,1);});
test('snapshot exposes authoritative contact and jump efficiency',t=>{const s=sim(t);assert.equal(bike(s).grounded,true);assert.ok(bike(s).jumpEfficiency>.95);lift(s);assert.equal(bike(s).grounded,false);assert.equal(bike(s).jumpEfficiency,0);});

test('jump regains readiness only after landing and supports a subsequent jump',t=>{const s=sim(t);s.step({...idle,jump:true},1/60);let airborne=0;for(let i=0;i<90;i++){s.step(idle,1/60);if(!bike(s).grounded)airborne++;}assert.ok(airborne>=30&&airborne<=60);assert.equal(bike(s).canJump,true);s.step({...idle,jump:true},1/60);assert.equal(bike(s).jumpCount,2);});
test('extreme body pitch cannot manufacture ground support',t=>{const s=sim(t);const center={...s.chassis.position};for(const b of [s.chassis,s.rear,s.front])Matter.Body.rotate(b,1.3,center);assert.equal(bike(s).canJump,false);s.step({...idle,jump:true},1/60);assert.equal(bike(s).jumpCount,0);});
test('a high-speed approach covers more distance than a stationary beak jump',t=>{const a=sim(t),b=sim(t);for(let i=0;i<150;i++)b.step({...idle,pedal:true},1/60);const x1=a.chassis.position.x,x2=b.chassis.position.x;for(const s of [a,b])s.step({...idle,jump:true},1/60);for(let i=0;i<30;i++)for(const s of [a,b])s.step(idle,1/60);assert.ok(b.chassis.position.x-x2>a.chassis.position.x-x1+100);});

test('body lean steers the jump direction: forward carries forward, backward pushes back',t=>{
  for(const lean of [1,-1]){
    const s=sim(t);
    // Settle the lean first so the launch reads the same body angle a player has.
    for(let i=0;i<20;i++)s.step({...idle,lean},1/60);
    const x0=s.chassis.position.x;
    s.step({...idle,lean,jump:true},1/60);
    assert.ok(s.chassis.velocity.x*lean>1,'a leaning body must add horizontal launch speed in the leaning direction');
    for(let i=0;i<40;i++)s.step({...idle,lean},1/60);
    assert.ok((s.chassis.position.x-x0)*lean>60,'the jump must travel in the leaning direction');
    assert.equal(s.getCrashCount(),0,'steering the jump must not tumble the bike');
  }
});
test('body lean alone never carries horizontal speed when not jumping',t=>{const s=sim(t);for(let i=0;i<60;i++)s.step({...idle,lean:1},1/60);assert.ok(Math.abs(s.chassis.velocity.x)<1);});
test('a lean held through the whole flight cannot spin the bike into a flip',t=>{for(const lean of [1,-1]){const s=sim(t);s.step({...idle,lean,jump:true},1/60);let peak=0;for(let i=0;i<90;i++){s.step({...idle,lean},1/60);if(Math.abs(s.chassis.angle)>Math.abs(peak))peak=s.chassis.angle;}assert.ok(Math.abs(peak)<1.3,`held lean ${lean} must stay under the crash angle, got ${peak.toFixed(2)}`);assert.equal(s.getCrashCount(),0);}});
test('posture trades jump height for reach: upright goes high, leaning goes far',t=>{
  const measure=(lean:number)=>{
    const s=sim(t);
    s.bodyLean=lean; // set the posture directly to sample the continuum
    const y0=s.chassis.position.y;
    s.step({...idle,lean,jump:true},1/60);
    let peak=y0;
    for(let i=0;i<160;i++){
      s.bodyLean=lean;
      s.step({...idle,jump:false},1/60);
      peak=Math.min(peak,bike(s).y);
    }
    return{x:s.chassis.position.x,y:y0-peak};
  };
  const upright=measure(0),forward=measure(1),backward=measure(-1);
  assert.ok(upright.y>forward.y+20,`upright must jump notably higher than leaning (${upright.y.toFixed(0)} vs ${forward.y.toFixed(0)})`);
  assert.ok(upright.y>backward.y+20,'leaning back must also cost height');
  assert.ok(backward.x<upright.x,'leaning back must not carry the bike forward');
});

test('braking before descents and coordinated jumps clear the course without crashes',()=>{
  const map=inflateMap(JSON.parse(readFileSync(new URL('../src/backend/maps/coast-01.json',import.meta.url)) as any));
  const s:any=new Simulation(map);let last=0;
  try{for(let i=0;i<6000&&!s.getOutcome();i++){const b=bike(s);const jump=b.canJump&&jumpTargets(map).some(x=>b.x>x&&b.x<x+45)&&i-last>35;if(jump)last=i;s.step({pedal:shouldPedal(map,b),lean:balanceInput(b,s.chassis.angularVelocity*60),jump},1/60);}assert.equal(s.getOutcome()?.result,'win');assert.equal(s.getCrashCount(),0);assert.equal(bike(s).hazardHits,0);assert.ok(s.getElapsedMs()>20000);}finally{s.dispose();}
});
test('continuous pedalling alone cannot clear the course',()=>{
  const map=inflateMap(JSON.parse(readFileSync(new URL('../src/backend/maps/coast-01.json',import.meta.url)) as any));
  const s=new Simulation(map);try{for(let i=0;i<6000&&!s.getOutcome();i++)s.step({...idle,pedal:true},1/60);assert.equal(s.getOutcome()?.result,'lose');}finally{s.dispose();}
});
