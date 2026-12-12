<script lang="ts">
  import { ROLE_META, type FinishResult, type RoomView } from '@pelicant/shared';
  import type { Highlight } from '#lib/game/highlights.ts';

  let {
    finish,
    room,
    highlight = null,
    onRematch,
    onNext,
    onHome,
  }: {
    finish: FinishResult;
    room: RoomView | null;
    highlight?: Highlight | null;
    onRematch: () => void | Promise<void>;
    onNext: () => void | Promise<void>;
    onHome: () => void | Promise<void>;
  } = $props();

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

  const REASON: Record<string, string> = {
    finish: '抵达终点',
    chase: '被追赶者追上了',
    player_left: '队友离开了',
  };

  // Winning the last course is the real ending, so it gets its own headline.
  const label = $derived(finish.ladderComplete ? '全部通关' : TITLE[finish.result] ?? '本局结束');
  const stamp = $derived(finish.ladderComplete ? 'CLEAR' : STAMP[finish.result] ?? 'DONE');

  let busy = $state(false);

  /**
   * Confetti for a win. The layout is derived from the index rather than
   * `Math.random()` so the server and the browser draw the same thing, and so
   * a rematch shows the same burst instead of a jump cut.
   */
  const CONFETTI = Array.from({ length: 24 }, (_, index) => ({
    x: 6 + ((index * 37) % 88),
    drift: ((index * 29) % 80) - 40,
    rot: ((index * 53) % 420) - 210,
    delay: (index % 8) * 80,
    color: ['var(--c-beak)', 'var(--c-sky)', 'var(--c-role-body)', 'var(--c-danger)'][index % 4],
  }));

  async function run(action: () => void | Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      await action();
    } finally {
      busy = false;
    }
  }
</script>

