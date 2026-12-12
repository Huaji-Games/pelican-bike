<script lang="ts">
  import { goto } from '$app/navigation';
  import { ROLE_META, type InputAction, type Role } from '@pelicant/shared';
  import {
    countdown,
    connected,
    courseMap,
    leavingRoom,
    me,
    quitMatch,
    room,
    snapshot,
  } from '#lib/state/game.ts';
  import Controls from './Controls.svelte';
  import RoleGlyph from './RoleGlyph.svelte';
  import {crashLabels} from '../game/crashFeedback';
  import DangerVignette from './DangerVignette.svelte';
  import { chaserAppearance } from '../game/chaserAppearance';
  import { audioSettings, toggleSound } from '#lib/audio/settings.ts';
  import { playSfx } from '#lib/audio/sfx.ts';

  let {
    onAction,
    touch = false,
    rotated = false,
  }: {
    onAction: (action: InputAction, pressed: boolean) => void;
    /** Use the full-screen gesture controls instead of keycap buttons. */
    touch?: boolean;
    /** True when the game shell is rotated 90 degrees on a portrait phone. */
    rotated?: boolean;
  } = $props();

  let remaining = $state(0);

  const bike = $derived($snapshot?.bike);
  const chaseGap = $derived(
    $snapshot ? Math.max(0, $snapshot.bike.x - $snapshot.chaseX) : 0,
  );
  const seconds = $derived((($snapshot?.elapsedMs ?? 0) / 1000).toFixed(1));
  // The sim runs in px/s; ~0.025 m per px puts the top speed near 38 km/h.
  const kmh = $derived(Math.max(0, Math.round((bike?.speed ?? 0) * 0.09)));
  const progress = $derived(Math.min(100, Math.max(0, ($snapshot?.progress ?? 0) * 100)));
  const danger = $derived($room?.phase === 'playing' && !!$snapshot && chaseGap <= 300);
  const chaser = $derived(chaserAppearance($courseMap?.biome ?? 'beach').label);
  const jumpLabel = $derived.by(() => {
    if (!bike) return '等待开始';
    // Jumping is now a plain cooldown, so only two states matter to the player.
    const labels = {
      ready: '可以戳地',
      cooldown: `冷却 ${(bike.jumpCooldownMs / 1000).toFixed(1)}s`,
      resetting: '正在恢复',
    } as Record<string, string>;
    return labels[bike.jumpStatus] ?? '可以戳地';
  });

  const role = $derived<Role | ''>($me?.role ?? '');
  const roleColor = $derived(role ? ROLE_META[role].color : 'var(--c-ink-soft)');
  const soundOn = $derived($audioSettings.music || $audioSettings.sfx);

  function toggleAudio(): void {
    toggleSound();
    // Confirm the new state out loud, but only when turning sound back on.
    if (!soundOn) playSfx('click');
  }

  // How much of the course the avalanche has already swallowed. The red mass
  // creeps toward the pelican as the gap closes, which reads faster than a number.
  const chasePct = $derived(
    Math.max(0, Math.min(progress, progress - Math.min(30, chaseGap / 90))),
  );

  function mateActive(who: Role | ''): boolean {
    if (!who) return false;
    const activity = $snapshot?.activity;
    if (!activity) return false;
    if (who === 'feet') return activity.feet;
    if (who === 'beak') return activity.beak;
    return activity.body !== 0;
  }

  /**
   * Leave the match, not the team.
   *
   * The button used to call `leaveRoom`, which gave up the seat and went to the
   * home page - a rider who just wanted out of a bad run lost their place. Now
   * it returns to the lobby with the role intact; the room's own leave button is
   * still what gives up the seat.
   */
  async function quit(): Promise<void> {
    if ($leavingRoom) return;
    leavingRoom.set(true);
    try {
      await quitMatch();
      await goto('/lobby');
    } finally {
      leavingRoom.set(false);
    }
  }

  $effect(() => {
    const current = $countdown;
    if (!current) {
      remaining = 0;
      return;
    }
    const update = () => {
      remaining = Math.max(0, Math.ceil((current.startAt - Date.now()) / 1000));
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  });
</script>

{#if $room}
  {@const currentRoom = $room}
  <div class="hud">
    <DangerVignette distance={chaseGap} active={danger} />
    <div class="hud-top">
      <div class="rider-card" style:--role={roleColor}>
        <span class="rider-role">{role ? ROLE_META[role].label : '观众'}</span>
        <div class="rider-stat">
          <b>{seconds}</b>
          <span>s</span>
        </div>
        <div class="rider-stat">
          <b>{kmh}</b>
          <span>km/h</span>
        </div>
      </div>

      <div class="track-strip{danger ? ' danger' : ''}" aria-hidden="true">
        <span class="track-cap track-cap--chase">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
            <path d="M2.5 18.5 9 7.5l6.5 11z" stroke-linejoin="round" />
            <path d="M13.5 18.5 18 10.5l4 8z" stroke-linejoin="round" />
            <path d="m7 13.6 2 3.4 2-3.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>

        <div class="track-bar">
          <div class="track-rail">
            <div class="track-fill" style="width: {progress}%"></div>
            <div class="track-chase" style="width: {chasePct}%"></div>
          </div>
          <div class="track-rider" style="left: {Math.min(98.5, Math.max(1.5, progress))}%">
            <RoleGlyph role={role || 'feet'} color={roleColor} size={26} />
          </div>
        </div>

        <span class="track-cap track-cap--finish">
          <span class="chequer"></span>
        </span>
      </div>

      <div class="hud-actions">
        {#if !$connected}
          <span class="reconnect-pill" role="status">
            <span class="lamp"></span>
            重连中…
          </span>
        {/if}
        <button
          class="icon-btn"
          type="button"
          aria-label={soundOn ? '关闭声音' : '打开声音'}
          title={soundOn ? '关闭声音' : '打开声音'}
          aria-pressed={soundOn}
          onclick={toggleAudio}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 9.5h3l4.5-3.5v12L7 14.5H4z" stroke-linejoin="round" />
            {#if soundOn}
              <path d="M15.5 9a4 4 0 0 1 0 6" stroke-linecap="round" />
              <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" stroke-linecap="round" />
            {:else}
              <path d="m15.5 9.5 5 5M20.5 9.5l-5 5" stroke-linecap="round" />
            {/if}
          </svg>
        </button>
        <button
          class="icon-btn"
          id="hud-exit"
          type="button"
          aria-label="退出对局"
          title="退出对局"
          onclick={quit}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
            <path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4" stroke-linecap="round" />
            <path d="M10 8 6 12l4 4M6 12h10" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </div>

    <div class="hud-bottom">
      <div class="hud-left">
        {#if role === 'body'}
          <div class="status-pill">
            {bike?.grounded ? '贴地' : '腾空'} · {Math.round((bike?.angle ?? 0)*180/Math.PI)}°
            <span class="lean-track" title="重心：左=后仰 右=前倾">
              <!-- Body lean is a held posture, so show where the weight actually is
                   plus a neutral tick, rather than a spring that always centres. -->
              <span class="lean-zero"></span>
              <span
                class="lean-needle"
                style="left: {50 + Math.min(50, Math.max(-50, (bike?.lean ?? 0) * 50))}%"
              ></span>
            </span>
          </div>
        {/if}
        {#if role === 'beak'}
          <div class="status-pill{bike?.canJump ? ' ready' : ''}">
            <span class="lamp"></span>
            {jumpLabel}
          </div>
        {/if}

        <div class="status-pill">{chaser}距离 {Math.round(chaseGap / 200)} 米</div>
        {#if bike?.hazardImpact}
          <div class="status-pill">{bike.hazardImpact==='tide'?'海水拍上来了，车速掉了一截，稳住别再翻':'轮子被荆棘缠住了，下一段记得跳过去'}</div>
        {/if}
        {#if bike?.descentRisk !== 'safe' && bike?.descentRisk}
          <div class="status-pill" style="border-color: #d88435; color: #8d321d">前面是下坡，压住车头，别冲过头了</div>
        {/if}
        {#if bike?.jumpStatus === 'resetting' && bike.lastCrashReason}
          <div class="status-pill" style="color: #a13624">{crashLabels[bike.lastCrashReason]}</div>
        {/if}
        <div class="mate-pills">
          {#each currentRoom.players as player (player.id)}
            <div
              class="mate-pill"
              class:active={mateActive(player.role)}
              class:offline={!player.connected}
              style:--role={player.role ? ROLE_META[player.role].color : 'var(--c-ink-soft)'}
            >
              <span class="mate-key">{player.role ? ROLE_META[player.role].label : '待'}</span>
              <span class="mate-name">{player.nickname}</span>
            </div>
          {/each}
        </div>
      </div>
    </div>

    <!-- Controls live directly under `.hud`, not inside `.hud-bottom`. The touch
         gesture surface is a full-bleed overlay, and any positioned ancestor
         between it and `.game-page` would clip it to that ancestor's box - the
         bottom bar in this case, which is exactly the "controls squeezed into a
         strip at the bottom" bug. -->
    <Controls role={role} canJump={bike?.canJump ?? false} disabled={currentRoom.phase !== 'playing' || !$connected} {jumpLabel} {touch} {rotated} {onAction} />

    {#if currentRoom.phase === 'countdown'}
      <div class="countdown-overlay">
        <div class="countdown-card">
          <div class="num">{remaining > 0 ? remaining : 'GO'}</div>
          <div class="label">准备好，三个人一起骑</div>
        </div>
      </div>
    {/if}
  </div>
{/if}
