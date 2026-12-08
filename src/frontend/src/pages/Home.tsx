import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ROLE_META, ROLES } from '@pelicant/shared';
import { useGame } from '../state/GameProvider';

export default function Home() {
  const { room, connected, createRoom, joinRoom, error, dismissError } = useGame();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [nickname, setNickname] = useState(
    () => localStorage.getItem('pelicant.nickname') ?? '',
  );
  const [code, setCode] = useState(
    () => (params.get('room') ?? '').replace(/\D/g, '').slice(0, 6),
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (room) navigate('/lobby');
  }, [room, navigate]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const name = nickname.trim();
    if (!name) return;
    localStorage.setItem('pelicant.nickname', name);
    setBusy(true);
    await createRoom(name);
    setBusy(false);
  };

  const join = async (event: FormEvent) => {
    event.preventDefault();
    const name = nickname.trim();
    if (!name || code.length !== 6) return;
    localStorage.setItem('pelicant.nickname', name);
    setBusy(true);
    await joinRoom(code, name);
    setBusy(false);
  };

  return (
    <div className="page">
      <div className="panel">
        <div className="home-grid">
          <section>
            <h1 className="logo">Pelican&rsquo;t Ride</h1>
            <p className="tagline">不会骑车的鹈鹕，和三个自以为会骑车的人类。</p>
            <p className="subtle">
              三人实时联机合作物理游戏。一个人踩踏板，一个人控制重心，一个人负责用嘴戳地。
              没有脚，车走不了；没有身体，车骑不稳；没有嘴，车过不去。
            </p>

            <div className="roles-preview">
              {ROLES.map((role) => (
                <div className="role-chip" key={role}>
                  <span className="dot" style={{ background: ROLE_META[role].color }} />
                  <div>
                    <strong>
                      {ROLE_META[role].short} · {ROLE_META[role].label}
                    </strong>
                    <br />
                    <span>{ROLE_META[role].ability}</span>
                  </div>
                </div>
              ))}
            </div>

            <p className="subtle" style={{ marginTop: 22 }}>
              平台：桌面 / 手机浏览器 · 固定三人 · 一局约 2–4 分钟
            </p>
          </section>

          <section className="form">
            {error && (
              <div className="error-badge">
                <span>{error}</span>
                <button type="button" onClick={dismissError} aria-label="关闭">
                  ×
                </button>
              </div>
            )}

            <div className="field">
              <label htmlFor="nickname">你的昵称</label>
              <input
                id="nickname"
                className="input"
                value={nickname}
                maxLength={16}
                placeholder="例如：鹈鹕饲养员"
                onChange={(e) => setNickname(e.target.value)}
              />
            </div>

            <form onSubmit={create}>
              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={!connected || busy || !nickname.trim()}
              >
                创建房间
              </button>
            </form>

            <div className="divider">或者加入朋友的房间</div>

            <form onSubmit={join} className="form">
              <div className="field">
                <label htmlFor="room-code">六位房间码</label>
                <input
                  id="room-code"
                  className="input code-input"
                  value={code}
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </div>
              <button
                className="btn btn-ghost"
                disabled={!connected || busy || code.length !== 6 || !nickname.trim()}
              >
                加入房间
              </button>
            </form>

            <div className="footer-note">
              <span>
                <span
                  className="lamp"
                  style={{
                    display: 'inline-block',
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    marginRight: 6,
                    background: connected ? '#6ee7b7' : '#fb7185',
                  }}
                />
                {connected ? '已连接服务器' : '正在连接服务器…'}
              </span>
              <span>v0.1 greybox</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}