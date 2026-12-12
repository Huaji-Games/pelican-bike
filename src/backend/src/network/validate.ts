import type { InputAction, InputMsg, PlayerOutfit, Role } from '@pelicant/shared';

// Socket.IO payloads are typed at compile time but arrive as untrusted JSON.
// These helpers keep the shape checks close to the network boundary so the room
// manager only ever sees well-formed values, without pulling in a schema lib.

const ROLES: readonly Role[] = ['feet', 'body', 'beak'];
const ACTIONS: readonly InputAction[] = ['pedal', 'leanLeft', 'leanRight', 'jump'];

export type Parsed<T> = { ok: true; value: T } | { ok: false };

const invalid = { ok: false } as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(payload: Record<string, unknown>, key: string, max: number): Parsed<string> {
  const value = payload[key];
  if (typeof value !== 'string' || value.length > max) return invalid;
  return { ok: true, value };
}

export function readCreate(payload: unknown): Parsed<string> {
  if (!isRecord(payload)) return invalid;
  return stringField(payload, 'nickname', 256);
}

export function readJoin(payload: unknown): Parsed<{ code: string; nickname: string }> {
  if (!isRecord(payload)) return invalid;
  const code = stringField(payload, 'code', 32);
  if (!code.ok) return invalid;
  const nickname = stringField(payload, 'nickname', 256);
  if (!nickname.ok) return invalid;
  return { ok: true, value: { code: code.value, nickname: nickname.value } };
}

export function readResume(payload: unknown): Parsed<string> {
  if (!isRecord(payload)) return invalid;
  return stringField(payload, 'token', 128);
}

export function readRole(payload: unknown): Parsed<Role> {
  if (!isRecord(payload)) return invalid;
  const role = payload.role;
  if (typeof role !== 'string' || !ROLES.includes(role as Role)) return invalid;
  return { ok: true, value: role as Role };
}

export function readReady(payload: unknown): Parsed<boolean> {
  if (!isRecord(payload)) return invalid;
  return typeof payload.ready === 'boolean'
    ? { ok: true, value: payload.ready }
    : invalid;
}

export function readOutfit(payload: unknown): Parsed<Partial<PlayerOutfit>> {
  // An empty or missing payload clears nothing; the room treats it as a no-op.
  if (payload === undefined || payload === null) return { ok: true, value: {} };
  if (!isRecord(payload)) return invalid;

  const patch: Partial<PlayerOutfit> = {};
  for (const key of ['pelican', 'bike'] as const) {
    const value = payload[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 64) return invalid;
    patch[key] = value;
  }
  return { ok: true, value: patch };
}

export function readCourse(payload: unknown): Parsed<string> {
  if (!isRecord(payload)) return invalid;
  return stringField(payload, 'courseId', 64);
}

export function readInput(msg: unknown): Parsed<InputMsg> {
  if (!isRecord(msg)) return invalid;
  const { action, seq, pressed } = msg;
  if (typeof action !== 'string' || !ACTIONS.includes(action as InputAction)) return invalid;
  if (!Number.isSafeInteger(seq) || (seq as number) <= 0) return invalid;
  if (typeof pressed !== 'boolean') return invalid;
  return { ok: true, value: { seq: seq as number, action: action as InputAction, pressed } };
}
