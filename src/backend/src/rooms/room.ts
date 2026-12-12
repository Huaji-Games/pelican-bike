import { randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io';
import {
  MAX_PLAYERS,
  SNAPSHOT_INTERVAL,
  TICK_HZ,
  type ClientToServerEvents,
  type Countdown,
  type FinishResult,
  type InputAction,
  type InputMsg,
  type InterServerEvents,
  type MatchResult,
  type Player,
  type Role,
  type RoleActivity,
  type GameSnapshot,
  type RoomPhase,
  type PlayerOutfit,
  type RoleOutfits,
  type RoomView,
  type ServerToClientEvents,
  type SocketData,
  DEFAULT_OUTFIT,
  isBikeOutfit,
  isPelicanOutfit,
  roleOutfitsOf,
  sameOutfit,
} from '@pelicant/shared';
import { Simulation } from '../game/simulation';
import { DEFAULT_MAP_ID, availableMaps, loadMap } from '../game/maps';
import { PHYSICS } from '../game/config';
import { fail } from './errors';

export type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

interface Member {
  id: string;
  nickname: string;
  role: Role | '';
  ready: boolean;
  connected: boolean;
  outfit: PlayerOutfit;
  socket: GameSocket;
  pedal: boolean;
  leanLeft: boolean;
  leanRight: boolean;
  jumpQueued: boolean;
  jumpHeld: boolean;
  lastJumpAt: number;
  lastSeq: number;
  lastInputAt: number;
}

interface QueuedInput {
  playerId: string;
  msg: InputMsg;
}

const ACTION_ROLE: Record<InputAction, Role> = {
  pedal: 'feet',
  leanLeft: 'body',
  leanRight: 'body',
  jump: 'beak',
};

const COUNTDOWN_MS = 3000;
const INPUT_STALE_MS = 600;

export class Room {
  readonly code: string;

  private readonly members = new Map<string, Member>();
  private readonly order: string[] = [];
  private readonly inputs: QueuedInput[] = [];

  private hostId = '';
  private phase: RoomPhase = 'lobby';
  private sim: Simulation | null = null;
  private matchId = '';
  private tick = 0;
  private result: FinishResult | null = null;

  private countdown: Countdown | null = null;
  private countdownTimer: NodeJS.Timeout | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private lastTickAt = 0;
  private accumulator = 0;
  private closed = false;
  /** Course ladder: which courses exist, which one is selected, how many won. */
  private courseId = DEFAULT_MAP_ID;
  private readonly courses = availableMaps();
  private cleared = 0;

  constructor(code: string) {
    this.code = code;
  }

  view(): RoomView {
    const players: Player[] = [];
    for (const id of this.order) {
      const m = this.members.get(id);
      if (!m) continue;
      players.push({
        id: m.id,
        nickname: m.nickname,
        role: m.role,
        ready: m.ready,
        connected: m.connected,
        outfit: { ...m.outfit },
        host: id === this.hostId,
      });
    }
    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      players,
      courseId: this.courseId,
      courses: this.courses,
      cleared: this.cleared,
    };
  }

  addPlayer(playerId: string, socket: GameSocket, nickname: string): void {
    if (this.phase !== 'lobby') fail('game_in_progress', '对局已经开始，无法加入');
    if (this.members.size >= MAX_PLAYERS) fail('room_full', '房间已满');

    this.members.set(playerId, {
      id: playerId,
      nickname,
      role: '',
      ready: false,
      connected: true,
      outfit: { ...DEFAULT_OUTFIT },
      socket,
      pedal: false,
      leanLeft: false,
      leanRight: false,
      jumpQueued: false,
      jumpHeld: false,
      lastJumpAt: 0,
      lastSeq: 0,
      lastInputAt: 0,
    });
    this.order.push(playerId);
    if (!this.hostId) this.hostId = playerId;
    this.broadcastRoom();
  }

  removePlayer(playerId: string): boolean {
    const m = this.members.get(playerId);
    if (!m) return this.members.size === 0;

    if (this.phase === 'playing' || this.phase === 'countdown') {
      this.endMatch('abort', 'player_left');
    }

    this.members.delete(playerId);
    const index = this.order.indexOf(playerId);
    if (index >= 0) this.order.splice(index, 1);

    if (this.hostId === playerId) {
      const next = this.order.find((id) => this.members.get(id)?.connected);
      this.hostId = next ?? this.order[0] ?? '';
    }

    this.broadcastRoom();
    return this.members.size === 0;
  }

  setConnected(playerId: string, connected: boolean, socket?: GameSocket): boolean {
    const m = this.members.get(playerId);
    if (!m) return false;
    if (socket) {
      m.socket = socket;
      m.lastSeq = 0;
    }
    m.connected = connected;
    this.clearControls(m);
    for (let i = this.inputs.length - 1; i >= 0; i--) {
      if (this.inputs[i]!.playerId === playerId) this.inputs.splice(i, 1);
    }
    this.broadcastRoom();
    if (connected && socket) {
      if (this.countdown) socket.emit('game:countdown', this.countdown);
      if (this.sim) socket.emit('game:state', this.snapshotWithActivity());
      if (this.result) socket.emit('game:finish', this.result);
    }
    return true;
  }

  setRole(playerId: string, role: Role): void {
    if (this.phase !== 'lobby') fail('game_in_progress', '对局已经开始');
    const m = this.members.get(playerId);
    if (!m) fail('not_in_room', '你不在房间中');
    if (role !== 'feet' && role !== 'body' && role !== 'beak') {
      fail('role_invalid', '未知角色');
    }
    for (const other of this.members.values()) {
      if (other.id !== playerId && other.role === role) {
        fail('role_taken', '该角色已被选择');
      }
    }
    m.role = role;
    m.ready = false;
    this.broadcastRoom();
  }

  setReady(playerId: string, ready: boolean): void {
    if (this.phase !== 'lobby') fail('game_in_progress', '对局已经开始');
    const m = this.members.get(playerId);
    if (!m) fail('not_in_room', '你不在房间中');
    if (ready && !m.role) fail('role_unset', '请先选择角色');
    m.ready = ready;
    this.broadcastRoom();
  }

  /**
   * Change cosmetics. Lobby only, like roles: the race is painted once when the
   * snapshot with the outfits goes out, so a mid-race change would only affect
   * the player who made it. Either half of the pick can be sent alone.
   */
  setOutfit(playerId: string, patch: Partial<PlayerOutfit>): void {
    if (this.phase !== 'lobby') fail('game_in_progress', '对局已经开始');
    const m = this.members.get(playerId);
    if (!m) fail('not_in_room', '你不在房间中');
    if (patch === null || typeof patch !== 'object') fail('outfit_invalid', '未知涂装');
    if (patch.pelican !== undefined && !isPelicanOutfit(patch.pelican)) {
      fail('outfit_invalid', '未知的鹈鹕涂装');
    }
    if (patch.bike !== undefined && !isBikeOutfit(patch.bike)) {
      fail('outfit_invalid', '未知的单车涂装');
    }
    const next: PlayerOutfit = {
      pelican: patch.pelican ?? m.outfit.pelican,
      bike: patch.bike ?? m.outfit.bike,
    };
    if (sameOutfit(next, m.outfit)) return;
    m.outfit = next;
    this.broadcastRoom();
  }

  start(hostId: string): void {
    if (this.phase !== 'lobby') fail('game_in_progress', '对局已经开始');
    if (this.hostId !== hostId) fail('not_host', '只有房主可以开始游戏');
    if (this.members.size !== MAX_PLAYERS) fail('not_enough_players', '需要三名玩家');

    const roles = new Set<Role>();
    for (const m of this.members.values()) {
      if (!m.connected) fail('player_disconnected', '有玩家尚未连接');
      if (!m.role) fail('role_unset', '有玩家尚未选择角色');
      if (roles.has(m.role)) fail('role_taken', '角色重复');
      roles.add(m.role);
      if (!m.ready) fail('not_ready', '有玩家尚未准备');
    }

    const map = loadMap(this.courseId);
    if (!map) fail('map_error', '赛道加载失败');

    this.sim = new Simulation(map, PHYSICS);
    this.matchId = randomUUID();
    this.tick = 0;
    this.result = null;
    this.resetInputs();
    this.phase = 'countdown';

    const startAt = Date.now() + COUNTDOWN_MS;
    const countdown: Countdown = { matchId: this.matchId, startAt };
    this.countdown = countdown;

    this.broadcastRoom();
    this.broadcast('game:countdown', countdown);
    this.countdownTimer = setTimeout(() => this.beginPlay(), COUNTDOWN_MS);
  }

  rematch(playerId: string): void {
    if (this.phase !== 'finished') fail('not_finished', '当前不在结算阶段');
    if (!this.members.has(playerId)) fail('not_in_room', '你不在房间中');

    this.toLobby();
  }

  /**
   * Leave the current match and return to the lobby without giving up the seat.
   *
   * Valid from any phase: a rider who wants out mid-race should land back in the
   * room with their role intact, not be dropped from the team. An unfinished
   * match is aborted so the other riders are not left driving a half-live run.
   */
  quit(playerId: string): void {
    if (!this.members.has(playerId)) fail('not_in_room', '你不在房间中');
    if (this.phase === 'playing' || this.phase === 'countdown') {
      this.endMatch('abort', 'player_left');
    }
    this.toLobby();
  }

  /**
   * Advance the ladder. Only valid after a win; the room returns to the lobby
   * with the next course selected so the host can start it again.
   */
  nextCourse(playerId: string): void {
    if (this.phase !== 'finished') fail('not_finished', '当前不在结算阶段');
    if (!this.members.has(playerId)) fail('not_in_room', '你不在房间中');
    if (this.result?.result !== 'win') fail('not_cleared', '只有通关后才能进入下一关');

    this.cleared = Math.max(this.cleared, this.courses.indexOf(this.courseId) + 1);
    this.selectCourse(this.nextCourseOf(this.courseId) ?? this.courseId);
    this.toLobby();
  }

  /** Pick any course from the ladder. Open to everyone while testing. */
  selectCourse(courseId: string): void {
    if (!this.courses.includes(courseId)) fail('unknown_course', '没有这条赛道');
    if (this.phase === 'playing' || this.phase === 'countdown') {
      fail('game_in_progress', '对局进行中不能换赛道');
    }
    this.courseId = courseId;
    this.broadcastRoom();
  }

  private nextCourseOf(courseId: string): string | null {
    const index = this.courses.indexOf(courseId);
    return index >= 0 && index + 1 < this.courses.length ? this.courses[index + 1]! : null;
  }

  /**
   * Shared teardown back to the lobby: keeps the selected course.
   *
   * Everyone is put back to ready. Clicking "again" or "next" is the host
   * saying the whole team wants to keep going, so making each player re-confirm
   * readiness just adds a round of clicking between races.
   */
  private toLobby(): void {
    this.sim?.dispose();
    this.sim = null;
    this.matchId = '';
    this.tick = 0;
    this.result = null;
    this.phase = 'lobby';
    this.countdown = null;
    this.resetInputs();
    for (const m of this.members.values()) m.ready = m.connected && !!m.role;
    this.broadcastRoom();
  }

  input(playerId: string, msg: InputMsg): void {
    if (this.phase !== 'playing' || !msg ||
      !Object.hasOwn(ACTION_ROLE, msg.action) ||
      !Number.isSafeInteger(msg.seq) || msg.seq <= 0 ||
      typeof msg.pressed !== 'boolean') return;
    if (this.inputs.length > 512) this.inputs.shift();
    this.inputs.push({ playerId, msg });
  }

  getPhase(): RoomPhase {
    return this.phase;
  }

  isEmpty(): boolean {
    return this.members.size === 0;
  }

  close(): void {
    this.closed = true;
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.countdownTimer = null;
    this.tickTimer = null;
    this.sim?.dispose();
    this.sim = null;
  }

  private clearControls(m: Member, releaseJump = true): void {
    m.pedal = false;
    m.leanLeft = false;
    m.leanRight = false;
    m.jumpQueued = false;
    if (releaseJump) { m.jumpHeld = false; m.lastJumpAt = 0; }
    m.lastInputAt = 0;
  }

  private resetInputs(): void {
    this.inputs.length = 0;
    for (const m of this.members.values()) {
      this.clearControls(m);
      m.lastSeq = 0;
    }
  }

  private beginPlay(): void {
    if (this.closed || this.phase !== 'countdown' || !this.sim) return;
    this.phase = 'playing';
    this.countdown = null;
    this.resetInputs();
    this.broadcastRoom();
    this.broadcastState();

    this.lastTickAt = performance.now();
    this.accumulator = 0;
    this.tickTimer = setInterval(() => this.tickLoop(), 16);
  }

  private tickLoop(): void {
    if (this.closed || this.phase !== 'playing' || !this.sim) return;

    const now = performance.now();
    let frame = (now - this.lastTickAt) / 1000;
    this.lastTickAt = now;
    if (frame > 0.25) frame = 0.25;
    this.accumulator += frame;

    const step = 1 / TICK_HZ;
    let steps = 0;
    while (this.accumulator >= step && steps < 4) {
      this.stepSim(step);
      this.accumulator -= step;
      steps += 1;
      if (this.phase !== 'playing') return;
    }
    if (steps === 4) this.accumulator = 0;

  }

  private stepSim(dt: number): void {
    if (!this.sim) return;
    this.drainInputs();
    this.tick += 1;
    this.sim.step(this.aggregateInput(), dt);
    const outcome = this.sim.getOutcome();
    if (outcome) this.endMatch(outcome.result, outcome.reason);
    else if (this.tick % SNAPSHOT_INTERVAL === 0) this.broadcastState();
  }

  private drainInputs(): void {
    while (this.inputs.length > 0) {
      const ev = this.inputs.shift()!;
      const m = this.members.get(ev.playerId);
      if (!m || !m.connected) continue;
      if (ev.msg.seq > 0) {
        if (ev.msg.seq <= m.lastSeq) continue;
        m.lastSeq = ev.msg.seq;
      }
      if (ACTION_ROLE[ev.msg.action] !== m.role) continue;

      switch (ev.msg.action) {
        case 'pedal':
          m.pedal = ev.msg.pressed;
          break;
        case 'leanLeft':
          m.leanLeft = ev.msg.pressed;
          break;
        case 'leanRight':
          m.leanRight = ev.msg.pressed;
          break;
        case 'jump':
          if (ev.msg.pressed && !m.jumpHeld) { m.jumpQueued = true; m.lastJumpAt = Date.now(); }
          m.jumpHeld = ev.msg.pressed;
          break;
      }
      m.lastInputAt = Date.now();
    }
  }

  private aggregateInput(): { pedal: boolean; lean: number; jump: boolean } {
    let pedal = false;
    let lean = 0;
    let jump = false;
    const now = Date.now();

    for (const m of this.members.values()) {
      if (!m.connected || now - m.lastInputAt > INPUT_STALE_MS) {
        // Jump has no heartbeat: expiry must not count as releasing the key.
        this.clearControls(m, !m.connected);
        continue;
      }
      if (m.role === 'feet' && m.pedal) pedal = true;
      if (m.role === 'body') {
        if (m.leanLeft && !m.leanRight) lean = -1;
        else if (m.leanRight && !m.leanLeft) lean = 1;
      }
      if (m.role === 'beak' && m.jumpQueued) {
        jump = true;
        m.jumpQueued = false;
      }
    }
    return { pedal, lean, jump };
  }

  private endMatch(result: MatchResult, reason: string): void {
    if (this.phase === 'finished' || !this.sim) return;

    this.phase = 'finished';
    this.countdown = null;
    this.resetInputs();
    if (this.countdownTimer) clearTimeout(this.countdownTimer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.countdownTimer = null;
    this.tickTimer = null;

    const finish: FinishResult = {
      matchId: this.matchId,
      result,
      reason,
      elapsedMs: this.sim.getElapsedMs(),
      progress: this.sim.getFurthestProgress(),
      crashCount: this.sim.getCrashCount(),
      courseId: this.courseId,
      nextCourseId: result === 'win' ? this.nextCourseOf(this.courseId) : null,
      ladderComplete: result === 'win' && this.nextCourseOf(this.courseId) === null,
    };
    this.result = finish;
    const snap = this.snapshotWithActivity();
    const view = this.view();

    for (const m of this.members.values()) {
      m.socket.emit('game:finish', finish);
      m.socket.emit('game:state', snap);
      m.socket.emit('room:update', view);
    }
  }

  private snapshotWithActivity(): GameSnapshot {
    const snap = this.sim!.snapshot(this.matchId, this.tick, this.phase);
    snap.activity = this.roleActivity();
    snap.outfits = this.roleOutfits();
    return snap;
  }

  /** The outfit each seat rides with; empty roles keep the defaults. */
  private roleOutfits(): RoleOutfits {
    const entries: { role: Role | ''; outfit: PlayerOutfit }[] = [];
    for (const m of this.members.values()) {
      entries.push({ role: m.role, outfit: m.outfit });
    }
    return roleOutfitsOf(entries);
  }

  private roleActivity(): RoleActivity {
    const now = Date.now();
    const activity: RoleActivity = { feet: false, body: 0, beak: false };

    for (const m of this.members.values()) {
      if (!m.connected) continue;
      const fresh = now - m.lastInputAt <= INPUT_STALE_MS;

      if (m.role === 'feet' && fresh && m.pedal) activity.feet = true;
      if (m.role === 'body' && fresh) {
        if (m.leanLeft && !m.leanRight) activity.body = 'left';
        else if (m.leanRight && !m.leanLeft) activity.body = 'right';
      }
      // Jumps are one-shot, so keep the pill lit for a moment after the peck.
      if (m.role === 'beak' && now - m.lastJumpAt < 420) activity.beak = true;
    }

    return activity;
  }

  private broadcastState(): void {
    if (!this.sim) return;
    const snap = this.snapshotWithActivity();
    for (const m of this.members.values()) m.socket.emit('game:state', snap);
  }

  private broadcastRoom(): void {
    const view = this.view();
    for (const m of this.members.values()) m.socket.emit('room:update', view);
  }

  private broadcast(event: 'game:countdown', data: Countdown): void {
    for (const m of this.members.values()) m.socket.emit(event, data);
  }
}