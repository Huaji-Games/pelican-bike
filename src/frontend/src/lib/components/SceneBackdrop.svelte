<svg
  class="scene"
  viewBox="0 0 1440 420"
  preserveAspectRatio="none"
  aria-hidden="true"
>
  <!-- layered mountain silhouettes, same construction as GameScene -->
  <path
    class="peak peak-far"
    d="M0 384 L0 300 L120 210 L240 300 L350 232 L470 306 L590 226 L700 300 L820 228 L940 304 L1060 238 L1170 302 L1290 230 L1400 300 L1440 262 L1440 384 Z"
  />
  <path
    class="peak peak-near"
    d="M0 384 L0 344 L100 272 L210 340 L320 282 L430 342 L550 288 L670 344 L790 284 L900 342 L1020 290 L1140 344 L1260 292 L1370 340 L1440 306 L1440 384 Z"
  />

  <!-- riding surface: thick ground body + bright line -->
  <rect class="ground" x="0" y="384" width="1440" height="36" />
  <path class="ground-line" d="M0 384 L1440 384" />

  <!-- finish gate -->
  <g class="gate">
    <path class="gate-pole" d="M64 384 L64 228" />
    <rect x="56" y="228" width="16" height="12" class="gate-check-light" />
    <rect x="56" y="246" width="16" height="12" class="gate-check-dark" />
    <rect x="56" y="264" width="16" height="12" class="gate-check-light" />
    <rect x="56" y="282" width="16" height="12" class="gate-check-dark" />
    <rect x="56" y="300" width="16" height="12" class="gate-check-light" />
    <rect x="56" y="318" width="16" height="12" class="gate-check-dark" />
    <rect x="56" y="336" width="16" height="12" class="gate-check-light" />
    <rect x="56" y="354" width="16" height="12" class="gate-check-dark" />
  </g>

  <!-- rocks from the obstacle set -->
  <rect class="rock" x="560" y="366" width="58" height="18" rx="4" />
  <rect class="rock" x="922" y="370" width="44" height="14" rx="4" />
</svg>

<style lang="scss">
  .scene {
    position: absolute;
    inset: auto 0 0;
    z-index: 0;
    width: 100%;
    height: clamp(240px, 42vh, 460px);
    pointer-events: none;
    -webkit-mask-image: linear-gradient(180deg, transparent 0%, black 20%);
    mask-image: linear-gradient(180deg, transparent 0%, black 20%);
  }

  .peak-far {
    fill: var(--c-canvas-sky-bottom);
    opacity: 0.9;
  }

  .peak-near {
    fill: var(--c-canvas-sky-top);
    opacity: 0.26;
  }

  .ground {
    fill: var(--c-ground);
  }

  .ground-line {
    fill: none;
    stroke: var(--c-canvas-sky-top);
    stroke-width: 3;
    opacity: 0.5;
    vector-effect: non-scaling-stroke;
  }

  .gate {
    opacity: 0.45;
  }

  .gate-pole {
    fill: none;
    stroke: var(--c-canvas-rock);
    stroke-width: 3;
    vector-effect: non-scaling-stroke;
  }

  .gate-check-light {
    fill: var(--c-paper);
  }

  .gate-check-dark {
    fill: var(--c-canvas-rock-soft);
  }

  .rock {
    fill: var(--c-paper);
    stroke: var(--c-edge);
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }
</style>
