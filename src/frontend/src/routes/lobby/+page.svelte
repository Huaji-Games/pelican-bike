<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import {
    BIKE_OUTFITS,
    MAX_PLAYERS,
    PELICAN_OUTFITS,
    ROLE_META,
    ROLES,
    type Player,
    type PlayerOutfit,
    type Role,
  } from '@pelicant/shared';
  import SceneBackdrop from '#lib/components/SceneBackdrop.svelte';
  import CoursePicker from '#lib/components/CoursePicker.svelte';
  import OutfitPicker from '#lib/components/OutfitPicker.svelte';
  import RoleGlyph from '#lib/components/RoleGlyph.svelte';
  import {
    appearance,
    chooseAppearance,
    findBike,
    findPelican,
    hydrateAppearance,
  } from '#lib/state/appearance.ts';
  import { press } from '#lib/motion/actions.ts';
  import { syncThemeColor } from '#lib/theme.ts';
  import {
    chooseCourse,
    chooseRole,
    connected,
    dismissError,
    error,
    leaveRoom,
    leavingRoom,
    me,
    pushOutfit,
    room,
    sessionReady,
    setReady,
    startGame,
  } from '#lib/state/game.ts';

  let copied = $state(false);
  let origin = $state('');
  let copiedTimer: number | undefined;

  const playersByRole = $derived.by(() => {
    const map = new Map<Role, Player>();
    for (const p of $room?.players ?? []) {
      if (p.role) map.set(p.role, p);
    }
    return map;
  });

  const canStart = $derived.by(() => {
    const current = $room;
    return (
      current?.players.length === MAX_PLAYERS &&
      current.players.every((p) => p.connected && p.ready && p.role)
    );
  });
  const isHost = $derived($room?.hostId === $me?.id);
  const inviteLink = $derived.by(() => {
    const current = $room;
    return origin && current ? `${origin}/?room=${current.code}` : '';
  });

  /** Update the rail first so the pick feels instant, then tell the room. */
  function pick(patch: Partial<PlayerOutfit>): void {
    chooseAppearance(patch);
    void pushOutfit(patch);
  }

  onMount(() => {
    origin = window.location.origin;
    // Carry the saved pick into the room: the server paints everyone's screen.
    hydrateAppearance();
    void pushOutfit($appearance);

    // Keep the mobile browser chrome in sync with the light lobby.
    return syncThemeColor('--c-theme-home');
  });

  onDestroy(() => {
    if (copiedTimer) window.clearTimeout(copiedTimer);
  });

  $effect(() => {
    if (!$sessionReady) return;
    const current = $room;
    if (!current) {
      goto('/');
      return;
    }
    if (current.phase === 'countdown' || current.phase === 'playing') {
      goto('/game');
    }
  });

  async function copyInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(inviteLink);
      copied = true;
      if (copiedTimer) window.clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => {
        copied = false;
      }, 1600);
    } catch {
      copied = false;
    }
  }

  async function leave(): Promise<void> {
    if ($leavingRoom) return;
    // Navigate first, while the lobby is still mounted, so the wordmark can
    // morph into the home title. Clearing the session before navigating would
    // unmount the shared element and the transition would have nothing to pair.
    leavingRoom.set(true);
    try {
      await goto('/');
    } finally {
      await leaveRoom();
      leavingRoom.set(false);
    }
  }
</script>

