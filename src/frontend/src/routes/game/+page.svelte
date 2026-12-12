<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { get } from 'svelte/store';
  import { DEFAULT_MAP_ID, type GameMap, type InputAction } from '@pelicant/shared';  import Hud from '#lib/components/Hud.svelte';
  import ResultModal from '#lib/components/ResultModal.svelte';
  import { createMatchStats, pickHighlight, resetMatchStats, recordMatchStats } from '#lib/game/highlights.ts';
  import { press } from '#lib/motion/actions.ts';
  import { getSocket } from '#lib/net/socket.ts';
  import { courseMap, finish, leaveRoom, nextCourse, rematch, room, sessionReady, snapshot } from '#lib/state/game.ts';
  import { appearance, hydrateAppearance } from '#lib/state/appearance.ts';
  import { syncThemeColor } from '#lib/theme.ts';
  import { createViewport } from '#lib/ui/viewport.svelte.ts';
  import { shellSize, shellTransform } from '#lib/ui/viewport.ts';

  let container = $state<HTMLDivElement | null>(null);
  let map = $state<GameMap | null>(null);
  let mapError = $state<string | null>(null);
  let seq = 0;
  let game: import('phaser').Game | null = null;

  const viewport = createViewport();
  const view = $derived(viewport.current);
  const rotated = $derived(view.mode === 'rotated');
  // The shell is laid out in *logical* pixels: on a portrait phone that is the
  // device's long edge across, so the course gets the widest possible view
  // without asking the player to unlock their rotation setting.
  const shell = $derived(shellSize(view));
  const transform = $derived(shellTransform(view));

  // Flavour numbers for the result card, derived from the snapshot stream.
  const stats = $state(createMatchStats());
  let seenMatch = '';

  $effect(() => {
    const snap = $snapshot;
    if (!snap) return;

    if (snap.matchId !== seenMatch) {
      seenMatch = snap.matchId;
      resetMatchStats(stats);
    }
    if (snap.phase !== 'playing' && snap.phase !== 'finished') return;
    untrack(() => recordMatchStats(stats, snap));
  });

  const highlight = $derived($finish ? pickHighlight(stats, $finish) : null);

  async function playAgain(): Promise<void> {
    await rematch();
  }

  async function playNext(): Promise<void> {
    await nextCourse();
  }

  async function goHome(): Promise<void> {
    await leaveRoom();
    goto('/');
  }

  onMount(() => {
    // Match the mobile browser chrome to the bright game sky.
    const restoreTheme = syncThemeColor('--c-theme-game');
    const stopViewport = viewport.start();
    // The saved pick is what this client paints, so make sure it is loaded
    // before the scene reads it out of the registry.
    hydrateAppearance();
    return () => {
      stopViewport();
      restoreTheme();
    };
  });

  // Load whatever course the room has selected. It changes when the room moves
  // to the next stage or someone picks another course from the result screen.
  $effect(() => {
    const courseId = $room?.courseId ?? DEFAULT_MAP_ID;
    let cancelled = false;
    fetch(`/api/maps/${courseId}`)
      .then((res) => {
        if (!res.ok) throw new Error('赛道加载失败');
        return res.json() as Promise<GameMap>;
      })
      .then((data) => {
        if (!cancelled) {
          map = data;
          courseMap.set(data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) mapError = err instanceof Error ? err.message : '赛道加载失败';
      });
    return () => {
      cancelled = true;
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
    // Only the map and the container identity matter here. The shell size is
    // read once at creation and then applied through Phaser's own resize on
    // every viewport change, so rotating a phone never tears down the scene.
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

        const initial = get(snapshot);
        const startSize = untrack(() => shell);
        const instance = new Phaser.Game({
          type: Phaser.AUTO,
          parent,
          transparent: true,
          scale: {
            // NONE, not RESIZE. RESIZE makes Phaser poll the parent element and
            // adopt its size, and on a rotated phone that parent rect is the
            // portrait footprint - so it kept measuring 390x844 and rendering
            // the whole scene squashed. With NONE this component owns the size
            // outright and pushes it through `scale.resize` on every change.
            mode: Phaser.Scale.NONE,
            width: startSize.width,
            height: startSize.height,
          },
          render: { antialias: true },
          scene: [GameScene],
        });
        instance.registry.set('map', currentMap);
        // Cosmetics are per-viewer: hand the scene this client's own outfit so
        // it paints the rig locally instead of reading a combination off the
        // snapshot. Reading it once at creation is enough - the pick is fixed
        // before a match starts.
        instance.registry.set('outfit', get(appearance));
        if (initial) instance.registry.set('snapshot', initial);
        game = instance;
        // Expose the running game for debugging and automated visual checks.
        // It is a plain reference to the instance we already created, so it
        // costs nothing and makes "is the scene actually drawing" testable.
        (window as unknown as { __pelicantGame?: unknown }).__pelicantGame = instance;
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

  // Keep the canvas in step with the logical shell size. Phaser's RESIZE mode
  // follows the parent element, but the parent only changes size when the shell
  // does, so an explicit resize here is both cheap and exact.
  $effect(() => {
    const size = shell;
    const instance = game;
    if (!instance) return;
    instance.scale.resize(size.width, size.height);
  });

  function send(action: InputAction, pressed: boolean): void {
    seq += 1;
    getSocket().emit('game:input', { seq, action, pressed });
  }
</script>

<div class="game-shell" class:rotated style:--shell-w="{shell.width}px" style:--shell-h="{shell.height}px" style:transform={transform}>
  <div class="game-page" class:touch-ui={view.isPhone}>
    <div
      class="game-canvas"
      bind:this={container}
      style:width="{shell.width}px"
      style:height="{shell.height}px"
    ></div>

    {#if mapError}
      <div class="game-error">
        <div class="error-card">
          <p class="subtle">{mapError}</p>
          <button class="btn btn-ghost" use:press onclick={() => goto('/lobby')}>返回大厅</button>
        </div>
      </div>
    {/if}

    <Hud onAction={send} touch={view.isPhone} {rotated} />

    {#if $finish}
      <ResultModal
        finish={$finish}
        room={$room}
        {highlight}
        onRematch={playAgain}
        onNext={playNext}
        onHome={goHome}
      />
    {/if}
  </div>
</div>

<style lang="scss">
  /* The shell is what gets rotated on a portrait phone. In landscape it is a
     plain full-viewport box; when rotated its size is the logical long-edge by
     short-edge box and the transform turns it to face the player. */
  .game-shell {
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100dvh;
    overflow: hidden;
    transform-origin: top left;

    &.rotated {
      width: var(--shell-w);
      height: var(--shell-h);
    }
  }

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
