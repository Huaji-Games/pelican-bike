import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/backend/src/rooms/room';
import { DEFAULT_OUTFIT, normalizeOutfit, outfitKey } from '../src/shared/src/outfits';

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

test('the snapshot reports every seat, for the lobby preview', (t) => {
  // The race itself paints the local player's own set, but the room still
  // carries all three so the lobby can show who is wearing what.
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

test('a pick made before joining still reaches the race snapshot', (t) => {
  // The home page only stores a pick locally; the room starts every seat on the
  // defaults, so the client has to announce it on entry. This is the whole
  // point of the feature: what the player chose outside a room has to be what
  // they see in game, not a silent revert to the default skin.
  const { room } = setup(t);
  room.setOutfit('p2', { pelican: 'coral', bike: 'rose' });
  startRace(room);
  const snap = room.snapshotWithActivity();
  assert.deepEqual(snap.outfits?.body, { pelican: 'coral', bike: 'rose' });
});

test('announcing an outfit that is already the default is harmless', (t) => {
  // The client pushes unconditionally on entry rather than only on a mismatch,
  // so the no-op path has to stay safe.
  const { room } = setup(t);
  assert.doesNotThrow(() => room.setOutfit('p1', { ...DEFAULT_OUTFIT }));
  startRace(room);
  assert.deepEqual(room.snapshotWithActivity().outfits?.feet, DEFAULT_OUTFIT);
});

test('an outfit is one whole set, and its key identifies that set', () => {
  // Cosmetics are chosen as a set (pelican + bike) on the home page, and the
  // renderer keys its baked textures off exactly that pair. Two players who
  // pick the same pelican but different bikes must bake differently, and the
  // same pair must key the same so textures are reused rather than rebuilt.
  const a = { pelican: 'mint', bike: 'rose' };
  const b = { pelican: 'mint', bike: 'ice' };
  assert.notEqual(outfitKey(a), outfitKey(b));
  assert.equal(outfitKey(a), outfitKey({ ...a }), 'the same set must key the same');
  assert.equal(outfitKey(a), 'mint.rose', 'the key is pelican.bike');
  // An unknown id normalises rather than poisoning the key.
  assert.equal(outfitKey({ pelican: 'nope', bike: 'rose' }), `${DEFAULT_OUTFIT.pelican}.rose`);
  assert.equal(outfitKey(undefined), `${DEFAULT_OUTFIT.pelican}.${DEFAULT_OUTFIT.bike}`);
});
