import { randomInt, randomUUID } from 'node:crypto';
import type { InputMsg, PlayerOutfit, Role, SessionInfo } from '@pelicant/shared';
import { Room, type GameSocket } from './room';
import { fail } from './errors';

const DISCONNECT_GRACE_MS = 15000;

interface Session {
  token: string;
  playerId: string;
  socketId: string;
  roomCode: string;
  connected: boolean;
  grace: NodeJS.Timeout | null;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly bySocket = new Map<string, Session>();
  private readonly sessions = new Map<string, Session>();

  constructor(private readonly maxRooms = 200) {}

  create(socket: GameSocket, nickname: string): SessionInfo {
    const name = normalizeNickname(nickname);
    if (this.bySocket.has(socket.id)) fail('already_in_room', '你已经在房间中');
    if (this.rooms.size >= this.maxRooms) fail('server_busy', '房间数量已达上限，请稍后再试');

    const code = this.newCode();
    const room = new Room(code);
    const playerId = `p_${randomUUID()}`;
    room.addPlayer(playerId, socket, name);

    const session: Session = {
      token: randomUUID(),
      playerId,
      socketId: socket.id,
      roomCode: code,
      connected: true,
      grace: null,
    };
    this.rooms.set(code, room);
    this.bySocket.set(socket.id, session);
    this.sessions.set(session.token, session);

    return { room: room.view(), token: session.token, playerId };
  }

  join(socket: GameSocket, rawCode: string, nickname: string): SessionInfo {
    const code = normalizeCode(rawCode);
    const name = normalizeNickname(nickname);
    if (this.bySocket.has(socket.id)) fail('already_in_room', '你已经在房间中');

    const room = this.rooms.get(code);
    if (!room) fail('room_not_found', '房间不存在');

    const playerId = `p_${randomUUID()}`;
    room.addPlayer(playerId, socket, name);

    const session: Session = {
      token: randomUUID(),
      playerId,
      socketId: socket.id,
      roomCode: code,
      connected: true,
      grace: null,
    };
    this.bySocket.set(socket.id, session);
    this.sessions.set(session.token, session);

    return { room: room.view(), token: session.token, playerId };
  }

  resume(socket: GameSocket, token: string): SessionInfo {
    const session = this.sessions.get(token);
    if (!session) fail('session_expired', '会话已过期，请重新加入');
    if (session.connected) fail('session_in_use', '该会话仍在线');
    if (this.bySocket.has(socket.id)) fail('already_in_room', '你已经在房间中');

    const room = this.rooms.get(session.roomCode);
    if (!room) {
      this.sessions.delete(token);
      fail('room_not_found', '房间已关闭');
    }
    if (session.grace) {
      clearTimeout(session.grace);
      session.grace = null;
    }
    if (session.socketId) this.bySocket.delete(session.socketId);

    if (!room.setConnected(session.playerId, true, socket)) {
      this.sessions.delete(token);
      fail('session_expired', '玩家已离开房间');
    }

    session.socketId = socket.id;
    session.connected = true;
    this.bySocket.set(socket.id, session);

    return { room: room.view(), token, playerId: session.playerId };
  }

  disconnect(socketId: string): void {
    const session = this.bySocket.get(socketId);
    if (!session) return;

    this.bySocket.delete(socketId);
    session.socketId = '';
    session.connected = false;

    this.rooms.get(session.roomCode)?.setConnected(session.playerId, false);
    if (session.grace) clearTimeout(session.grace);
    session.grace = setTimeout(() => this.expire(session), DISCONNECT_GRACE_MS);
  }

  leave(socketId: string): void {
    const session = this.bySocket.get(socketId);
    if (!session) return;

    this.bySocket.delete(socketId);
    this.sessions.delete(session.token);
    if (session.grace) clearTimeout(session.grace);

    const room = this.rooms.get(session.roomCode);
    if (room && room.removePlayer(session.playerId)) {
      this.dropRoom(room.code);
    }
  }

  setRole(socketId: string, role: Role): void {
    const { room, session } = this.lookup(socketId);
    room.setRole(session.playerId, role);
  }

  setReady(socketId: string, ready: boolean): void {
    const { room, session } = this.lookup(socketId);
    room.setReady(session.playerId, ready);
  }

  setOutfit(socketId: string, patch: Partial<PlayerOutfit>): void {
    const { room, session } = this.lookup(socketId);
    room.setOutfit(session.playerId, patch);
  }

  start(socketId: string): void {
    const { room, session } = this.lookup(socketId);
    room.start(session.playerId);
  }

  rematch(socketId: string): void {
    const { room, session } = this.lookup(socketId);
    room.rematch(session.playerId);
  }

  /** Leave the match, keep the seat, land back in the lobby. */
  quit(socketId: string): void {
    const { room, session } = this.lookup(socketId);
    room.quit(session.playerId);
  }

  next(socketId: string): void {
    const { room, session } = this.lookup(socketId);
    room.nextCourse(session.playerId);
  }

  selectCourse(socketId: string, courseId: string): void {
    const { room } = this.lookup(socketId);
    room.selectCourse(courseId);
  }

  input(socketId: string, msg: InputMsg): void {
    const session = this.bySocket.get(socketId);
    if (!session) return;
    const room = this.rooms.get(session.roomCode);
    room?.input(session.playerId, msg);
  }

  roomCount(): number {
    return this.rooms.size;
  }

  private lookup(socketId: string): { room: Room; session: Session } {
    const session = this.bySocket.get(socketId);
    if (!session) fail('not_in_room', '你不在房间中');
    const room = this.rooms.get(session.roomCode);
    if (!room) fail('room_not_found', '房间已关闭');
    return { room, session };
  }

  private expire(session: Session): void {
    if (this.sessions.get(session.token) !== session || session.connected) return;
    this.sessions.delete(session.token);

    const room = this.rooms.get(session.roomCode);
    if (room && room.removePlayer(session.playerId)) {
      this.dropRoom(room.code);
    }
  }

  private dropRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room || !room.isEmpty()) return;
    this.rooms.delete(code);

    for (const [token, session] of this.sessions) {
      if (session.roomCode !== code) continue;
      if (session.grace) clearTimeout(session.grace);
      this.sessions.delete(token);
    }
    for (const [socketId, session] of this.bySocket) {
      if (session.roomCode === code) this.bySocket.delete(socketId);
    }
    room.close();
  }

  private newCode(): string {
    for (;;) {
      const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
      if (!this.rooms.has(code)) return code;
    }
  }
}

function normalizeNickname(raw: string): string {
  const name = raw.trim();
  if (!name) fail('nickname_invalid', '昵称不能为空');
  if (Array.from(name).length > 16) fail('nickname_invalid', '昵称最多 16 个字符');
  if (/[\u0000-\u001f\u007f]/.test(name)) fail('nickname_invalid', '昵称包含非法字符');
  return name;
}

function normalizeCode(raw: string): string {
  const code = raw.trim();
  if (!/^\d{6}$/.test(code)) fail('room_code_invalid', '房间码应为 6 位数字');
  return code;
}