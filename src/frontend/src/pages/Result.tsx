import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLE_META } from '@pelicant/shared';
import { useGame } from '../state/GameProvider';

const REASON_LABEL: Record<string, string> = {
  finish: '抵达终点',
  chase: '被雪崩追上了',
  player_left: '队友离开了',
};

const TITLE: Record<string, string> = {
  win: '骑到了！',
  lose: '被追上了…',
  abort: '本局中断',
};

export default function Result() {
  const { finish, room, rematch, leaveRoom } = useGame();
  const navigate = useNavigate();

  useEffect(() => {
    if (!finish) navigate('/lobby');
  }, [finish, navigate]);

  if (!finish) return null;

  const again = async () => {
    await rematch();
    navigate('/lobby');
  };

  const home = async () => {
    await leaveRoom();
    navigate('/');
  };

  return (
    <div className="page">
      <div className="panel">
        <div className="result-head">
          <p className="subtle" style={{ letterSpacing: '0.2em', textTransform: 'uppercase' }}>
            Match Result
          </p>
          <h1 className={`result-title ${finish.result}`}>{TITLE[finish.result] ?? '本局结束'}</h1>
          <p className="subtle">{REASON_LABEL[finish.reason] ?? finish.reason}</p>
        </div>

        <div className="stats-grid">
          <div className="stat-box">
            <span>用时</span>
            <b>{(finish.elapsedMs / 1000).toFixed(1)}s</b>
          </div>
          <div className="stat-box">
            <span>最远进度</span>
            <b>{Math.round(finish.progress * 100)}%</b>
          </div>
          <div className="stat-box">
            <span>翻车次数</span>
            <b>{finish.crashCount}</b>
          </div>
          <div className="stat-box">
            <span>结果</span>
            <b>{finish.result === 'win' ? 'WIN' : finish.result === 'lose' ? 'LOSE' : 'ABORT'}</b>
          </div>
        </div>

        {room && (
          <div className="scoreboard">
            {room.players.map((player) => (
              <div className="row" key={player.id}>
                <span>
                  {player.nickname}
                  {player.host ? ' · 房主' : ''}
                </span>
                <span className="role">
                  {player.role
                    ? `${ROLE_META[player.role].short} ${ROLE_META[player.role].label}`
                    : '未选角色'}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="btn-row" style={{ justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={again}>
            再来一局
          </button>
          <button className="btn btn-ghost" onClick={home}>
            返回首页
          </button>
        </div>

        <p className="subtle center" style={{ marginTop: 20 }}>
          交换角色后再试一次，通常会更好笑。
        </p>
      </div>
    </div>
  );
}