<script lang="ts">
  /**
   * The app's ears.
   *
   * Mounted once from the root layout. It owns three jobs: waking the audio
   * graph on the first real gesture (browsers refuse to start audio any other
   * way), picking the menu or race loop from the current route, and turning the
   * snapshot stream into sound. Nothing here renders.
   */
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { countdown, finish, snapshot } from '#lib/state/game.ts';
  import { hydrateAudioSettings } from '#lib/audio/settings.ts';
  import { resumeMusic, startMusic } from '#lib/audio/music.ts';
  import { playSfx } from '#lib/audio/sfx.ts';
  import { unlock } from '#lib/audio/synth.ts';

  onMount(() => {
    hydrateAudioSettings();

    // Any of these can be the gesture that permissions the audio graph.
    const wake = () => {
      unlock();
      resumeMusic();
    };
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    window.addEventListener('touchstart', wake, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      window.removeEventListener('touchstart', wake);
    };
  });

  // Menus get the relaxed loop; a live match gets the driving one.
  $effect(() => {
    startMusic(page.url.pathname.startsWith('/game') ? 'race' : 'menu');
  });

  // What the last snapshot looked like, so changes (not states) make noise.
  let heard: {
    crash: number;
    hazards: number;
    jump: string;
    blasted: boolean;
  } | null = null;

  $effect(() => {
    const state = $snapshot;
    if (!state) {
      heard = null;
      return;
    }

    const bike = state.bike;
    const previous = heard;
    if (previous) {
      if (bike.jumpStatus === 'airborne' && previous.jump !== 'airborne') playSfx('jump');
      if (bike.jumpStatus !== 'airborne' && previous.jump === 'airborne') playSfx('land');
      if (state.crashCount > previous.crash) playSfx('crash');
      if (bike.hazardHits > previous.hazards) {
        playSfx(bike.hazardImpact === 'tide' ? 'tide' : 'thorns');
      }
      if (bike.blasted && !previous.blasted) playSfx('bomb');
    }

    heard = {
      crash: state.crashCount,
      hazards: bike.hazardHits,
      jump: bike.jumpStatus,
      blasted: bike.blasted,
    };
  });

  // Tick the last three seconds of the countdown, then the start note.
  $effect(() => {
    const current = $countdown;
    if (!current) return;

    let last = -1;
    const update = () => {
      const left = Math.max(0, Math.ceil((current.startAt - Date.now()) / 1000));
      if (left === last || left > 3) return;
      last = left;
      playSfx(left === 0 ? 'go' : 'countdown');
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  });

  $effect(() => {
    const done = $finish;
    if (!done) return;
    playSfx(done.result === 'win' ? 'win' : done.result === 'lose' ? 'lose' : 'click');
  });
</script>
