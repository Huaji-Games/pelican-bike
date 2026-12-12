import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/backend/src/rooms/room';
import { DEFAULT_OUTFIT, normalizeOutfit } from '../src/shared/src/outfits';

/**
 * Outfits are cosmetic, so the contract worth testing is the trip: a pick is
 * validated, it reaches everyone's room view, and it reaches the renderer in
 * the per-role map the snapshot carries. A bad id has to be refused rather than
 * quietly replaced by a default, otherwise a typo in the client looks like a
 * working feature until somebody notices the skin never changes.
 */
function setup(t: any) {
  const room: any = new Room('123456');
  const events: any[][] = [];
  const socket: any = { emit: (...args: any[]) => events.push(args) };
  const seats = [
    ['p1', 'feet'],
    ['p2', 'body'],
    ['p3', 'beak'],
  ] as const;
  for (const [id, role] of seats) {
    room.addPlayer(id, socket, id);
    room.setRole(id, role);
    room.setReady(id, true);
  }
  t.after(() => room.close());
  return { room, events };
}

function startRace(room: any): void {
  room.start('p1');
  clearTimeout(room.countdownTimer);
  room.beginPlay();
  clearInterval(room.tickTimer);
}

test('everyone starts in the default outfit', (t) => {
  const { room } = setup(t);
  const players = room.view().players;
  assert.equal(players.length, 3);
  for (const player of players) assert.deepEqual(player.outfit, DEFAULT_OUTFIT);
});

test('a pick lands in the room view that everyone receives', (t) => {
  const { room, events } = setup(t);
  events.length = 0;

  room.setOutfit('p2', { pelican: 'night', bike: 'leaf' });

  const updates = events.filter((e) => e[0] === 'room:update');
  assert.ok(updates.length > 0, 'the room was not broadcast');
  const broadcast = updates[updates.length - 1]![1];
  const changed = broadcast.players.find((p: any) => p.id === 'p2');
  assert.deepEqual(changed.outfit, { pelican: 'night', bike: 'leaf' });
  // Untouched half of the pick and untouched players stay put.
  assert.equal(broadcast.players.find((p: any) => p.id === 'p1').outfit.pelican, 'snow');
  assert.deepEqual(room.view().players.find((p: any) => p.id === 'p2').outfit, {
    pelican: 'night',
    bike: 'leaf',
  });
});

test('half a pick only changes that half', (t) => {
  const { room } = setup(t);
  room.setOutfit('p3', { bike: 'rose' });
  room.setOutfit('p3', { pelican: 'mint' });
  assert.deepEqual(room.view().players.find((p: any) => p.id === 'p3').outfit, {
    pelican: 'mint',
    bike: 'rose',
  });
});

test('unknown outfit ids are refused', (t) => {
  const { room } = setup(t);
  for (const patch of [{ pelican: 'neon' }, { bike: 'neon' }, { bike: 7 }]) {
    assert.throws(
      () => room.setOutfit('p1', patch as any),
      (err: any) => err.code === 'outfit_invalid',
      `patch ${JSON.stringify(patch)} was accepted`,
    );
  }
});

test('the snapshot paints every role', (t) => {
  const { room } = setup(t);
  room.setOutfit('p1', { bike: 'rose' });
  room.setOutfit('p3', { pelican: 'mint', bike: 'ink' });
  startRace(room);

  const snap = room.snapshotWithActivity();
  assert.equal(snap.outfits.feet.bike, 'rose');
  assert.equal(snap.outfits.beak.pelican, 'mint');
  assert.equal(snap.outfits.beak.bike, 'ink');
  // The body player never picked, so they ride the defaults.
  assert.deepEqual(snap.outfits.body, DEFAULT_OUTFIT);
});

test('outfits are locked once the race starts', (t) => {
  const { room } = setup(t);
  startRace(room);
  assert.throws(
    () => room.setOutfit('p1', { bike: 'ice' }),
    (err: any) => err.code === 'game_in_progress',
  );
});

test('normalizing never yields an id outside the catalog', () => {
  assert.deepEqual(normalizeOutfit({ pelican: 'nope', bike: 'rose' }), {
    pelican: DEFAULT_OUTFIT.pelican,
    bike: 'rose',
  });
  assert.deepEqual(normalizeOutfit(null), DEFAULT_OUTFIT);
  assert.deepEqual(normalizeOutfit(undefined), DEFAULT_OUTFIT);
});
