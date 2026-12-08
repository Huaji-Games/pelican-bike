<script lang="ts">
  import { onMount } from 'svelte';
  import { initGame } from '#lib/state/game.ts';
  import '../styles/global.scss';

  let { children } = $props();

  onMount(() => {
    initGame();
  });
</script>

{@render children()}
