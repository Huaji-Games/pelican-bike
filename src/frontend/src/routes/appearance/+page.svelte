<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { get } from 'svelte/store';
  import OutfitRail from '#lib/components/OutfitRail.svelte';
  import { press } from '#lib/motion/actions.ts';
  import { syncThemeColor } from '#lib/theme.ts';
  import {
    appearance,
    BIKE_OUTFITS,
    findBike,
    findPelican,
    hydrateAppearance,
    PELICAN_OUTFITS,
    setBikeOutfit,
    setPelicanOutfit,
    type Outfit,
  } from '#lib/state/appearance.ts';

  const pelican = $derived(findPelican($appearance.pelican));
  const bike = $derived(findBike($appearance.bike));

  onMount(() => {
    hydrateAppearance();
    const saved = get(appearance);
    if (saved.pelican !== $appearance.pelican) setPelicanOutfit(saved.pelican);
    if (saved.bike !== $appearance.bike) setBikeOutfit(saved.bike);
    return syncThemeColor('--c-theme-home');
  });

  function pickPelican(outfit: Outfit): void {
    setPelicanOutfit(outfit.id);
  }

  function pickBike(outfit: Outfit): void {
    setBikeOutfit(outfit.id);
  }
</script>

<div class="outfits">
  <header class="bar">
    <button class="back" use:press onclick={() => goto('/')}>← 返回</button>
    <h1>外观</h1>
    <span class="hint">滚轮／滑动切外观</span>
  </header>

  <div class="stage">
    <div class="rail-frame">
      <OutfitRail outfits={PELICAN_OUTFITS} selected={pelican.id} onSelect={pickPelican} />
      <span class="rail-label">鹈鹕</span>
    </div>

    <section class="preview">
      <div class="preview-head">
        <span class="kicker">鹈鹕 · Pelican</span>
        <h2>{pelican.name}</h2>
        <p>{pelican.note}</p>
      </div>

      <svg class="art" viewBox="0 0 260 260" role="img" aria-label={`鹈鹕外观 ${pelican.name}`}>
        <ellipse cx="128" cy="168" rx="70" ry="46" fill={pelican.body} stroke="#0b1526" stroke-width="4" />
        <path
          d="M164 146 C186 108 192 92 202 78"
          stroke={pelican.body}
          stroke-width="24"
          stroke-linecap="round"
          fill="none"
        />
        <circle cx="203" cy="70" r="21" fill={pelican.body} stroke="#0b1526" stroke-width="4" />
        <path d="M220 66 L256 80 L220 88 Z" fill={pelican.accent} stroke="#0b1526" stroke-width="3" />
        <circle cx="210" cy="64" r="3.2" fill="#0b1526" />
        <ellipse
          cx="118"
          cy="162"
          rx="36"
          ry="24"
          fill={pelican.accent}
          opacity="0.7"
          stroke="#0b1526"
          stroke-width="3"
        />
        <path d="M96 210 L88 236 M150 208 L158 236" stroke={pelican.accent} stroke-width="7" stroke-linecap="round" />
      </svg>

      <div class="preview-foot">
        <span class="dot" style:background={pelican.body}></span>
        <span class="dot" style:background={pelican.accent}></span>
        <span class="id">#{pelican.id}</span>
      </div>
    </section>

    <section class="preview">
      <div class="preview-head">
        <span class="kicker">自行车 · Bike</span>
        <h2>{bike.name}</h2>
        <p>{bike.note}</p>
      </div>

      <svg class="art" viewBox="0 0 300 220" role="img" aria-label={`自行车外观 ${bike.name}`}>
        <circle cx="78" cy="150" r="38" fill="none" stroke="#0b1526" stroke-width="9" />
        <circle cx="222" cy="150" r="38" fill="none" stroke="#0b1526" stroke-width="9" />
        <circle cx="78" cy="150" r="38" fill="none" stroke={bike.accent} stroke-width="3" opacity="0.55" />
        <circle cx="222" cy="150" r="38" fill="none" stroke={bike.accent} stroke-width="3" opacity="0.55" />
        <path
          d="M78 150 L132 150 L172 92 L222 150 M132 150 L150 92 M172 92 L196 92"
          fill="none"
          stroke={bike.body}
          stroke-width="9"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <path d="M132 150 L150 92 M172 92 L196 92" fill="none" stroke={bike.accent} stroke-width="4" stroke-linecap="round" />
        <rect x="188" y="82" width="30" height="9" rx="4" fill={bike.accent} stroke="#0b1526" stroke-width="3" />
        <circle cx="78" cy="150" r="6" fill="#0b1526" />
        <circle cx="222" cy="150" r="6" fill="#0b1526" />
      </svg>

      <div class="preview-foot">
        <span class="dot" style:background={bike.body}></span>
        <span class="dot" style:background={bike.accent}></span>
        <span class="id">#{bike.id}</span>
      </div>
    </section>

    <div class="rail-frame">
      <OutfitRail outfits={BIKE_OUTFITS} selected={bike.id} onSelect={pickBike} />
      <span class="rail-label">自行车</span>
    </div>
  </div>

  <p class="footnote">挑好就生效，不用保存。进房间以后，队友看到的就是这一身。</p>
