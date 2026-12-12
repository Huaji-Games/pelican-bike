import { browser } from '$app/env';
import { derived, get, writable } from 'svelte/store';
import type {
  Countdown,
  FinishResult,
  GameMap,
  GameSnapshot,
  PlayerOutfit,
  Role,
  RoomView,
  SessionInfo,
} from '@pelicant/shared';
import { getSocket, request } from '#lib/net/socket.ts';
import { appearance, hydrateAppearance } from './appearance.ts';

const TOKEN_KEY = 'pelicant.token';

export const connected = writable(false);
export const sessionReady = writable(false);
export const leavingRoom = writable(false);
export const playerId = writable<string | null>(null);
export const room = writable<RoomView | null>(null);
export const snapshot = writable<GameSnapshot | null>(null);
export const finish = writable<FinishResult | null>(null);
export const countdown = writable<Countdown | null>(null);
export const error = writable<string | null>(null);
/** The course being played; carries the single backdrop theme for the run. */
export const courseMap = writable<GameMap | null>(null);

export const me = derived(
  [room, playerId],
  ([$room, $playerId]) => $room?.players.find((p) => p.id === $playerId) ?? null,
);

let token: string | null = null;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : '操作失败，请重试';
}

function applySession(info: SessionInfo): void {
  sessionStorage.setItem(TOKEN_KEY, info.token);
  token = info.token;
  playerId.set(info.playerId);
  room.set(info.room);
}

function clearSession(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  token = null;
  playerId.set(null);
  room.set(null);
  snapshot.set(null);
  finish.set(null);
  countdown.set(null);
}

async function resume(): Promise<void> {
  if (!token) {
    sessionReady.set(true);
    return;
  }
  try {
    const info = await request<SessionInfo>((ack) =>
      getSocket().emit('session:resume', { token: token ?? '' }, ack),
    );
    applySession(info);
  } catch {
    clearSession();
  } finally {
    sessionReady.set(true);
  }
}

let initialized = false;

/** Wire socket events once, from the root layout's onMount. */
export function initGame(): void {
  if (!browser || initialized) return;
  initialized = true;

  const socket = getSocket();
  token = sessionStorage.getItem(TOKEN_KEY);
  connected.set(socket.connected);

  socket.on('connect', () => {
    connected.set(true);
    void resume();
  });
  socket.on('disconnect', () => { connected.set(false); sessionReady.set(false); });

  socket.on('room:update', (next) => {
    room.set(next);
    if (next.phase === 'lobby') {
      snapshot.set(null);
      finish.set(null);
      countdown.set(null);
      void announceOutfit(next);
    }
  });

  socket.on('game:countdown', (next) => {
    countdown.set(next);
    snapshot.set(null);
    finish.set(null);
  });

  socket.on('game:state', (next) => snapshot.set(next));
  socket.on('game:finish', (next) => finish.set(next));
  socket.on('error', (next) => error.set(next.message));

  if (socket.connected) {
    connected.set(true);
    void resume();
  }
}

export async function createRoom(nickname: string): Promise<void> {
  error.set(null);
  try {
    clearSession();
    const info = await request<SessionInfo>((ack) =>
      getSocket().emit('room:create', { nickname }, ack),
    );
    applySession(info);
  } catch (err) {
    error.set(messageOf(err));
  }
}

export async function joinRoom(code: string, nickname: string): Promise<void> {
  error.set(null);
  try {
    clearSession();
    const info = await request<SessionInfo>((ack) =>
      getSocket().emit('room:join', { code, nickname }, ack),
    );
    applySession(info);
  } catch (err) {
    error.set(messageOf(err));
  }
}

export async function chooseRole(role: Role): Promise<void> {
  error.set(null);
  try {
    await request<null>((ack) => getSocket().emit('player:role', { role }, ack));
  } catch (err) {
    error.set(messageOf(err));
  }
}

export async function setReady(ready: boolean): Promise<void> {
  error.set(null);
  try {
    await request<null>((ack) => getSocket().emit('player:ready', { ready }, ack));
  } catch (err) {
    error.set(messageOf(err));
  }
}

/**
 * Re-announce the saved outfit when the room disagrees with it.
 *
 * The pick is normally pushed right after joining, but a restored session or a
 * direct /lobby load can reach the lobby without that push ever happening, and
 * then the others keep seeing the defaults. The flag keeps this a one-shot
 * repair per room, so a pick the server refuses can never turn into a loop.
 */
let announcedRoom = '';

async function announceOutfit(view: RoomView): Promise<void> {
  if (announcedRoom === view.code) return;
  const mine = view.players.find((p) => p.id === get(playerId));
  if (!mine) return;
  announcedRoom = view.code;
  hydrateAppearance();
  const local = get(appearance);
  // Always push on entry rather than only when the ids differ. The server starts
  // every seat on the defaults, so a player who also happens to be wearing the
  // default would otherwise never announce, and any other mismatch had to be
  // discovered by a later broadcast.
  await pushOutfit(local);
}

/**
 * Tell the room what this player is wearing.
 *
 * Best effort by design: cosmetics must never block joining or starting, and
 * the lobby calls this on mount, before the player has asked for anything. It
 * still surfaces the server's refusal, because a pick outside the catalog means
 * the client and the server disagree about what exists.
 */
export async function pushOutfit(patch: Partial<PlayerOutfit>): Promise<void> {
  if (get(room)?.phase !== 'lobby') return;
  try {
    await request<null>((ack) => getSocket().emit('player:outfit', patch, ack));
  } catch (err) {
    error.set(messageOf(err));
  }
}

export async function startGame(): Promise<void> {
  error.set(null);
  try {
    await request<null>((ack) => getSocket().emit('game:start', ack));
  } catch (err) {
    error.set(messageOf(err));
  }
}

export async function rematch(): Promise<void> {
  await resetToLobby((ack) => getSocket().emit('game:rematch', ack));
}

/**
 * Leave the current match and go back to the lobby, keeping the seat.
 *
 * This is what the in-game exit button means: riders want out of the race, not
 * out of the team. `leaveRoom` is still there for the real "quit the room"
 * action on the lobby screen.
 */
export async function quitMatch(): Promise<void> {
  await resetToLobby((ack) => getSocket().emit('game:quit', ack));
}

/** Advance the ladder after a win: the room picks the next course. */
export async function nextCourse(): Promise<void> {
  await resetToLobby((ack) => getSocket().emit('game:next', ack));
}

/** Pick a specific course in the ladder. */
export async function chooseCourse(courseId: string): Promise<void> {
  error.set(null);
  try {
    await request<null>((ack) => getSocket().emit('game:course', { courseId }, ack));
  } catch (err) {
    error.set(messageOf(err));
  }
}

async function resetToLobby(send: (ack: (res: any) => void) => void): Promise<void> {
  error.set(null);
  try {
    await request<null>(send);
    finish.set(null);
    snapshot.set(null);
    countdown.set(null);
  } catch (err) {
    error.set(messageOf(err));
  }
}

export async function leaveRoom(): Promise<void> {
  try {
    await request<{ ok: true }>((ack) => getSocket().emit('room:leave', ack));
  } catch {
    // leaving is best effort; clear local state regardless
  }
  clearSession();
}

export function dismissError(): void {
  error.set(null);
}
