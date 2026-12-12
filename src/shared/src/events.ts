import type {
  Countdown,
  ErrorMessage,
  FinishResult,
  GameSnapshot,
  InputMsg,
  Role,
  RoomView,
  SessionInfo,
} from './types';

export interface AckOk<T> {
  ok: true;
  data: T;
}

export interface AckErr {
  ok: false;
  code: string;
  message: string;
}

export type AckResult<T> = AckOk<T> | AckErr;

export type Ack<T> = (res: AckResult<T>) => void;

export interface ClientToServerEvents {
  'room:create': (payload: { nickname: string }, ack: Ack<SessionInfo>) => void;
  'room:join': (payload: { code: string; nickname: string }, ack: Ack<SessionInfo>) => void;
  'room:leave': (ack: Ack<{ ok: true }>) => void;
  'session:resume': (payload: { token: string }, ack: Ack<SessionInfo>) => void;
  'player:role': (payload: { role: Role }, ack: Ack<null>) => void;
  'player:ready': (payload: { ready: boolean }, ack: Ack<null>) => void;
  /** Cosmetics are lobby-only; either half can be sent on its own. */
  'player:outfit': (payload: { pelican?: string; bike?: string }, ack: Ack<null>) => void;
  'game:start': (ack: Ack<null>) => void;
  'game:rematch': (ack: Ack<null>) => void;
  /**
   * Leave the current match and drop back to the lobby, keeping the seat.
   *
   * The in-game exit button used to call `room:leave`, which gives up the seat
   * and returns to the home page. Riders overwhelmingly mean "back to the room",
   * not "quit the team", so this keeps them seated and ready to go again.
   */
  'game:quit': (ack: Ack<null>) => void;
  /** Advance to the course after the one just won. */
  'game:next': (ack: Ack<null>) => void;
  /** Pick any course in the ladder (open while the ladder is being tested). */
  'game:course': (payload: { courseId: string }, ack: Ack<null>) => void;
  'game:input': (payload: InputMsg) => void;
}

export interface ServerToClientEvents {
  'room:update': (room: RoomView) => void;
  'game:countdown': (data: Countdown) => void;
  'game:state': (data: GameSnapshot) => void;
  'game:finish': (data: FinishResult) => void;
  'error': (data: ErrorMessage) => void;
}

export interface InterServerEvents {}

export interface SocketData {};
