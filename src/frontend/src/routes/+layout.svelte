<script lang="ts">
  import { onMount } from 'svelte';
  import { onNavigate } from '$app/navigation';
  import '@fontsource/barlow/latin-400.css';
  import '@fontsource/barlow/latin-500.css';
  import '@fontsource/barlow/latin-600.css';
  import '@fontsource/barlow/latin-700.css';
  import '@fontsource/barlow/latin-800.css';
  import '@fontsource/barlow/latin-900.css';
  import '@fontsource/barlow-condensed/latin-900.css';
  import '@chinese-fonts/dyh/dist/SmileySans-Oblique/result.css';
  import barlow500Url from '@fontsource/barlow/files/barlow-latin-500-normal.woff2?url';
  import barlowCondensed900Url from '@fontsource/barlow-condensed/files/barlow-condensed-latin-900-normal.woff2?url';
  import smileyCommonUrl from '@chinese-fonts/dyh/dist/SmileySans-Oblique/4055c8b28ab5185d0c2bf4a133043526.woff2?url';
  import { initGame } from '#lib/state/game.ts';
  import AudioDirector from '#lib/components/AudioDirector.svelte';
  import '../styles/global.scss';

  let { children } = $props();

  onMount(() => {
    initGame();
  });

  // Same-document view transitions for client-side navigation. Skipped when the
  // browser can't do them, when motion is reduced, and when entering the game
  // (the Phaser canvas mounts after the snapshot, so a crossfade flashes the
  // bare sky instead of a loaded scene).
  onNavigate((navigation) => {
    if (typeof document === 'undefined' || !document.startViewTransition) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (navigation.to?.url.pathname === '/game') return;

    return new Promise<void>((resolve) => {
      document.startViewTransition(async () => {
        resolve();
        await navigation.complete;
      });
    });
  });
</script>

<svelte:head>
  <!-- Preload the fonts used above the fold so they land before first paint. -->
  <link rel="preload" href={barlow500Url} as="font" type="font/woff2" crossorigin="anonymous" />
  <link
    rel="preload"
    href={barlowCondensed900Url}
    as="font"
    type="font/woff2"
    crossorigin="anonymous"
  />
  <link rel="preload" href={smileyCommonUrl} as="font" type="font/woff2" crossorigin="anonymous" />
</svelte:head>

{@render children()}
<AudioDirector />