<div class="result-overlay" role="dialog" aria-modal="true" aria-label="本局结算">
  {#if finish.result === 'win'}
    <div class="confetti" aria-hidden="true">
      {#each CONFETTI as piece, index (index)}
        <i
          style:--x="{piece.x}%"
          style:--drift="{piece.drift}px"
          style:--rot="{piece.rot}deg"
          style:--delay="{piece.delay}ms"
          style:--c={piece.color}
        ></i>
      {/each}
    </div>
  {/if}

  <div class="result-card">
    <span class="stamp {finish.result}">{stamp}</span>

    <h2 class="title {finish.result}">{label}</h2>
    <p class="reason">{REASON[finish.reason] ?? finish.reason}</p>

    {#if highlight}
      <p class="highlight">
        <span class="tag">【{highlight.tag}】</span>{highlight.text}
      </p>
    {/if}

    <div class="stats">
      <div class="stat">
        <span>用时</span>
        <b>{(finish.elapsedMs / 1000).toFixed(1)}s</b>
      </div>
      <div class="stat">
        <span>进度</span>
        <b>{Math.round(finish.progress * 100)}%</b>
      </div>
      <div class="stat">
        <span>翻车</span>
        <b>{finish.crashCount}</b>
      </div>
    </div>

    {#if room}
      <ul class="squad">
        {#each room.players as player (player.id)}
          <li>
            <span class="who">{player.nickname}</span>
            <span class="role">
              {player.role ? `${ROLE_META[player.role].label}` : '未选角色'}
            </span>
          </li>
        {/each}
      </ul>
    {/if}

    {#if room?.courses?.length}
      <p class="ladder-note">
        关卡 {Math.min(room.cleared + (finish.result === 'win' ? 1 : 0), room.courses.length)} / {room.courses.length}
      </p>
    {/if}

    <div class="actions">
      {#if finish.result === 'win' && finish.nextCourseId}
        <button class="btn primary" disabled={busy} onclick={() => run(onNext)}>下一关</button>
        <button class="btn ghost" disabled={busy} onclick={() => run(onRematch)}>重玩本关</button>
      {:else if finish.ladderComplete}
        <button class="btn primary" disabled={busy} onclick={() => run(onHome)}>全部通关！返回首页</button>
      {:else}
        <button class="btn primary" disabled={busy} onclick={() => run(onRematch)}>再来一局</button>
      {/if}
      <button class="btn ghost" disabled={busy} onclick={() => run(onHome)}>返回首页</button>
    </div>
  </div>
</div>

<style lang="scss">
  .result-overlay {
    /* Absolute, for the same reason as the gesture surface: a rotated shell is
       its own containing block, and fixed would lay this out against the tall
       portrait viewport instead. */
    position: absolute;
    inset: 0;
    z-index: 60;
    /* Scrolls rather than centring, so a card taller than a short landscape
       phone can still be read to the bottom. `place-items: center` alone would
       clip both ends and leave the action buttons unreachable. */
    display: flex;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    padding: 20px;
    /* Dims the scene without hiding it — the game stays readable behind the card. */
    background:
      radial-gradient(120% 90% at 50% 0%, rgba(6, 16, 32, 0) 30%, rgba(6, 16, 32, 0.42) 100%),
      rgba(4, 12, 24, 0.28);
    animation: veil-in 200ms ease-out both;
  }

  /* Paper scraps for a win. Behind the card so the numbers stay readable. */
  .confetti {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;

    i {
      position: absolute;
      top: -16px;
      left: var(--x);
      width: 9px;
      height: 14px;
      border-radius: 2px;
      background: var(--c);
      opacity: 0;
      animation: confetti-fall 1900ms cubic-bezier(0.3, 0.2, 0.7, 1) var(--delay) both;
    }
  }

  .result-card {
    position: relative;
    width: min(520px, 100%);
    /* `margin: auto` inside a scrolling flex container centres the card while it
       fits and stops clipping when it does not: auto margins collapse to zero at
       the overflow edges instead of pushing content out of reach. */
    margin: auto;
    flex: 0 0 auto;
    padding: clamp(24px, 4vw, 34px);
    border: 1px solid var(--c-edge);
    border-radius: 16px;
    background: var(--c-paper);
    box-shadow:
      8px 8px 0 var(--c-line),
      0 24px 60px rgba(4, 12, 24, 0.35);
    text-align: center;
    animation: card-in 280ms cubic-bezier(0.2, 1, 0.3, 1) both;
  }

  .stamp {
    position: absolute;
    top: -16px;
    right: -8px;
    padding: 6px 14px 7px;
    border: 3px solid currentColor;
    border-radius: 8px;
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 900;
    letter-spacing: 0.14em;
    line-height: 1;
    rotate: -7deg;
    opacity: 0.92;
    animation: stamp-in 340ms cubic-bezier(0.2, 1.4, 0.4, 1) 90ms both;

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

  .title {
    margin: 6px 0 4px;
    font-family: var(--font-display);
    font-size: clamp(34px, 6vw, 46px);
    font-weight: 900;
    letter-spacing: -0.01em;
    line-height: 1;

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

  .reason {
    margin: 0 0 14px;
    color: var(--c-ink-muted);
    font-size: 13px;
  }

  /* One flavoured line, CS-style tag in front of a single sentence. */
  .highlight {
    margin: 0 0 18px;
    padding: 10px 14px;
    border: 1px dashed color-mix(in srgb, var(--c-beak) 60%, transparent);
    border-radius: 10px;
    background: color-mix(in srgb, var(--c-beak) 10%, var(--c-paper));
    color: var(--c-ink);
    font-size: 13px;
    line-height: 1.55;
    text-align: left;

    .tag {
      color: var(--c-beak-deep);
      font-weight: 800;
      letter-spacing: 0.02em;
    }
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }

  .stat {
    display: grid;
    gap: 4px;
    padding: 12px 8px 14px;
    border: 1px solid var(--c-line);
    border-radius: 10px;
    background: var(--c-paper-tint-soft);

    span {
      color: var(--c-ink-muted);
      font-size: 12px;
      font-weight: 700;
    }

    b {
      color: var(--c-ink);
      font-family: var(--font-display);
      font-size: 26px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }
  }

  .squad {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 18px 0 0;
    padding: 0;
    list-style: none;

    li {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border: 1px solid var(--c-line);
      border-radius: 999px;
      background: var(--c-paper-tint-soft);
      font-size: 12px;
    }

    .who {
      color: var(--c-ink);
      font-weight: 600;
    }

    .role {
      color: var(--c-ink-muted);
    }
  }

  .actions {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 24px;
  }

  .ladder-note {
    margin: 14px 0 0;
    text-align: center;
    font-size: 12px;
    letter-spacing: .06em;
    color: var(--c-ink-soft);
  }

  .btn {
    min-width: 130px;
    padding: 11px 20px;
    border: 1px solid transparent;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }
  }

  .primary {
    background: var(--c-sky);
    color: var(--c-paper);
    box-shadow: 0 4px 0 var(--c-sky-deep);
  }

  .ghost {
    border-color: var(--c-edge);
    background: var(--c-paper);
    color: var(--c-ink);
  }

  @keyframes veil-in {
    from {
      opacity: 0;
    }
  }

  @keyframes card-in {
    from {
      opacity: 0;
      transform: translateY(14px) scale(0.97);
    }
  }

  @keyframes stamp-in {
    from {
      opacity: 0;
      scale: 1.7;
    }
  }

  @keyframes confetti-fall {
    from {
      transform: translate3d(0, 0, 0) rotate(0deg);
      opacity: 0;
    }

    12% {
      opacity: 1;
    }

    to {
      transform: translate3d(var(--drift), 92vh, 0) rotate(var(--rot));
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .result-overlay,
    .result-card,
    .stamp {
      animation: none;
    }

    .confetti {
      display: none;
    }
  }
</style>