{#if $room}
  {@const currentRoom = $room}
  <div class="lobby">
    <SceneBackdrop />

    <main class="shell">
      <header class="topbar">
        <span class="wordmark">
          <span class="brand-morph"
            >Pelican<span class="wordmark-mark" style="color: var(--c-beak)">&rsquo;</span>t</span
          >
          <span class="wordmark-accent ride-morph">Ride</span>
        </span>
        <button class="btn ghost small" use:press onclick={leave}>离开房间</button>
      </header>

      {#if $error}
        <div class="error" role="alert">
          <span>{$error}</span>
          <button type="button" onclick={dismissError} aria-label="关闭">×</button>
        </div>
      {/if}

      <section class="head">
        <div class="head-main">
          <p class="eyebrow">房间码</p>
          <p class="code">{currentRoom.code}</p>
          <p class="meta">
            {currentRoom.players.length}/{MAX_PLAYERS} 人 · 把链接甩给朋友就能凑齐
          </p>
        </div>
        <button
          class="copy-btn"
          class:done={copied}
          type="button"
          onclick={copyInvite}
          aria-label={copied ? '已复制邀请链接' : '复制邀请链接'}
          title={copied ? '已复制邀请链接' : '复制邀请链接'}
        >
          {#if copied}
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="m5 12.5 4.2 4.2L19 7"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          {:else}
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="9"
                y="9"
                width="12"
                height="12"
                rx="2.5"
                stroke="currentColor"
                stroke-width="1.8"
              />
              <path
                d="M6.5 15H5.5A2.5 2.5 0 0 1 3 12.5v-7A2.5 2.5 0 0 1 5.5 3h7A2.5 2.5 0 0 1 15 5.5v1"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
          {/if}
        </button>
      </section>

      <div class="role-grid">
        {#each ROLES as role (role)}
          {@const meta = ROLE_META[role]}
          {@const occupant = playersByRole.get(role)}
          {@const mine = occupant?.id === $me?.id}
          <article
            class="role-card{mine ? ' mine' : ''}{occupant && !mine ? ' taken' : ''}"
            style:--role={meta.color}
          >
            <div class="glyph-slot"><RoleGlyph {role} color={meta.color} /></div>
            <div class="role-head">
              <span class="role-icon" style:background={meta.color}>
                {meta.short.replace('P', '')}
              </span>
              <h2>{meta.label}</h2>
              {#if mine}<span class="you">你</span>{/if}
              {#if occupant}
                {@const worn = findPelican(occupant.outfit.pelican)}
                {@const ride = findBike(occupant.outfit.bike)}
                <span class="palette" title={`${worn.name} · ${ride.name}`} aria-hidden="true">
                  <i style:background={worn.body}></i>
                  <i style:background={worn.accent}></i>
                  <i style:background={ride.body}></i>
                </span>
              {/if}
            </div>
            <p class="ability">{meta.ability}</p>

            <div class="slot">
              {#if occupant}
                <span class="who">{occupant.nickname}</span>
                <span class="tags">
                  {#if occupant.host}<span class="tag host">房主</span>{/if}
                  <span class="tag{occupant.ready ? ' on' : ''}">
                    {occupant.ready ? '已准备' : '未准备'}
                  </span>
                  {#if !occupant.connected}<span class="tag off">掉线</span>{/if}
                </span>
              {:else}
                <span class="empty">等待玩家加入…</span>
              {/if}
            </div>

            <button
              class="btn {mine ? 'selected' : occupant ? 'ghost' : 'pick'}"
              use:press
              disabled={!!occupant && !mine}
              onclick={() => chooseRole(role)}
            >
              {mine ? '已选择' : occupant ? '已被选择' : '选择这个角色'}
            </button>
          </article>
        {/each}
      </div>

      <section class="actions">
        <CoursePicker room={$room} {isHost} onPick={chooseCourse} />
        <div class="outfits">
          <OutfitPicker
            label="鹈鹕"
            outfits={PELICAN_OUTFITS}
            selected={$appearance.pelican}
            onSelect={(outfit) => pick({ pelican: outfit.id })}
          />
          <OutfitPicker
            label="自行车"
            outfits={BIKE_OUTFITS}
            selected={$appearance.bike}
            onSelect={(outfit) => pick({ bike: outfit.id })}
          />
        </div>
        <p class="outfit-note">脚 → 腿与后轮　身体 → 车架与羽毛　嘴 → 喙与前轮</p>
        <p class="hint">
          {$me?.role
            ? `你负责「${ROLE_META[$me.role].label}」：${ROLE_META[$me.role].ability}`
            : '先选择一个角色，然后准备。'}
        </p>
        <div class="btn-row">
          <button
            class="btn {$me?.ready ? 'ghost' : 'primary'}"
            use:press
            disabled={!$connected || !$me?.role}
            onclick={() => setReady(!$me?.ready)}
          >
            {$me?.ready ? '取消准备' : '准备好了'}
          </button>
          {#if isHost}
            <button
              class="btn accent"
              use:press
              disabled={!$connected || !canStart}
              onclick={startGame}
              title={canStart ? '开始游戏' : '需要三名玩家且全部准备'}
            >
              开始游戏
            </button>
          {/if}
        </div>
      </section>

      {#if !isHost}
        <p class="waiting">等待房主开始游戏…</p>
      {/if}
    </main>
  </div>
{/if}

<style lang="scss">
  /* Cosmetics sit with the course picker, above the ready button. */
  .outfits {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 26px;
  }

  .outfit-note {
    margin: 0;
    font-size: 0.78rem;
    letter-spacing: 0.02em;
    opacity: 0.55;
  }

  .palette {
    display: inline-flex;
    gap: 3px;
    margin-left: 6px;
    vertical-align: middle;
  }

  .palette i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(11, 21, 38, 0.2);
  }
  .lobby {
    --muted: var(--c-ink-muted);

    position: relative;
    min-height: 100vh;
    overflow: hidden;
    color: var(--c-ink);
    color-scheme: light;
    background:
      radial-gradient(1100px 560px at 12% -10%, var(--c-paper-glow) 0%, transparent 60%),
      radial-gradient(900px 520px at 88% 4%, var(--c-sky-glow) 0%, transparent 62%),
      linear-gradient(180deg, var(--c-snow-deep) 0%, var(--c-snow) 55%, var(--c-snow-fade) 100%);
  }

  :global(body:has(.lobby)) {
    background: var(--c-snow);
  }

  .shell {
    position: relative;
    z-index: 1;
    display: grid;
    gap: 22px;
    width: min(1080px, calc(100% - 40px));
    margin: 0 auto;
    padding: 34px 0 110px;
  }

  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .wordmark {
    display: inline-flex;
    align-items: baseline;
    gap: 0.24em;
    font-family: var(--font-display);
    font-size: 28px;
    font-weight: 900;
    letter-spacing: -0.02em;
    line-height: 0.8;
    white-space: nowrap;
    transform: rotate(-1.5deg);
    transform-origin: left center;
  }

  .wordmark-mark {
    color: var(--c-beak);
  }

  .wordmark-accent {
    color: var(--c-sky);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    flex-wrap: wrap;
    padding: clamp(22px, 3vw, 32px) clamp(22px, 3vw, 34px);
    border: 1px solid var(--c-edge);
    border-radius: 14px;
    background: var(--c-paper);
    box-shadow: 6px 6px 0 var(--c-line);
  }

  .eyebrow {
    margin: 0 0 8px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .code {
    display: inline-block;
    margin: 0;
    padding: 8px 22px 12px;
    border: 1px solid var(--c-sky-edge);
    border-radius: 12px;
    background: var(--c-sky-wash-strong);
    box-shadow: 3px 3px 0 var(--c-sky-shadow);
    color: var(--c-sky);
    font-family: var(--font-display);
    font-size: clamp(46px, 6.4vw, 70px);
    font-weight: 900;
    letter-spacing: 0.1em;
    text-indent: 0.1em;
    line-height: 0.92;
    font-variant-numeric: tabular-nums;
  }

  .copy-btn {
    display: grid;
    place-items: center;
    flex: none;
    width: 48px;
    height: 48px;
    margin-left: auto;
    border: 1px solid var(--c-edge);
    border-radius: 12px;
    background: var(--c-paper);
    box-shadow: 3px 3px 0 var(--c-line);
    color: var(--c-sky-deep);
    cursor: pointer;
    transition:
      background 0.15s ease,
      border-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.09s ease,
      transform 0.09s ease;

    svg {
      width: 20px;
      height: 20px;
    }

    &:hover {
      border-color: var(--c-sky-edge);
      background: var(--c-sky-wash-hover);
    }

    /* Sticker-button press: sink into the page and let the hard shadow collapse. */
    &:active {
      transform: translate(2px, 2px);
      box-shadow: 1px 1px 0 var(--c-line);
    }

    &:focus-visible {
      outline: 2px solid var(--c-focus);
      outline-offset: 2px;
    }

    &.done {
      border-color: var(--c-sky-edge);
      background: var(--c-sky-wash-strong);
      color: var(--c-sky-deep);

      svg {
        animation: copy-pop 0.34s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
    }
  }

  @keyframes copy-pop {
    from {
      opacity: 0;
      transform: scale(0.4) rotate(-12deg);
    }

    to {
      opacity: 1;
      transform: scale(1) rotate(0deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .copy-btn {
      transition: none;
    }

    .copy-btn.done svg {
      animation: none;
    }
  }

  .meta {
    margin: 12px 0 0;
    color: var(--muted);
    font-size: 13px;
  }

  .role-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }

  .role-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 20px;
    border: 1px solid var(--c-edge);
    border-radius: 14px;
    background: var(--c-paper);
    box-shadow: 4px 4px 0 var(--c-line);
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease,
      transform 0.15s ease;

    &:nth-child(1) {
      transform: rotate(-0.6deg);
    }

    &:nth-child(2) {
      transform: rotate(0.4deg);
    }

    &:nth-child(3) {
      transform: rotate(-0.4deg);
    }

    &:not(.taken):hover {
      transform: translateY(-2px) rotate(0deg);
    }

    &.mine {
      border-color: var(--role, var(--c-sky));
      box-shadow: 4px 4px 0 color-mix(in srgb, var(--role, var(--c-sky)) 30%, transparent);
    }

    &.taken {
      background: var(--c-paper-tint-soft);
      box-shadow: 2px 2px 0 var(--c-line);

      .ability {
        opacity: 0.7;
      }

      .glyph-slot {
        opacity: 0.5;
      }
    }

    .btn {
      margin-top: auto;
      z-index: 1;
    }
  }

  .glyph-slot {
    position: absolute;
    top: 14px;
    right: 14px;
    z-index: 0;
    pointer-events: none;
    opacity: 0.92;
    transform: rotate(3deg);
  }

  .role-head {
    display: flex;
    align-items: center;
    gap: 10px;

    h2 {
      margin: 0;
      font-size: 22px;
      font-weight: 500;
      letter-spacing: -0.01em;
    }
  }

  .role-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    color: var(--c-paper);
    font-size: 14px;
    font-weight: 700;
    box-shadow: 0 2px 0 var(--c-shadow-soft);
  }

  .you {
    padding: 2px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--role, var(--c-sky)) 12%, var(--c-paper));
    color: var(--role, var(--c-sky));
    font-size: 11px;
    font-weight: 500;
  }

  .ability {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.6;
  }

  .slot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-height: 34px;
    color: var(--muted);
    font-size: 13px;
  }

  .who {
    max-width: 45%;
    overflow: hidden;
    color: var(--c-ink);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tags {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .tag {
    display: inline-flex;
    align-items: center;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--c-snow-fade);
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    white-space: nowrap;

    &.on {
      background: var(--c-ok-wash);
      color: var(--c-ok);
    }

    &.host {
      background: var(--c-beak-wash);
      color: var(--c-role-beak);
    }

    &.off {
      background: var(--c-danger-wash-strong);
      color: var(--c-danger);
    }
  }

  .actions {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 18px;
    padding: clamp(20px, 3vw, 28px) clamp(22px, 3vw, 32px);
    border: 1px solid var(--c-edge);
    border-radius: 14px;
    background: var(--c-paper);
    box-shadow: 6px 6px 0 var(--c-line);
  }

  /* The picker provides its own card, so it sits flush inside the actions card. */
  .actions > :global(.courses) {
    box-shadow: none;
    padding: 0;
    border: 0;
    background: transparent;
  }

  .actions > .hint {
    margin: 0;
  }

  .actions > .btn-row {
    justify-content: flex-end;
  }

  .hint {
    margin: 0;
    max-width: 56ch;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.6;
  }

  .btn-row {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }

  .btn {
    padding: 12px 16px;
    border: 1px solid transparent;
    border-radius: 10px;
    font-weight: 500;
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
    background: var(--c-sky);
    color: var(--c-paper);
    box-shadow: 0 4px 0 var(--c-sky-deep);

    &:hover:not(:disabled) {
      background: var(--c-sky-bright);
    }

    &:active:not(:disabled) {
      box-shadow: 0 2px 0 var(--c-sky-deep);
    }
  }

  .accent {
    background: var(--c-role-beak);
    color: var(--c-paper);
    box-shadow: 0 4px 0 var(--c-beak-deep);

    &:hover:not(:disabled) {
      background: var(--c-beak-hover);
    }

    &:active:not(:disabled) {
      box-shadow: 0 2px 0 var(--c-beak-deep);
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

  .pick {
    border-color: color-mix(in srgb, var(--role, var(--c-sky)) 32%, var(--c-paper));
    background: color-mix(in srgb, var(--role, var(--c-sky)) 8%, var(--c-paper));
    color: var(--role, var(--c-sky));

    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--role, var(--c-sky)) 15%, var(--c-paper));
    }
  }

  .selected {
    background: var(--role, var(--c-sky));
    color: var(--c-paper);
    box-shadow: 0 4px 0 color-mix(in srgb, var(--role, var(--c-sky)) 70%, black);

    &:active {
      box-shadow: 0 2px 0 color-mix(in srgb, var(--role, var(--c-sky)) 70%, black);
    }
  }

  .small {
    padding: 8px 14px;
    font-size: 13px;
  }

  .error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid color-mix(in srgb, var(--c-danger) 35%, transparent);
    border-radius: 10px;
    background: var(--c-danger-wash);
    color: var(--c-danger);
    font-size: 13px;

    button {
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
    }
  }

  .waiting {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
  }

  @media (max-width: 820px) {
    .role-grid {
      grid-template-columns: 1fr;
    }

    .role-card {
      &:nth-child(1),
      &:nth-child(2),
      &:nth-child(3) {
        transform: none;
      }
    }
  }

  @media (max-width: 540px) {
    .shell {
      width: calc(100% - 32px);
      padding: 26px 0 88px;
    }
  }
</style>
