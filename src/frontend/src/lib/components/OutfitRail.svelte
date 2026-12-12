<script lang="ts">
  import { onMount } from 'svelte';
  import type { Outfit } from '#lib/state/appearance.ts';

  let {
    outfits,
    selected,
    onSelect,
  }: {
    outfits: readonly Outfit[];
    selected: string;
    onSelect: (outfit: Outfit) => void;
  } = $props();

  const SLOTS = 5;
  const CELL = 64; // 56px square + 8px gap
  const REPEATS = 30; // long strip; start in the middle, nobody reaches an end
  const WHEEL_COOLDOWN = 70;

  let viewport = $state<HTMLDivElement | null>(null);
  let hovered = $state<string | null>(null);

  let offset = $state(0);
  let target = $state(0);
  let raf = 0;
  let lastWheel = 0;

  const strip = $derived(Array.from({ length: REPEATS }, () => outfits).flat());
  const period = $derived(outfits.length * CELL);

  function centerFor(index: number): number {
    return index * CELL - ((SLOTS - 1) * CELL) / 2;
  }

  function maxScroll(): number {
    const el = viewport;
    const height = el?.clientHeight ?? SLOTS * CELL;
    return strip.length * CELL - height;
  }

  function clamp(value: number): number {
    return Math.min(Math.max(0, maxScroll()), Math.max(0, value));
  }

  /** Nearest occurrence of slot `index`, so a click never takes the long way. */
  function nearestFor(index: number): number {
    const base = centerFor(index);
    const k = Math.round((offset - base) / period);
    return clamp(base + k * period);
  }

  function tick(): void {
    const delta = target - offset;
    if (Math.abs(delta) < 0.5) {
      offset = target;
      raf = 0;
      return;
    }
    offset += delta * 0.28;
    raf = requestAnimationFrame(tick);
  }

  function moveTo(next: number): void {
    target = clamp(next);
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function step(delta: number): void {
    moveTo(target + delta * CELL);
  }

  onMount(() => {
    const at = Math.max(0, outfits.findIndex((o) => o.id === selected));
    const middle = Math.floor(REPEATS / 2) * period;
    offset = clamp(middle + centerFor(at));
    target = offset;
  });

  function wheel(node: HTMLElement) {
    const listener = (event: WheelEvent) => {
      event.preventDefault();
      const now = performance.now();
      if (now - lastWheel < WHEEL_COOLDOWN) return;
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (delta === 0) return;
      lastWheel = now;
      step(delta > 0 ? 1 : -1);
    };
    node.addEventListener('wheel', listener, { passive: false });
    return { destroy: () => node.removeEventListener('wheel', listener) };
  }

  function pick(outfit: Outfit): void {
    const at = outfits.findIndex((o) => o.id === outfit.id);
    if (at < 0) return;
    moveTo(nearestFor(at));
    onSelect(outfit);
  }
</script>

<div class="rail" bind:this={viewport} use:wheel>
  <div class="strip" style:transform={`translate3d(0, ${-offset}px, 0)`}>
    {#each strip as outfit, i (i)}
      <div class="cell">
        <button
          class="thumb"
          class:hovered={hovered === outfit.id}
          class:selected={outfit.id === selected}
          style:--body={outfit.body}
          style:--accent={outfit.accent}
          title={outfit.name}
          onmouseenter={() => (hovered = outfit.id)}
          onmouseleave={() => (hovered = null)}
          onfocus={() => (hovered = outfit.id)}
          onblur={() => (hovered = null)}
          onclick={() => pick(outfit)}
        >
          <span class="swatch"></span>
        </button>
      </div>
    {/each}
  </div>
</div>

<style lang="scss">
  /* A very long repeated strip, opened at its middle. Wheel = one cell up or
     down; click = nearest occurrence, always animated. No wrap logic at all. */
  .rail {
    position: relative;
    height: 320px; /* 5 × 64 */
    width: 100%;
    overflow: hidden;
  }

  .strip {
    display: flex;
    flex-direction: column;
    align-items: center;
    will-change: transform;
  }

  .cell {
    flex: 0 0 64px;
    height: 64px;
    width: 100%;
    display: grid;
    place-items: center;
  }

  .thumb {
    width: 56px;
    height: 56px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  .swatch {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 6px;
    background:
      linear-gradient(135deg, var(--accent) 0 42%, transparent 42%),
      var(--body);
    box-shadow: inset 0 0 0 1px rgba(11, 21, 38, 0.16);
    transition:
      transform 140ms ease,
      box-shadow 140ms ease;
  }

  .thumb.hovered .swatch {
    transform: scale(1.08);
  }

  .thumb.selected .swatch {
    box-shadow:
      inset 0 0 0 3px #fff,
      inset 0 0 0 4px rgba(11, 21, 38, 0.45);
  }

  @media (prefers-reduced-motion: reduce) {
    .thumb.hovered .swatch {
      transform: none;
    }
  }
</style>
