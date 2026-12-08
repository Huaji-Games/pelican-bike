<script lang="ts">
  import { goto } from '$app/navigation';
  import { ROLE_META } from '@pelicant/shared';
  import {
    finish,
    leaveRoom,
    rematch,
    room,
    sessionReady,
  } from '#lib/state/game.ts';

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

  $effect(() => {
    if ($sessionReady && !$finish) goto('/lobby');
  });

  async function again(): Promise<void> {
    await rematch();
    goto('/lobby');
  }

  async function home(): Promise<void> {
    await leaveRoom();
    goto('/');
  }
</script>

{#if $finish}
  {@const currentFinish = $finish}
  <div class="page">
    <div class="panel">
      <div class="result-head">
        <p class="subtle" style="letter-spacing: 0.2em; text-transform: uppercase">Match Result</p>
        <h1 class="result-title {currentFinish.result}">
          {TITLE[currentFinish.result] ?? '本局结束'}
        </h1>
        <p class="subtle">{REASON_LABEL[currentFinish.reason] ?? currentFinish.reason}</p>
      </div>

      <div class="stats-grid">
        <div class="stat-box">
          <span>用时</span>
          <b>{(currentFinish.elapsedMs / 1000).toFixed(1)}s</b>
        </div>
        <div class="stat-box">
          <span>最远进度</span>
          <b>{Math.round(currentFinish.progress * 100)}%</b>
        </div>
        <div class="stat-box">
          <span>翻车次数</span>
          <b>{currentFinish.crashCount}</b>
        </div>
        <div class="stat-box">
          <span>结果</span>
          <b
            >{currentFinish.result === 'win'
              ? 'WIN'
              : currentFinish.result === 'lose'
                ? 'LOSE'
                : 'ABORT'}</b
          >
        </div>
      </div>

      {#if $room}
        <div class="scoreboard">
          {#each $room.players as player (player.id)}
            <div class="row">
              <span>
                {player.nickname}
                {player.host ? ' · 房主' : ''}
              </span>
              <span class="role">
                {player.role
                  ? `${ROLE_META[player.role].short} ${ROLE_META[player.role].label}`
                  : '未选角色'}
              </span>
            </div>
          {/each}
        </div>
      {/if}

      <div class="btn-row" style="justify-content: center">
        <button class="btn btn-primary" onclick={again}>再来一局</button>
        <button class="btn btn-ghost" onclick={home}>返回首页</button>
      </div>

      <p class="subtle center" style="margin-top: 20px">
        交换角色后再试一次，通常会更好笑。
      </p>
    </div>
  </div>
{/if}
