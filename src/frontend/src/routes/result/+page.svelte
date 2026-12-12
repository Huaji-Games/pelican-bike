<script lang="ts">
  import { goto } from '$app/navigation';
  import { ROLE_META, type Role } from '@pelicant/shared';
  import SceneBackdrop from '#lib/components/SceneBackdrop.svelte';
  import {crashLabels} from '#lib/game/crashFeedback.ts';
  import { press } from '#lib/motion/actions.ts';
  import {
    finish,
    snapshot,
    leaveRoom,
    leavingRoom,
    rematch,
    room,
    sessionReady,
    setReady,
  } from '#lib/state/game.ts';

  const TITLE: Record<string, string> = {
    win: '骑到了！',
    lose: '被追上了…',
    abort: '本局中断',
  };

  const STAMP: Record<string, string> = {
    win: 'WIN',
    lose: 'LOSE',
    abort: 'ABORT',
  };

  /** One flavour title per role, so the three players each get their own. */
  const ROLE_QUIP: Record<Role, string> = {
    feet: '狂蹬全场',
    body: '歪头王',
    beak: '全程没张嘴',
  };

  let busy = $state(false);

  $effect(() => {
    if ($sessionReady && !$finish) goto('/lobby');
  });

  // Move first so the wordmark can morph into the lobby, then reset the room.
  // The lobby is also where roles get swapped, so this is the only "play again"
  // exit we need.
  async function again(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      await goto('/lobby');
      await rematch();
      // Mark yourself ready so the lobby only waits on the other two.
      await setReady(true);
    } finally {
      busy = false;
    }
  }

  async function home(): Promise<void> {
    if (busy || $leavingRoom) return;
    busy = true;
    leavingRoom.set(true);
    try {
      await goto('/');
    } finally {
      await leaveRoom();
      leavingRoom.set(false);
      busy = false;
    }
  }
</script>

