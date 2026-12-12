import type { PlayerOutfit, RoleOutfits } from './outfits';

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
  /** Cosmetics; the room carries the pick so every screen paints the same bird. */
  outfit: PlayerOutfit;
}

export interface RoomView {
  code: string;
  phase: RoomPhase;
  hostId: string;
  players: Player[];
  /** Course being played, and the whole ladder in order. */
  courseId: string;
  courses: string[];
  /** How many courses the room has already won this session. */
  cleared: number;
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

/** Why the bike went back to the checkpoint. These are deaths, not losses;
 *  losing is only when the pursuer catches the team. A bomb is not in this list
 *  on purpose: it throws the bike without killing it. */
export type CrashReason =
  | 'head_impact'
  | 'overturn'
  | 'fall'
  | 'spikes';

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
  lastCrashReason: CrashReason | null;
  /** Milliseconds left of the frozen "you died" beat; 0 when riding normally. */
  deathHoldMs: number;
  /** True while a bomb blast is throwing the bike. Not a death. */
  blasted: boolean;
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
  /** Who wears what, resolved per role so the renderer needs no room view. */
  outfits?: RoleOutfits;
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
  /** Course that was just played, and what comes next (null when it was last). */
  courseId: string;
  nextCourseId: string | null;
  /** True once every course in the ladder has been won. */
  ladderComplete: boolean;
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

/** One fixed backdrop for the whole course. A course is a single place, so the
 *  scenery never cross-fades halfway through a run. */
export type Biome = 'beach' | 'forest';

export interface Obstacle {
  /**
   * tall   — a high barrier: clear it by standing upright (tall hop, no reach).
   * spikes — a bed of spikes: touching it kills, so it must be cleared outright.
   * bomb   — an explosive: a clean hop over it is fine, clipping it throws the
   *          pelican a long way and usually ends the run.
   * The rest are the original terrain furniture.
   */
  type: 'rock' | 'bomb' | 'reef' | 'driftwood' | 'tide' | 'root' | 'log' | 'thorns' | 'tall' | 'spikes';
  cycleMs?: number;
  activeMs?: number;
  warningMs?: number;
  offsetMs?: number;
  /** Where the obstacle stands along the course. Everything else about its
   *  placement — height above the road and the angle it leans at — is derived
   *  from the terrain, so an obstacle dropped on a slope sits on the slope
   *  instead of hovering or being buried. */
  x: number;
  /** Footprint along the road, and how far it sticks up from the road surface. */
  width: number;
  height: number;
}

/**
 * An obstacle resolved against the terrain: where its centre is, and how far it
 * is rotated to lie flat on the road. The server builds physics bodies from
 * this and the client draws the same numbers, so what you see is exactly what
 * you hit.
 */
export interface PlacedObstacle {
  obstacle: Obstacle;
  /** Centre of the obstacle's footprint, on the road surface. */
  x: number;
  y: number;
  /** Road angle under the obstacle, in radians (positive = downhill to the right). */
  angle: number;
  /** How far to slide up along the road normal to stand on the surface. */
  width: number;
  height: number;
}

/** Ground height at an x, read straight from the terrain segments. */
export function groundHeightAt(terrain: Segment[], x: number): number | null {
  for (const seg of terrain) {
    const lo = Math.min(seg.from.x, seg.to.x);
    const hi = Math.max(seg.from.x, seg.to.x);
    if (x < lo || x > hi || seg.to.x === seg.from.x) continue;
    const t = (x - seg.from.x) / (seg.to.x - seg.from.x);
    return seg.from.y + t * (seg.to.y - seg.from.y);
  }
  return null;
}

/** Road angle at an x, in radians. 0 when the point is off the terrain. */
export function slopeAt(terrain: Segment[], x: number): number {
  for (const seg of terrain) {
    const lo = Math.min(seg.from.x, seg.to.x);
    const hi = Math.max(seg.from.x, seg.to.x);
    if (x < lo || x > hi) continue;
    return Math.atan2(seg.to.y - seg.from.y, seg.to.x - seg.from.x);
  }
  return 0;
}

/**
 * Resolve an obstacle against the road.
 *
 * Only `x` is authored. The road under that point decides the height, and the
 * road's slope decides the rotation, so the same data works on flat ground and
 * on a 30-degree climb. Both edges are sampled and the *lower* one wins: an
 * obstacle spanning a convex crest then sits with its base touching the lowest
 * of its footprint instead of floating over the seam.
 */
export function placeObstacle(terrain: Segment[], obstacle: Obstacle): PlacedObstacle {
  const centreX = obstacle.x + obstacle.width / 2;
  // The road between two samples is a straight line, so putting the base at the
  // centre's ground height and rotating by the centre's slope lays the obstacle
  // exactly onto the road. Sampling only the centre is also what keeps the art
  // and the physics body agreeing: both are centred on this single point.
  const ground = groundHeightAt(terrain, centreX);
  const angle = slopeAt(terrain, centreX);
  return {
    obstacle,
    x: centreX,
    // No terrain under the footprint: fall back to 0 so a hand-written map still
    // produces something drawable instead of NaN.
    y: ground ?? 0,
    angle,
    width: obstacle.width,
    height: obstacle.height,
  };
}

/** Resolve every obstacle in a map. */
export function placeObstacles(terrain: Segment[], obstacles: Obstacle[]): PlacedObstacle[] {
  return obstacles.map((o) => placeObstacle(terrain, o));
}

export interface GameMap {
  id: string;
  name: string;
  /** Single backdrop for the entire course. */
  biome: Biome;
  spawn: Point;
  finishX: number;
  terrain: Segment[];
  obstacles: Obstacle[];
  checkpoints: number[];
}

/** Terrain rows are stored as `[x1, y1, x2, y2]` to keep the map files small. */
export type RawSegment = [number, number, number, number];

export type RawGameMap = Omit<GameMap, 'terrain'> & {
  terrain: RawSegment[] | Segment[];
};

/**
 * Expand compact terrain rows into points.
 *
 * The generator writes flat arrays so a course is one line per segment instead
 * of a pretty-printed object tree; every consumer goes through this so the rest
 * of the code only ever sees `{from, to}` segments.
 */
export function inflateMap(raw: RawGameMap): GameMap {
  const terrain = raw.terrain.map((seg): Segment => {
    if (Array.isArray(seg)) {
      return { from: { x: seg[0], y: seg[1] }, to: { x: seg[2], y: seg[3] } };
    }
    return seg;
  });
  return { ...raw, terrain } as GameMap;
}

export const MAX_PLAYERS = 3;
export const ROOM_CODE_LENGTH = 6;
export const DEFAULT_MAP_ID = 'coast-01';
export const SNAPSHOT_INTERVAL = 3; // ticks, 20 Hz at 60 Hz
export const TICK_HZ = 60;
