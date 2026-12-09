import Matter from 'matter-js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/backend/src/rooms/room';
import { Simulation } from '../src/backend/src/game/simulation';

function setup(t: any) {
  const room: any = new Room('123456');
  const events: any[][] = [];
  const socket: any = { emit: (...args: any[]) => events.push(args) };
  for (const [id, role] of [['p1','feet'],['p2','body'],['p3','beak']]) {
    room.addPlayer(id, socket, id); room.setRole(id, role); room.setReady(id, true);
  }
  t.after(() => room.close());
  const start = () => { room.start('p1'); clearTimeout(room.countdownTimer); room.beginPlay(); clearInterval(room.tickTimer); };
  const input = (id: string, seq: number, action: string, pressed: boolean) => {
    room.input(id, {seq, action, pressed}); room.drainInputs(); return room.aggregateInput();
  };
  return {room, events, socket, start, input};
}

test('jump held packets cannot trigger a second jump until released', t => {
  const {start,input} = setup(t); start();
  assert.equal(input('p3',1,'jump',true).jump,true);
  assert.equal(input('p3',2,'jump',true).jump,false);
  input('p3',3,'jump',false);
  assert.equal(input('p3',4,'jump',true).jump,true);
});

test('a rematch accepts sequence one and starts with no held controls', t => {
  const {room,start,input} = setup(t); start();
  input('p1',100,'pedal',true);
  room.endMatch('abort','player_left'); room.rematch('p1');
  for (const id of ['p1','p2','p3']) room.setReady(id,true);
  start();
  assert.equal(room.aggregateInput().pedal,false);
  assert.equal(input('p1',1,'pedal',true).pedal,true);
});

test('countdown controls never leak into the race', t => {
  const {room,input} = setup(t); room.start('p1');
  assert.equal(input('p1',1,'pedal',true).pedal,false);
});

test('rejoining during countdown receives its original deadline', t => {
  const {room,events,socket} = setup(t); room.start('p1');
  const deadline = events.find(e=>e[0]==='game:countdown')[1].startAt;
  events.length=0; room.setConnected('p3',true,socket);
  assert.equal(events.find(e=>e[0]==='game:countdown')?.[1].startAt,deadline);
});

test('rejoining after finish receives the result and final snapshot', t => {
  const {room,events,socket,start} = setup(t); start(); room.endMatch('abort','player_left');
  events.length=0; room.setConnected('p3',true,socket);
  assert.equal(events.find(e=>e[0]==='game:finish')?.[1].result,'abort');
  assert.equal(events.find(e=>e[0]==='game:state')?.[1].phase,'finished');
});

test('snapshot tick counts physics steps, not timer callbacks', t => {
  const {room,start} = setup(t); start(); room.stepSim(1/60); room.stepSim(1/60);
  assert.equal(room.tick,2);
});

const flatMap = { id:'test', name:'test', spawn:{x:100,y:420}, finishX:6000,
  terrain:[{from:{x:0,y:420},to:{x:7000,y:420}}], obstacles:[], checkpoints:[100] };

test('canJump is false when wheels touch ground but beak has no support', () => {
  const sim = new Simulation({...flatMap,terrain:[{from:{x:0,y:420},to:{x:110,y:420}}]});
  try { assert.equal(sim.snapshot('m',0,'playing').bike.canJump,false); } finally {sim.dispose();}
});

test('successful jumps expose a cooldown and animation counter', () => {
  const sim = new Simulation(flatMap);
  try {
    for(let i=0;i<60;i++) sim.step({pedal:false,lean:0,jump:false},1/60);
    assert.equal(sim.snapshot('m',0,'playing').bike.canJump,true);
    sim.step({pedal:false,lean:0,jump:true},1/60);
    const bike: any = sim.snapshot('m',1,'playing').bike;
    assert.equal(bike.jumpCount,1);
    assert.ok(bike.jumpCooldownMs>0);
    assert.equal(bike.jumpStatus,'cooldown');
  } finally {sim.dispose();}
});


test('malformed and unauthorized inputs do not affect controls', t => {
  const {room,start,input}=setup(t);start();
  for(const msg of [null,{}, {seq:0,action:'pedal',pressed:true}, {seq:1,action:'pedal',pressed:'yes'}, {seq:NaN,action:'pedal',pressed:true}]) {
    assert.doesNotThrow(()=>room.input('p1',msg));
  }
  room.drainInputs(); assert.equal(room.aggregateInput().pedal,false);
  assert.equal(input('p2',1,'pedal',true).pedal,false);
  assert.equal(input('p1',2,'pedal',true).pedal,true);
  assert.equal(input('p1',1,'pedal',false).pedal,true);
});

test('disconnect discards queued inputs before a new connection resumes', t => {
  const {room,start,socket}=setup(t);start();
  room.input('p1',{seq:100,action:'pedal',pressed:true});
  room.setConnected('p1',false);room.setConnected('p1',true,socket);
  room.drainInputs();assert.equal(room.aggregateInput().pedal,false);
});

test('rejoining during play receives the current match snapshot', t => {
  const {room,start,socket,events}=setup(t);start();room.stepSim(1/60);
  events.length=0;room.setConnected('p3',true,socket);
  const snapshot=events.find(e=>e[0]==='game:state')?.[1];
  assert.equal(snapshot?.phase,'playing'); assert.equal(snapshot?.tick,1);
  assert.equal(snapshot?.matchId,room.matchId);
});


test('jump must be released even after the input heartbeat expires', t => {
  const {room,start,input}=setup(t);start();
  assert.equal(input('p3',1,'jump',true).jump,true);
  room.members.get('p3').lastInputAt=Date.now()-601;
  room.aggregateInput();
  assert.equal(input('p3',2,'jump',true).jump,false);
  input('p3',3,'jump',false);
  assert.equal(input('p3',4,'jump',true).jump,true);
});


test('teammate activity follows validated inputs and clears on disconnect',t=>{
  const {room,start,input,events}=setup(t);start();
  input('p1',1,'pedal',true);input('p2',1,'leanLeft',true);input('p3',1,'jump',true);
  events.length=0;room.broadcastState();
  assert.deepEqual(events.find(e=>e[0]==='game:state')?.[1].activity,{feet:true,body:'left',beak:true});
  input('p1',2,'pedal',false);input('p2',2,'leanRight',true);room.setConnected('p3',false);
  events.length=0;room.broadcastState();
  assert.deepEqual(events.find(e=>e[0]==='game:state')?.[1].activity,{feet:false,body:0,beak:false});
});
test('expired teammate input and old jump pulse do not remain active',t=>{
  const {room,start,input,events}=setup(t);start();input('p1',1,'pedal',true);input('p3',1,'jump',true);
  room.members.get('p1').lastInputAt=Date.now()-601;
  room.members.get('p3').lastJumpAt=Date.now()-421;
  events.length=0;room.broadcastState();
  assert.deepEqual(events.find(e=>e[0]==='game:state')?.[1].activity,{feet:false,body:0,beak:false});
});

test('finish preserves furthest progress after a checkpoint crash',t=>{
 const {room,start,events}=setup(t);start();const sim=room.sim;
 for(const body of [sim.chassis,sim.rear,sim.front])Matter.Body.translate(body,{x:2800,y:0});
 sim.step({pedal:false,lean:0,jump:false},1/60);const furthest=sim.progress();sim.crash();
 events.length=0;room.endMatch('lose','chase');
 assert.equal(events.find(e=>e[0]==='game:finish')?.[1].progress,furthest);
});
