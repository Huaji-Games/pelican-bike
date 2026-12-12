/**
 * Room flow: the multiplayer contract between the three roles. These are the
 * things that silently ruin a match, so they stay: held-key latching, a rematch
 * that starts clean, and the countdown not leaking input into the race.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { Room } from '../src/backend/src/rooms/room';

function setup(t:any) {
  const room:any = new Room('123456');
  const events:any[][] = [];
  const socket:any = { emit: (...args:any[]) => events.push(args) };
  for (const [id, role] of [['p1','feet'],['p2','body'],['p3','beak']]) {
    room.addPlayer(id, socket, id); room.setRole(id, role); room.setReady(id, true);
  }
  t.after(() => room.close());
  const start = () => { room.start('p1'); clearTimeout(room.countdownTimer); room.beginPlay(); clearInterval(room.tickTimer); };
  const input = (id:string, seq:number, action:string, pressed:boolean) => {
    room.input(id, {seq, action, pressed}); room.drainInputs(); return room.aggregateInput();
  };
  return { room, events, socket, start, input };
}

test('a held jump packet cannot re-fire until the key is released', t => {  const { start, input } = setup(t); start();
  assert.equal(input('p3',1,'jump',true).jump, true);
  assert.equal(input('p3',2,'jump',true).jump, false, 'holding must not machine-gun the jump');
  input('p3',3,'jump',false);
  assert.equal(input('p3',4,'jump',true).jump, true, 'releasing and pressing again must work');
});

test('a rematch starts with no held controls and accepts sequence one', t => {
  const { room, start, input } = setup(t); start();
  input('p1',100,'pedal',true);
  room.endMatch('abort','player_left'); room.rematch('p1');
  for (const id of ['p1','p2','p3']) room.setReady(id,true);
  start();
  assert.equal(room.aggregateInput().pedal, false, 'the old pedal must not survive a rematch');
  assert.equal(input('p1',1,'pedal',true).pedal, true, 'a fresh match must accept a low sequence number');
});

test('countdown controls never leak into the race', t => {
  const { room, input } = setup(t); room.start('p1');
  assert.equal(input('p1',1,'pedal',true).pedal, false);
});

test('input from a disconnected player is dropped, not replayed', t => {
  const { room, start, socket } = setup(t); start();
  room.input('p1',{seq:100,action:'pedal',pressed:true});
  room.setConnected('p1',false); room.setConnected('p1',true,socket);
  room.drainInputs();
  assert.equal(room.aggregateInput().pedal, false);
});

test('malformed input never reaches the bike', t => {
  const { room, start, input } = setup(t); start();
  for (const msg of [null,{}, {seq:0,action:'pedal',pressed:true}, {seq:1,action:'pedal',pressed:'yes'}, {seq:NaN,action:'pedal',pressed:true}]) {
    assert.doesNotThrow(() => room.input('p1', msg));
  }
  room.drainInputs();
  assert.equal(room.aggregateInput().pedal, false);
  assert.equal(input('p1',2,'pedal',true).pedal, true, 'a valid input still works afterwards');
});

test('a finished match reports the furthest progress, not the respawned position', t => {
  const { room, start, events } = setup(t); start();
  const sim = room.sim;
  for (const body of [sim.chassis,sim.rear,sim.front]) Matter.Body.translate(body,{x:2800,y:0});
  sim.step({pedal:false,lean:0,jump:false},1/60);
  const furthest = sim.progress();
  sim.crash();
  events.length = 0;
  room.endMatch('lose','chase');
  assert.equal(events.find((e) => e[0]==='game:finish')?.[1].progress, furthest,
    'dying must not erase the progress the team actually reached');
});

test('quitting mid-race returns to the lobby and keeps the seat', t => {
  // The in-game exit button must not drop the player from the team: they asked
  // to leave the match, not to leave the room.
  const { room, start } = setup(t); start();
  assert.equal(room.view().phase, 'playing');

  room.quit('p1');

  const view = room.view();
  assert.equal(view.phase, 'lobby', 'the room must fall back to the lobby');
  assert.equal(view.players.length, 3, 'the seat must survive the quit');
  assert.equal(view.players.find((p: any) => p.id === 'p1')?.role, 'feet', 'and so must the role');
});

test('quitting from the lobby is a harmless no-op', t => {
  // The same button is reachable via a restored session, so the already-in-lobby
  // path has to be safe rather than throwing.
  const { room } = setup(t);
  assert.doesNotThrow(() => room.quit('p1'));
  assert.equal(room.view().phase, 'lobby');
  assert.equal(room.view().players.length, 3);
});
