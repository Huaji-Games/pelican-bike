/**
 * Reactive viewport hook. Kept in a `.svelte.ts` file because it uses runes.
 *
 * Resize and orientation changes are coalesced to one animation frame: a phone's
 * address bar collapsing fires several resize events in a row, and re-laying out
 * the game shell mid-gesture would make the controls jump under the player's
 * thumb.
 */
import { classifyViewport, type ViewportInfo } from './viewport.ts';

export function createViewport() {
  let info = $state<ViewportInfo>(
    typeof window === 'undefined'
      ? { mode: 'landscape', width: 1280, height: 720, isPhone: false, isPortrait: false }
      : classifyViewport(window.innerWidth, window.innerHeight),
  );

  let teardown: (() => void) | null = null;

  /**
   * Begin listening. Call from `onMount`; the returned function unsubscribes.
   *
   * Deliberately not an `$effect` inside a hook: the hook is constructed during
   * component setup, and an effect created here would need a component owner to
   * run at all, which makes the hook unusable outside a route component.
   */
  function start(): () => void {
    if (teardown) return teardown;

    let frame = 0;
    const measure = () => {
      frame = 0;
      info = classifyViewport(window.innerWidth, window.innerHeight);
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(measure);
    };

    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    // visualViewport catches the iOS keyboard and address-bar changes that do
    // not always produce a window resize.
    window.visualViewport?.addEventListener('resize', schedule);

    // Measure once on start: the initial value was computed during construction,
    // which may differ from the live viewport after hydration.
    measure();

    teardown = () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      teardown = null;
    };
    return teardown;
  }

  return {
    get current() {
      return info;
    },
    start,
  };
}
