import { useEffect, useState } from 'react';
import { ROLE_META, type InputAction } from '@pelicant/shared';
import { useGame } from '../state/GameProvider';
import Controls from './Controls';

interface HudProps {
  onAction: (action: InputAction, pressed: boolean) => void;
}

export default function Hud({ onAction }: HudProps) {
  const { room, snapshot, countdown, connected, me } = useGame();
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!countdown) {
      setRemaining(0);
      return;
    }
    const update = () => {
      setRemaining(Math.max(0, Math.ceil((countdown.startAt - Date.now()) / 1000)));
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [countdown]);

  if (!room) return null;

  const bike = snapshot?.bike;
  const chaseGap = snapshot ? Math.max(0, snapshot.bike.x - snapshot.chaseX) : 0;
  const seconds = ((snapshot?.elapsedMs ?? 0) / 1000).toFixed(1);
  const progress = Math.min(100, Math.max(0, (snapshot?.progress ?? 0) * 100));
  const danger = chaseGap < 400;
  const role = me?.role ?? '';

  return (
    <div className="hud">
      <div className="hud-top">
        <div className="hud-card">
          <div className="hud-stats">
            <div>
              <b>{role ? ROLE_META[role].label : '观众'}</b>
              你的角色
            </div>
            <div>
              <b>{Math.round(bike?.speed ?? 0)}</b>
              px/s
            </div>
            <div>
              <b>{seconds}s</b>
              用时
            </div>
            <div>
              <b>{snapshot?.crashCount ?? 0}</b>
              翻车
            </div>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <div className={`chase-meter${danger ? ' danger' : ''}`}>
            雪崩距离 {Math.round(chaseGap)} px {danger ? '· 快跑！' : ''}
          </div>
        </div>

        <div className="hud-card">
          <div className="hud-stats">
            <div>
              <b>{progress.toFixed(0)}%</b>
              赛道进度
            </div>
            <div>
              <b>{room.players.filter((p) => p.connected).length}/3</b>
              在线
            </div>
          </div>
          <div className={`status-pill${connected ? ' ready' : ''}`} style={{ marginTop: 10 }}>
            <span className="lamp" />
            {connected ? '已连接' : '重连中…'}
          </div>
        </div>
      </div>

      <div className="hud-bottom">
        <div style={{ display: 'grid', gap: 8 }}>
          {role === 'body' && (
            <div className="status-pill">
              倾角
              <span
                style={{
                  width: 110,
                  height: 8,
                  borderRadius: 99,
                  background: 'rgba(148,163,184,.25)',
                  position: 'relative',
                  display: 'inline-block',
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    left: `${50 + Math.min(50, Math.max(-50, (bike?.lean ?? 0) * 50))}%`,
                    top: -3,
                    width: 4,
                    height: 14,
                    borderRadius: 2,
                    background: '#6ee7b7',
                    transform: 'translateX(-50%)',
                  }}
                />
              </span>
            </div>
          )}
          {role === 'beak' && (
            <div className={`status-pill${bike?.canJump ? ' ready' : ''}`}>
              <span className="lamp" />
              {bike?.canJump ? '可以戳地' : '冷却 / 腾空'}
            </div>
          )}
          <div className="status-pill">
            队友：
            {room.players
              .map((p) => `${p.role ? ROLE_META[p.role].label : '待选'}·${p.nickname}`)
              .join('  /  ')}
          </div>
        </div>

        <Controls role={role} canJump={bike?.canJump ?? false} onAction={onAction} />
      </div>

      {room.phase === 'countdown' && (
        <div className="countdown-overlay">
          <div>
            <div className="num">{remaining > 0 ? remaining : 'GO'}</div>
            <div className="label">准备好，三个人一起骑</div>
          </div>
        </div>
      )}
    </div>
  );
}