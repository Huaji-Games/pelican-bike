<script lang="ts">
  import type { Outfit } from '@pelicant/shared';

  /**
   * Compact outfit row used by the lobby.
   *
   * The full-screen `/appearance` page has the big scrolling rail; in the lobby
   * the same catalog has to fit next to the course picker and the ready button,
   * so it is a plain row of swatches with the name on hover.
   */
  let {
    label,
    outfits,
    selected,
    onSelect,
  }: {
    label: string;
    outfits: readonly Outfit[];
    selected: string;
    onSelect: (outfit: Outfit) => void;
  } = $props();

  const current = $derived(outfits.find((o) => o.id === selected) ?? outfits[0]);
</script>

<div class="picker">
  <span class="label">{label}</span>
  <div class="row" role="radiogroup" aria-label={label}>
    {#each outfits as outfit (outfit.id)}
      <button
        type="button"
        role="radio"
        class="swatch"
        class:on={outfit.id === selected}
        aria-checked={outfit.id === selected}
        aria-label={`${label} ${outfit.name}`}
        title={`${outfit.name} · ${outfit.note}`}
        style:--body={outfit.body}
        style:--accent={outfit.accent}
        onclick={() => onSelect(outfit)}
      >
        <span class="dot"></span>
      </button>
    {/each}
  </div>
  <span class="name">{current?.name ?? ''}</span>
</div>

<style lang="scss">
  .picker {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .label {
    min-width: 3.2em;
    font-size: 0.78rem;
    letter-spacing: 0.08em;
    opacity: 0.62;
  }

  .row {
    display: flex;
    gap: 8px;
  }

  .swatch {
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    display: grid;
    place-items: center;
    box-shadow: 0 0 0 2px rgba(15, 30, 54, 0.16);
    transition:
      box-shadow 160ms ease,
      transform 160ms ease;
  }

  .swatch:hover {
    transform: translateY(-1px);
  }

  .swatch.on {
    box-shadow:
      0 0 0 2px rgba(15, 30, 54, 0.16),
      0 0 0 5px rgba(15, 30, 54, 0.38);
  }

  .dot {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--accent) 0 38%, transparent 38%), var(--body);
    box-shadow: inset 0 0 0 1px rgba(11, 21, 38, 0.22);
  }

  .name {
    font-size: 0.82rem;
    opacity: 0.72;
    min-width: 4em;
  }
</style>
