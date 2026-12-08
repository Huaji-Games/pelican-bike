import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Phaser from 'phaser';
import { DEFAULT_MAP_ID, type GameMap, type InputAction } from '@pelicant/shared';
import { GameScene } from '../game/GameScene';
import { socket } from '../net/socket';
import { useGame } from '../state/GameProvider';
import Hud from '../components/Hud';

export default function Game() {
  const { room, finish, snapshot } = useGame();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(0);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const [map, setMap] = useState<GameMap | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    if (!room) {
      navigate('/');
    } else if (room.phase === 'lobby') {
      navigate('/lobby');
    }
  }, [room, navigate]);

  useEffect(() => {
    if (finish) navigate('/result');
  }, [finish, navigate]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/maps/${DEFAULT_MAP_ID}`)
      .then((res) => {
        if (!res.ok) throw new Error('赛道加载失败');
        return res.json();
      })
      .then((data: GameMap) => {
        if (!cancelled) setMap(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setMapError(err instanceof Error ? err.message : '赛道加载失败');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const parent = containerRef.current;
    if (!map || !parent) return;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      backgroundColor: '#050914',
      scale: {
        mode: Phaser.Scale.RESIZE,
        width: window.innerWidth,
        height: window.innerHeight,
      },
      render: { antialias: true },
      scene: [GameScene],
    });
    game.registry.set('map', map);
    if (snapshotRef.current) game.registry.set('snapshot', snapshotRef.current);

    return () => {
      game.destroy(true);
    };
  }, [map]);

  const send = useCallback((action: InputAction, pressed: boolean) => {
    seqRef.current += 1;
    socket.emit('game:input', { seq: seqRef.current, action, pressed });
  }, []);

  return (
    <div className="game-page">
      <div className="game-canvas" ref={containerRef} />

      {mapError && (
        <div className="page">
          <div className="panel center">
            <p className="subtle">{mapError}</p>
            <button className="btn btn-ghost" onClick={() => navigate('/lobby')}>
              返回大厅
            </button>
          </div>
        </div>
      )}

      <Hud onAction={send} />
    </div>
  );
}