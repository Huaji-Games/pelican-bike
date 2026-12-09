<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { get } from 'svelte/store';
  import { DEFAULT_MAP_ID, type GameMap, type InputAction } from '@pelicant/shared';
  import Hud from '#lib/components/Hud.svelte';
  import ResultModal from '#lib/components/ResultModal.svelte';
  import { createMatchStats, pickHighlight, resetMatchStats } from '#lib/game/highlights.ts';
  import { press } from '#lib/motion/actions.ts';
  import { getSocket } from '#lib/net/socket.ts';
  import { finish, leaveRoom, rematch, room, sessionReady, snapshot } from '#lib/state/game.ts';
  import { syncThemeColor } from '#lib/theme.ts';

  let container = $state<HTMLDivElement | null>(null);
  let map = $state<GameMap | null>(null);
  let mapError = $state<string | null>(null);
  let seq = 0;
  let game: import('phaser').Game | null = null;

  // Flavour numbers for the result card, derived from the snapshot stream.
  const stats = createMatchStats();
  let seenMatch = '';
  let prevBeak = false;

  $effect(() => {
    const snap = $snapshot;
    if (!snap) return;

    if (snap.matchId !== seenMatch) {
      seenMatch = snap.matchId;
      resetMatchStats(stats);
      prevBeak = false;
    }
    if (snap.phase !== 'playing') return;

    stats.maxSpeedKmh = Math.max(stats.maxSpeedKmh, snap.bike.speed * 0.09);
    const gap = snap.bike.x - snap.chaseX;
    if (gap < stats.minChaseGap) stats.minChaseGap = gap;
    if (snap.crashCount > stats.crashes) stats.crashes = snap.crashCount;

    const beak = snap.activity?.beak ?? false;
    if (beak && !prevBeak) stats.jumps += 1;
    prevBeak = beak;
  });

  const highlight = $derived($finish ? pickHighlight(stats, $finish) : null);

  async function playAgain(): Promise<void> {
    await rematch();
  }

  async function goHome(): Promise<void> {
    await leaveRoom();
    goto('/');
  }

  onMount(() => {
    let cancelled = false;

    // Match the mobile browser chrome to the bright game sky.
    const restoreTheme = syncThemeColor('--c-theme-game');

    fetch(`/api/maps/${DEFAULT_MAP_ID}`)
      .then((res) => {
        if (!res.ok) throw new Error('赛道加载失败');
        return res.json() as Promise<GameMap>;
      })
      .then((data) => {
        if (!cancelled) map = data;
      })
      .catch((err: unknown) => {
        if (!cancelled) mapError = err instanceof Error ? err.message : '赛道加载失败';
      });
    return () => {
      cancelled = true;
      restoreTheme();
    };
  });

  $effect(() => {
    if (!$sessionReady) return;
    const current = $room;
    if (!current) {
      goto('/');
      return;
    }
    if (current.phase === 'lobby') goto('/lobby');
  });

  $effect(() => {
    const currentMap = map;
    const parent = container;
    if (!currentMap || !parent) return;

    let disposed = false;
    void (async () => {
      try {
        const [{ default: Phaser }, { GameScene }] = await Promise.all([
          import('phaser'),
          import('#lib/game/GameScene.ts'),
        ]);
        if (disposed) return;

        const instance = new Phaser.Game({
          type: Phaser.AUTO,
          parent,
          transparent: true,
          scale: {
            mode: Phaser.Scale.RESIZE,
            width: window.innerWidth,
            height: window.innerHeight,
          },
          render: { antialias: true },
          scene: [GameScene],
        });
        instance.registry.set('map', currentMap);
        const initial = get(snapshot);
        if (initial) instance.registry.set('snapshot', initial);
        game = instance;
      } catch (err) {
        mapError = err instanceof Error ? err.message : '游戏渲染初始化失败';
      }
    })();

    return () => {
      disposed = true;
      game?.destroy(true);
      game = null;
    };
  });

  function send(action: InputAction, pressed: boolean): void {
    seq += 1;
    getSocket().emit('game:input', { seq, action, pressed });
  }
</script>

<div class="game-page">
  <div class="game-canvas" bind:this={container}></div>

  {#if mapError}
    <div class="game-error">
      <div class="error-card">
        <p class="subtle">{mapError}</p>
        <button class="btn btn-ghost" use:press onclick={() => goto('/lobby')}>返回大厅</button>
      </div>
    </div>
  {/if}

  <Hud onAction={send} />

  {#if $finish}
    <ResultModal
      finish={$finish}
      room={$room}
      {highlight}
      onRematch={playAgain}
      onHome={goHome}
    />
  {/if}
</div>

<style lang="scss">
  .game-error {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: grid;
    place-items: center;
    padding: 24px;
    background: color-mix(in srgb, var(--c-sky-veil) 66%, transparent);
    backdrop-filter: blur(6px);
  }

  .error-card {
    display: grid;
    justify-items: center;
    gap: 18px;
    width: min(420px, 100%);
    padding: clamp(24px, 4vw, 34px);
    border: 1px solid var(--c-edge);
    border-radius: 16px;
    background: var(--c-paper);
    box-shadow: 6px 6px 0 var(--c-shadow);
    text-align: center;
  }
</style>
