export type Role = 'feet' | 'body' | 'beak';

export const ROLES: Role[] = ['feet', 'body', 'beak'];

export interface RoleMeta {
  label: string;
  short: string;
  ability: string;
  color: string;
}

export const ROLE_META: Record<Role, RoleMeta> = {
  feet: { label: '脚', short: 'P1', ability: '踩踏驱动，决定速度', color: '#0284c7' },
  body: { label: '身体', short: 'P2', ability: '前倾后仰，控制平衡', color: '#558b2f' },
  beak: { label: '嘴', short: 'P3', ability: '戳地跳跃，越过障碍', color: '#b45309' },
};

export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'finished';

export interface Player {
  id: string;
  nickname: string;
  role: Role | '';
  ready: boolean;
  connected: boolean;
  host: boolean;
}

export interface RoomView {
  code: string;
  phase: RoomPhase;
  hostId: string;
  players: Player[];
}

export type InputAction = 'pedal' | 'leanLeft' | 'leanRight' | 'jump';

export interface InputMsg {
  seq: number;
  action: InputAction;
  pressed: boolean;
}

export interface WheelSnapshot {
  x: number;
  y: number;
  angle: number;
}

export type JumpStatus = 'ready' | 'airborne' | 'cooldown' | 'no_support' | 'resetting';

export interface BikeSnapshot {
  x: number;
  y: number;
  angle: number;
  frontWheel: WheelSnapshot;
  rearWheel: WheelSnapshot;
  lean: number;
  grounded: boolean;
  jumpEfficiency: number;
  speed: number;
  canJump: boolean;
  jumpStatus: JumpStatus;
  jumpCooldownMs: number;
  jumpCount: number;
  slope: number;
  descentRisk: 'safe' | 'caution' | 'danger';
  lastCrashReason: 'hard_landing' | 'overspeed_descent' | 'head_impact' | 'overturn' | 'fall' | null;
  hazardHits: number;
  hazardImpact: 'tide' | 'thorns' | null;
}

export interface RoleActivity {
  feet: boolean;
  body: 'left' | 'right' | 0;
  beak: boolean;
}

export interface GameSnapshot {
  matchId: string;
  tick: number;
  serverTime: number;
  bike: BikeSnapshot;
  activity?: RoleActivity;
  chaseX: number;
  progress: number;
  crashCount: number;
  elapsedMs: number;
  phase: RoomPhase;
}

export interface Countdown {
  matchId: string;
  startAt: number;
}

export type MatchResult = 'win' | 'lose' | 'abort';

export interface FinishResult {
  matchId: string;
  result: MatchResult;
  reason: string;
  elapsedMs: number;
  progress: number;
  crashCount: number;
}

export interface SessionInfo {
  room: RoomView;
  token: string;
  playerId: string;
}

export interface ErrorMessage {
  code: string;
  message: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface Segment {
  from: Point;
  to: Point;
}

export interface Obstacle {
  type: 'rock' | 'bomb' | 'reef' | 'driftwood' | 'tide' | 'root' | 'log' | 'thorns';
  cycleMs?: number;
  activeMs?: number;
  warningMs?: number;
  offsetMs?: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GameMap {
  id: string;
  name: string;
  spawn: Point;
  finishX: number;
  terrain: Segment[];
  obstacles: Obstacle[];
  checkpoints: number[];
}

export const MAX_PLAYERS = 3;
export const ROOM_CODE_LENGTH = 6;
export const DEFAULT_MAP_ID = 'mountain-01';
export const SNAPSHOT_INTERVAL = 3; // ticks, 20 Hz at 60 Hz
export const TICK_HZ = 60;