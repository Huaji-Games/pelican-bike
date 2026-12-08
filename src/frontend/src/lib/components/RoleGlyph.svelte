<script lang="ts">
  import type { Role } from '@pelicant/shared';

  let { role, color, size = 72 }: { role: Role; color: string; size?: number } = $props();
</script>

<svg
  class="glyph"
  viewBox="0 0 96 96"
  fill="none"
  aria-hidden="true"
  style:--role={color}
  style:width="{size}px"
  style:height="{size}px"
>
  <g class="ink">
    <!-- tail -->
    <path d="M20.5 47.5 L6 52 L17 58.5" class:lit={role === 'body'} />
    <!-- body -->
    <path
      d="M39 39.5 C52 39.5 62 47 62 55.5 C62 65.5 52 71.5 39 71.5 C26 71.5 16 65.5 16 55.5 C16 47 26 39.5 39 39.5 Z"
      class:lit={role === 'body'}
    />
    <!-- folded wing -->
    <path d="M27 51 C34 46 44 46 50 53" class:lit={role === 'body'} />
    <!-- neck -->
    <path d="M56 44 C55 35 59 28 65 25.5" />
    <!-- head -->
    <circle cx="69" cy="23" r="6.6" />
    <!-- beak + throat pouch -->
    <path
      d="M74 19.5 C82 20 89.5 24 93 29.5 C86.5 41 77 41.5 68 29.5"
      class:lit={role === 'beak'}
    />
    <!-- mouth line -->
    <path class="detail" class:lit={role === 'beak'} d="M74.5 23.5 C81.5 24.5 87.5 27 91 29.5" />
    <!-- eye -->
    <circle class="dot" cx="71.5" cy="21.5" r="1.4" />
    <!-- legs -->
    <path d="M35 71 L32 81" class:lit={role === 'feet'} />
    <path d="M47 71 L50 81" class:lit={role === 'feet'} />
    <!-- webbed feet -->
    <path d="M27 84.5 L32 81 L37 84.5" class:lit={role === 'feet'} />
    <path d="M45 84.5 L50 81 L55 84.5" class:lit={role === 'feet'} />
  </g>
</svg>

<style lang="scss">
  .glyph {
    display: block;
    width: 72px;
    height: 72px;
  }

  .ink {
    stroke: var(--c-glyph-ink);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .lit {
    stroke: var(--role);
    stroke-width: 3;
  }

  .detail {
    stroke-width: 1.4;
  }

  .dot {
    fill: var(--c-glyph-ink);
    stroke: none;
  }
</style>