{#if $finish}
  {@const currentFinish = $finish}
  <div class="result-page">
    <SceneBackdrop />

    <main class="shell">
      <header class="topbar">
        <span class="wordmark">
          <span class="brand-morph"
            >Pelican<span class="wordmark-mark" style="color: var(--c-beak)">&rsquo;</span>t</span
          >
          <span class="wordmark-accent ride-morph">Ride</span>
        </span>
      </header>

      <section class="panel">
        <span class="stamp {currentFinish.result}">
          {STAMP[currentFinish.result] ?? 'DONE'}
        </span>

        <div class="result-head">
          <p class="eyebrow">Match Result</p>
          <h1 class="result-title {currentFinish.result}">
            {TITLE[currentFinish.result] ?? '本局结束'}
          </h1>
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
        </div>

        {#if $snapshot?.bike.lastCrashReason && currentFinish.crashCount>0}
          <p class="crash-note">最后一次是这么摔的：{crashLabels[$snapshot.bike.lastCrashReason]}</p>
        {/if}
        {#if $room}
          <div class="scoreboard">
            {#each $room.players as player (player.id)}
              <div
                class="score-row"
                style:--role={player.role
                  ? `var(--c-role-${player.role})`
                  : 'var(--c-ink-muted)'}
              >
                <span class="player">
                  {player.nickname}
                  {#if player.host}<span class="host">房主</span>{/if}
                </span>

                {#if player.role}
                  <span class="quip">{ROLE_QUIP[player.role]}</span>
                {/if}

                <span class="role">
                  {#if player.role}
                    <span class="role-badge">{ROLE_META[player.role].short.replace('P', '')}</span>
                    <span class="role-label">{ROLE_META[player.role].label}</span>
                  {:else}
                    <span class="role-label">未选角色</span>
                  {/if}
                </span>
              </div>
            {/each}
          </div>
        {/if}

        <div class="actions">
          <button
            class="btn primary"
            use:press
            disabled={busy}
            title="回到大厅准备下一局，也可以顺手换个角色"
            onclick={again}
          >
            再来一局
          </button>
          <button class="btn ghost" use:press disabled={busy} onclick={home}>返回首页</button>
        </div>
      </section>
    </main>
  </div>
{/if}

<style lang="scss">
  .result-page {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    padding: clamp(28px, 5vw, 48px) 20px 120px;
    overflow: hidden;
    color: var(--c-ink);
    color-scheme: light;
    background:
      radial-gradient(1100px 560px at 12% -10%, var(--c-paper-glow) 0%, transparent 60%),
      radial-gradient(900px 520px at 88% 4%, var(--c-sky-glow) 0%, transparent 62%),
      linear-gradient(180deg, var(--c-snow-deep) 0%, var(--c-snow) 55%, var(--c-snow-fade) 100%);
  }

  .shell {
    position: relative;
    z-index: 1;
    display: grid;
    gap: 18px;
    width: min(760px, 100%);
  }

  .topbar {
    padding: 0 6px;
  }

  .wordmark {
    display: inline-flex;
    align-items: baseline;
    gap: 0.24em;
    font-family: var(--font-display);
    font-size: 26px;
    font-weight: 900;
    letter-spacing: -0.02em;
    line-height: 0.8;
    white-space: nowrap;
    transform: rotate(-1.5deg);
    transform-origin: left center;
  }

  .wordmark-accent {
    color: var(--c-sky);
  }

  .panel {
    position: relative;
    padding: clamp(28px, 4vw, 40px);
    border: 1px solid var(--c-edge);
    border-radius: 16px;
    background: var(--c-paper);
    box-shadow: 6px 6px 0 var(--c-line);
  }

  .crash-note {
    margin: 16px 0 0;
    color: var(--c-danger);
    font-size: 12px;
    line-height: 1.6;
  }

  /* Sits on the top-right corner like a stamp on a race sheet. */
  .stamp {    position: absolute;
    top: -18px;
    right: -10px;
    z-index: 1;
    padding: 7px 16px 8px;
    border: 3px solid currentColor;
    border-radius: 8px;
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 900;
    letter-spacing: 0.14em;
    line-height: 1;
    transform: rotate(-7deg);
    opacity: 0.9;
    pointer-events: none;

    &.win {
      color: var(--c-sky);
    }

    &.lose {
      color: var(--c-danger);
    }

    &.abort {
      color: var(--c-ink-muted);
    }
  }

  .result-head {
    text-align: center;
    margin-bottom: clamp(36px, 5vw, 52px);
  }

  .eyebrow {
    margin: 0 0 10px;
    color: var(--c-ink-muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }

  .result-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(52px, 9vw, 96px);
    font-weight: 900;
    letter-spacing: -0.02em;
    line-height: 0.9;
    transform: rotate(-1deg);

    &.win {
      color: var(--c-sky);
    }

    &.lose {
      color: var(--c-danger);
    }

    &.abort {
      color: var(--c-ink-muted);
    }
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
    margin-bottom: 30px;
  }

  .stat-box {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 6px;
    padding: 18px 12px 20px;
    border: 1px solid var(--c-edge);
    border-radius: 12px;
    background: var(--c-paper-tint-soft);
    box-shadow: 3px 3px 0 var(--c-line);
    text-align: center;

    span {
      color: color-mix(in srgb, var(--c-ink) 74%, var(--c-paper));
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.08em;
    }

    b {
      color: var(--c-ink);
      font-family: var(--font-display);
      font-size: clamp(42px, 6.4vw, 62px);
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.01em;
      line-height: 0.95;
    }
  }

  .scoreboard {
    display: grid;
    gap: 8px;
    margin-bottom: 30px;
  }

  .score-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 12px;
    padding: 10px 14px;
    border: 1px solid var(--c-line);
    border-radius: 10px;
    background: color-mix(in srgb, var(--role, var(--c-line)) 15%, var(--c-paper-tint-soft));
    font-size: 14px;
  }

  .player {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .quip {
    justify-self: center;
    color: var(--c-ink-muted);
    font-size: 12px;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  .host {
    padding: 2px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--c-beak) 16%, var(--c-paper));
    color: var(--c-role-beak);
    font-size: 11px;
  }

  .role {
    justify-self: end;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--role, var(--c-ink-muted));
  }

  .role-badge {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 8px;
    background: var(--role, var(--c-line));
    box-shadow: 0 2px 0 var(--c-shadow-soft);
    color: var(--c-paper);
    font-size: 12px;
    font-weight: 700;
  }

  .role-label {
    font-weight: 500;
    white-space: nowrap;
  }

  .actions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .btn {
    min-width: 148px;
    padding: 14px 26px;
    border: 1px solid transparent;
    border-radius: 10px;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    transition:
      background 0.15s ease,
      border-color 0.15s ease,
      box-shadow 0.08s ease,
      opacity 0.15s ease;

    &:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }

    &:focus-visible {
      outline: 2px solid var(--c-focus);
      outline-offset: 2px;
    }
  }

  .primary {
    min-width: 200px;
    background: var(--c-sky);
    color: var(--c-paper);
    font-weight: 700;
    box-shadow: 0 4px 0 var(--c-sky-deep);

    &:hover:not(:disabled) {
      background: var(--c-sky-bright);
    }

    &:active:not(:disabled) {
      box-shadow: 0 2px 0 var(--c-sky-deep);
    }
  }

  .ghost {
    border-color: var(--c-edge);
    background: var(--c-paper);
    color: var(--c-ink);

    &:hover:not(:disabled) {
      background: var(--c-paper-tint);
    }
  }

  @media (max-width: 560px) {
    .score-row {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .quip {
      display: none;
    }
  }

  @media (max-width: 480px) {
    .stat-box {
      padding: 14px 8px 16px;

      span {
        font-size: 12px;
      }

      b {
        font-size: 30px;
      }
    }

    .stamp {
      top: -14px;
      right: -4px;
      padding: 5px 12px 6px;
      font-size: 14px;
    }
  }
</style>
