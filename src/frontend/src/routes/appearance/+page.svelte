<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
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
  import { pushOutfit } from '#lib/state/game.ts';

  const pelican = $derived(findPelican($appearance.pelican));
  const bike = $derived(findBike($appearance.bike));

  onMount(() => {
    hydrateAppearance();
    return syncThemeColor('--c-theme-home');
  });

  /**
   * Save the pick, then tell the room.
   *
   * The saved value is what the player actually wears next time, but the room is
   * what paints everyone's screen. Pushing here means the choice made on this
   * standalone page is the one the team sees, instead of silently reverting to
   * the default in game. `pushOutfit` is a no-op outside a lobby, so browsing
   * skins before joining costs nothing.
   */
  function pickPelican(outfit: Outfit): void {
    setPelicanOutfit(outfit.id);
    void pushOutfit({ pelican: outfit.id });
  }

  function pickBike(outfit: Outfit): void {
    setBikeOutfit(outfit.id);
    void pushOutfit({ bike: outfit.id });
  }
</script>

<div class="outfits">
  <header class="bar">
    <button class="back" use:press onclick={() => goto('/')}>← 返回</button>
    <h1>外观</h1>
    <span class="hint">点选色块切换</span>
  </header>

  <div class="stage">
    <!-- Pelican picker. A horizontal rail on every screen size: the whole set is
         chosen here, and the preview below shows the two picks together. -->
    <div class="picker-panel">
      <span class="rail-label">鹈鹕</span>
      <OutfitRail
        outfits={PELICAN_OUTFITS}
        selected={pelican.id}
        orientation="horizontal"
        onSelect={pickPelican}
      />
    </div>

    <!-- One preview, not two: the pelican is drawn riding the bike, so the
         combination reads as a single character instead of two swatches that
         the player has to imagine together. -->
    <section class="preview">
      <div class="preview-head">
        <h2>{pelican.name} · {bike.name}</h2>
        <p>{pelican.note}　{bike.note}</p>
      </div>

      <!-- A flat beach backdrop, drawn in the same SVG as the rig. The preview
           used to sit on white, which is almost the same value as the default
           snow pelican and made the bird hard to pick out. A simple sky/sand
           split costs nothing and frames every skin at once. -->
      <div class="art-frame">
        <svg class="art" viewBox="0 0 360 300" role="img" aria-label={`外观预览：${pelican.name} 鹈鹕，${bike.name} 自行车`}>
          <defs>
            <linearGradient id="preview-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#bfe6f7" />
              <stop offset="100%" stop-color="#e4f6f2" />
            </linearGradient>
          </defs>
          <!-- Sky, sea, sand. Three flat bands, no detail: it only needs to be a
               background, not a scene. -->
          <rect x="0" y="0" width="360" height="300" fill="url(#preview-sky)" />
          <rect x="0" y="176" width="360" height="34" fill="#4fb3c4" opacity="0.85" />
          <rect x="0" y="206" width="360" height="24" fill="#7ed6cd" opacity="0.9" />
          <path d="M0 228 Q90 214 180 228 T360 228 L360 300 L0 300 Z" fill="#f0dda8" />
          <circle cx="300" cy="60" r="26" fill="#fff2b6" opacity="0.85" />

          <!-- Bike: wheels, frame, handlebars. Drawn first so the bird sits on top. -->
          <circle cx="96" cy="238" r="42" fill="none" stroke="#0b1526" stroke-width="9" />
          <circle cx="262" cy="238" r="42" fill="none" stroke="#0b1526" stroke-width="9" />
          <circle cx="96" cy="238" r="42" fill="none" stroke={bike.accent} stroke-width="3" opacity="0.55" />
          <circle cx="262" cy="238" r="42" fill="none" stroke={bike.accent} stroke-width="3" opacity="0.55" />
          <path
            d="M96 238 L152 238 L196 170 L262 238 M152 238 L172 170 M196 170 L224 170"
            fill="none"
            stroke={bike.body}
            stroke-width="9"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path d="M152 238 L172 170 M196 170 L224 170" fill="none" stroke={bike.accent} stroke-width="4" stroke-linecap="round" />
          <rect x="214" y="158" width="32" height="9" rx="4" fill={bike.accent} stroke="#0b1526" stroke-width="3" />
          <circle cx="96" cy="238" r="6" fill="#0b1526" />
          <circle cx="262" cy="238" r="6" fill="#0b1526" />

        <!-- Pelican: sitting where the saddle would be, leaning over the bars. -->
        <ellipse cx="182" cy="150" rx="68" ry="44" fill={pelican.body} stroke="#0b1526" stroke-width="4" />
        <path
          d="M216 128 C238 92 244 74 254 58"
          stroke={pelican.body}
          stroke-width="23"
          stroke-linecap="round"
          fill="none"
        />
        <circle cx="255" cy="50" r="20" fill={pelican.body} stroke="#0b1526" stroke-width="4" />
        <path
          d="M272 46 L306 60 L272 68 Z"
          fill={pelican.detail?.beak ?? pelican.accent}
          stroke="#0b1526"
          stroke-width="3"
        />
        {#if pelican.detail?.iris}
          <circle cx="263" cy="44" r="6" fill={pelican.detail.iris} stroke="#0b1526" stroke-width="2" />
          <circle cx="263" cy="44" r="3" fill={pelican.detail.pupil ?? '#0b1526'} />
        {:else}
          <circle cx="262" cy="44" r="3.2" fill="#0b1526" />
        {/if}
        <ellipse
          cx="172"
          cy="146"
          rx="34"
          ry="22"
          fill={pelican.detail?.wing ?? pelican.accent}
          opacity={pelican.detail?.wing ? 1 : 0.7}
          stroke="#0b1526"
          stroke-width="3"
        />
          <!-- Flipper reaching down to the pedal. -->
          <path d="M148 176 L160 214" stroke={pelican.detail?.leg ?? pelican.accent} stroke-width="8" stroke-linecap="round" />
          <path d="M206 178 L214 212" stroke={pelican.detail?.leg ?? pelican.accent} stroke-width="8" stroke-linecap="round" />
        </svg>
      </div>

      <div class="preview-foot">
        <span class="dot" style:background={pelican.body}></span>
        <span class="dot" style:background={pelican.accent}></span>
        <span class="dot" style:background={bike.body}></span>
        <span class="dot" style:background={bike.accent}></span>
        <span class="id">#{pelican.id} · #{bike.id}</span>
      </div>
    </section>

    <div class="picker-panel">
      <span class="rail-label">自行车</span>
      <OutfitRail
        outfits={BIKE_OUTFITS}
        selected={bike.id}
        orientation="horizontal"
        onSelect={pickBike}
      />
    </div>
  </div>

  <p class="footnote">挑好就生效，不用保存。</p>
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
    /* Three stacked bands: pelican picker, preview, bike picker. This works the
       same on a phone and a desktop, and keeps the preview between the two
       controls that change it, so a pick is immediately visible. */
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(10px, 2vh, 20px);
    width: min(720px, 100%);
    margin: 0 auto;
    padding: 0 clamp(12px, 3vw, 28px);
    flex: 1;
    min-height: 0;
  }

  .picker-panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 100%;
    /* The rail repeats its strip so scrolling never hits an edge, which means a
       window wider than the catalog shows the same skin twice side by side and
       reads as a duplicate rather than a loop. Six 64px cells is the whole
       catalog for both lists, so cap the window at exactly that. */
    max-width: 384px;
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
    gap: 8px;
    width: 100%;
    padding: clamp(12px, 2.4vw, 22px);
    border: 1px solid var(--c-edge);
    border-radius: 18px;
    background: var(--c-paper);
    box-shadow: 6px 6px 0 var(--c-line);
  }

  .preview-head {
    text-align: center;

    h2 {
      margin: 0 0 3px;
      font-family: var(--font-display);
      font-size: clamp(20px, 3vw, 28px);
      font-weight: 900;
    }

    p {
      margin: 0;
      color: var(--c-ink-muted);
      font-size: 12px;
    }
  }

  .art-frame {
    width: min(340px, 76%);
    overflow: hidden;
    border-radius: 14px;
    box-shadow: inset 0 0 0 1px var(--c-line);
  }

  .art {
    display: block;
    width: 100%;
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

  /* A phone in landscape has very little height, so the preview gives up some
     of its art rather than pushing the pickers off screen. */
  @media (max-height: 520px) {
    .stage {
      gap: 6px;
    }

    .preview {
      padding: 8px 12px;
    }

    .art-frame {
      width: min(190px, 42%);
    }

    .preview-head p {
      display: none;
    }

    .footnote {
      display: none;
    }
  }
</style>
