import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MAX_PLAYERS, ROLE_META, ROLES, type Player, type Role } from '@pelicant/shared';
import { useGame } from '../state/GameProvider';

export default function Lobby() {
  const {
    room,
    me,
    connected,
    error,
    dismissError,
    chooseRole,
    setReady,
    startGame,
    leaveRoom,
  } = useGame();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!room) {
      navigate('/');
      return;
    }
    if (room.phase === 'countdown' || room.phase === 'playing') {
      navigate('/game');
    }
  }, [room, navigate]);

  const playersByRole = useMemo(() => {
    const map = new Map<Role, Player>();
    for (const p of room?.players ?? []) {
      if (p.role) map.set(p.role, p);
    }
    return map;
  }, [room]);

  if (!room) return null;

  const canStart =
    room.players.length === MAX_PLAYERS &&
    room.players.every((p) => p.connected && p.ready && p.role);
  const isHost = room.hostId === me?.id;
  const inviteLink = `${window.location.origin}/?room=${room.code}`;

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const leave = async () => {
    await leaveRoom();
    navigate('/');
  };

  return (
    <div className="page">
      <div className="panel">
        {error && (
          <div className="error-badge" style={{ marginBottom: 18 }}>
            <span>{error}</span>
            <button type="button" onClick={dismissError} aria-label="关闭">
              ×
            </button>
          </div>
        )}

        <div className="lobby-head">
          <div>
            <div className="room-code-label">房间码</div>
            <div className="room-code">{room.code}</div>
            <div className="subtle">
              {room.players.length}/{MAX_PLAYERS} 名玩家 · 分享链接让朋友加入
            </div>
          </div>
          <div className="btn-row">
            <button className="btn btn-ghost" onClick={copyInvite}>
              {copied ? '已复制 ✓' : '复制邀请链接'}
            </button>
            <button className="btn btn-ghost" onClick={leave}>
              离开房间
            </button>
          </div>
        </div>

        <div className="role-grid">
          {ROLES.map((role) => {
            const meta = ROLE_META[role];
            const occupant = playersByRole.get(role);
            const mine = occupant?.id === me?.id;
            return (
              <div
                key={role}
                className={`role-card${mine ? ' mine' : ''}${occupant && !mine ? ' taken' : ''}`}
              >
                <h3>
                  <span className="role-icon" style={{ background: meta.color }}>
                    {meta.short.replace('P', '')}
                  </span>
                  {meta.label}
                </h3>
                <p>{meta.ability}</p>

                <div className="player-slot">
                  {occupant ? (
                    <>
                      <span className="who">
                        {occupant.nickname}
                        {occupant.id === me?.id ? '（你）' : ''}
                      </span>
                      <span style={{ display: 'flex', gap: 6 }}>
                        {occupant.host && <span className="tag host">房主</span>}
                        <span className={`tag${occupant.ready ? ' on' : ''}`}>
                          {occupant.ready ? '已准备' : '未准备'}
                        </span>
                        {!occupant.connected && <span className="tag off">掉线</span>}
                      </span>
                    </>
                  ) : (
                    <span>等待玩家加入…</span>
                  )}
                </div>

                <button
                  className={`btn${mine ? '' : ' btn-ghost'}`}
                  disabled={!!occupant && !mine}
                  onClick={() => chooseRole(role)}
                >
                  {mine ? '已选择' : occupant ? '已被选择' : '选择这个角色'}
                </button>
              </div>
            );
          })}
        </div>

        <div className="lobby-actions">
          <div className="subtle">
            {me?.role
              ? `你负责「${ROLE_META[me.role].label}」：${ROLE_META[me.role].ability}`
              : '先选择一个角色，然后准备。'}
          </div>
          <div className="btn-row">
            <button
              className={`btn ${me?.ready ? 'btn-ghost' : 'btn-mint'}`}
              disabled={!connected || !me?.role}
              onClick={() => setReady(!me?.ready)}
            >
              {me?.ready ? '取消准备' : '准备好了'}
            </button>
            {isHost && (
              <button
                className="btn btn-primary"
                disabled={!connected || !canStart}
                onClick={startGame}
                title={canStart ? '开始游戏' : '需要三名玩家且全部准备'}
              >
                开始游戏
              </button>
            )}
          </div>
        </div>

        {!isHost && (
          <p className="subtle center" style={{ marginTop: 18 }}>
            等待房主开始游戏…
          </p>
        )}
      </div>
    </div>
  );
}