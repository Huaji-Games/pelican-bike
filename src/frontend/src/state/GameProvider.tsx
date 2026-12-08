import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  Countdown,
  ErrorMessage,
  FinishResult,
  GameSnapshot,
  Player,
  Role,
  RoomView,
  SessionInfo,
} from '@pelicant/shared';
import { request, socket } from '../net/socket';

const TOKEN_KEY = 'pelicant.token';

interface GameContextValue {
  connected: boolean;
  playerId: string | null;
  room: RoomView | null;
  snapshot: GameSnapshot | null;
  finish: FinishResult | null;
  countdown: Countdown | null;
  error: string | null;
  me: Player | null;
  createRoom: (nickname: string) => Promise<void>;
  joinRoom: (code: string, nickname: string) => Promise<void>;
  chooseRole: (role: Role) => Promise<void>;
  setReady: (ready: boolean) => Promise<void>;
  startGame: () => Promise<void>;
  rematch: () => Promise<void>;
  leaveRoom: () => Promise<void>;
  dismissError: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : '操作失败，请重试';
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(socket.connected);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [finish, setFinish] = useState<FinishResult | null>(null);
  const [countdown, setCountdown] = useState<Countdown | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tokenRef = useRef<string | null>(sessionStorage.getItem(TOKEN_KEY));

  const applySession = useCallback((info: SessionInfo) => {
    sessionStorage.setItem(TOKEN_KEY, info.token);
    tokenRef.current = info.token;
    setPlayerId(info.playerId);
    setRoom(info.room);
  }, []);

  const clearSession = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    tokenRef.current = null;
    setPlayerId(null);
    setRoom(null);
    setSnapshot(null);
    setFinish(null);
    setCountdown(null);
  }, []);

  const resume = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return;
    try {
      const info = await request<SessionInfo>((ack) =>
        socket.emit('session:resume', { token }, ack),
      );
      applySession(info);
    } catch {
      clearSession();
    }
  }, [applySession, clearSession]);

  const resumeRef = useRef(resume);
  useEffect(() => {
    resumeRef.current = resume;
  }, [resume]);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      void resumeRef.current();
    };
    const onDisconnect = () => setConnected(false);
    const onRoom = (next: RoomView) => {
      setRoom(next);
      if (next.phase === 'lobby') {
        setSnapshot(null);
        setFinish(null);
        setCountdown(null);
      }
    };
    const onCountdown = (next: Countdown) => {
      setCountdown(next);
      setSnapshot(null);
      setFinish(null);
    };
    const onState = (next: GameSnapshot) => setSnapshot(next);
    const onFinish = (next: FinishResult) => setFinish(next);
    const onError = (next: ErrorMessage) => setError(next.message);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:update', onRoom);
    socket.on('game:countdown', onCountdown);
    socket.on('game:state', onState);
    socket.on('game:finish', onFinish);
    socket.on('error', onError);

    if (socket.connected) {
      setConnected(true);
      void resumeRef.current();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:update', onRoom);
      socket.off('game:countdown', onCountdown);
      socket.off('game:state', onState);
      socket.off('game:finish', onFinish);
      socket.off('error', onError);
    };
  }, []);

  const createRoom = useCallback(
    async (nickname: string) => {
      setError(null);
      try {
        clearSession();
        const info = await request<SessionInfo>((ack) =>
          socket.emit('room:create', { nickname }, ack),
        );
        applySession(info);
      } catch (err) {
        setError(messageOf(err));
      }
    },
    [applySession, clearSession],
  );

  const joinRoom = useCallback(
    async (code: string, nickname: string) => {
      setError(null);
      try {
        clearSession();
        const info = await request<SessionInfo>((ack) =>
          socket.emit('room:join', { code, nickname }, ack),
        );
        applySession(info);
      } catch (err) {
        setError(messageOf(err));
      }
    },
    [applySession, clearSession],
  );

  const chooseRole = useCallback(async (role: Role) => {
    setError(null);
    try {
      await request<null>((ack) => socket.emit('player:role', { role }, ack));
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  const setReady = useCallback(async (ready: boolean) => {
    setError(null);
    try {
      await request<null>((ack) => socket.emit('player:ready', { ready }, ack));
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  const startGame = useCallback(async () => {
    setError(null);
    try {
      await request<null>((ack) => socket.emit('game:start', ack));
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  const rematch = useCallback(async () => {
    setError(null);
    try {
      await request<null>((ack) => socket.emit('game:rematch', ack));
      setFinish(null);
      setSnapshot(null);
      setCountdown(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  const leaveRoom = useCallback(async () => {
    try {
      await request<{ ok: true }>((ack) => socket.emit('room:leave', ack));
    } catch {
      // leaving is best effort; clear local state regardless
    }
    clearSession();
  }, [clearSession]);

  const me = useMemo(
    () => room?.players.find((p) => p.id === playerId) ?? null,
    [room, playerId],
  );

  const value = useMemo<GameContextValue>(
    () => ({
      connected,
      playerId,
      room,
      snapshot,
      finish,
      countdown,
      error,
      me,
      createRoom,
      joinRoom,
      chooseRole,
      setReady,
      startGame,
      rematch,
      leaveRoom,
      dismissError: () => setError(null),
    }),
    [
      connected,
      playerId,
      room,
      snapshot,
      finish,
      countdown,
      error,
      me,
      createRoom,
      joinRoom,
      chooseRole,
      setReady,
      startGame,
      rematch,
      leaveRoom,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used inside GameProvider');
  return ctx;
}