</div>

<style lang="scss">
  .outfits {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    color: var(--c-ink);
    color-scheme: light;
    background:
      radial-gradient(1100px 560px at 12% -10%, var(--c-paper-glow) 0%, transparent 60%),
      radial-gradient(900px 520px at 88% 4%, var(--c-sky-glow) 0%, transparent 62%),
      linear-gradient(180deg, var(--c-snow-deep) 0%, var(--c-snow) 55%, var(--c-snow-fade) 100%);
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 16px;
    width: min(1280px, 100%);
    margin: 0 auto;
    padding: 18px clamp(16px, 3vw, 32px) 10px;

    h1 {
      margin: 0 auto 0 0;
      font-family: var(--font-display);
      font-size: 26px;
      font-weight: 900;
      letter-spacing: -0.01em;
    }
  }

  .back {
    padding: 8px 14px;
    border: 1px solid var(--c-edge);
    border-radius: 9px;
    background: var(--c-paper);
    color: var(--c-ink);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: 3px 3px 0 var(--c-line);
  }

  .hint {
    color: var(--c-ink-muted);
    font-size: 12px;
  }

  .stage {
    display: grid;
    /* Rails hug the viewport edges: no outer padding, no white margin. */
    grid-template-columns: 96px minmax(0, 1fr) minmax(0, 1fr) 96px;
    align-items: stretch;
    gap: 0;
    width: 100%;
    margin: 0;
    padding: 0;
    min-height: 0;
    flex: 1;
  }

  .rail-frame {
    display: flex;
    flex-direction: column;
    align-items: center;
    /* Sit the column in the vertical middle of the stage, not glued to the top. */
    justify-content: center;
    gap: 10px;
    padding: 10px 0 16px;
    overflow: hidden;
    max-height: 100%;
  }

  .rail-label {
    color: var(--c-ink-muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.14em;
  }

  .preview {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin: 12px;
    padding: clamp(16px, 2.4vw, 26px);
    border: 1px solid var(--c-edge);
    border-radius: 18px;
    background: var(--c-paper);
    box-shadow: 6px 6px 0 var(--c-line);
  }

  .preview-head {
    text-align: center;

    h2 {
      margin: 2px 0 4px;
      font-family: var(--font-display);
      font-size: clamp(26px, 3.4vw, 34px);
      font-weight: 900;
    }

    p {
      margin: 0;
      color: var(--c-ink-muted);
      font-size: 12px;
    }
  }

  .kicker {
    color: var(--c-ink-muted);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }

  .art {
    width: min(320px, 82%);
    height: auto;
  }

  .preview-foot {
    display: flex;
    align-items: center;
    gap: 8px;

    .dot {
      width: 14px;
      height: 14px;
      border-radius: 4px;
      box-shadow: 0 0 0 1px var(--c-line);
    }

    .id {
      margin-left: 4px;
      color: var(--c-ink-muted);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
  }

  .footnote {
    margin: 14px auto 18px;
    max-width: 46ch;
    color: var(--c-ink-muted);
    font-size: 11px;
    text-align: center;
  }

  @media (max-width: 900px) {
    .stage {
      grid-template-columns: 76px minmax(0, 1fr) minmax(0, 1fr) 76px;
      gap: 0;
      padding: 0;
    }

    .preview {
      margin: 8px;
      padding: 12px;
    }

    .art {
      width: min(220px, 86%);
    }
  }
</style>
