/**
 * Thin Svelte actions over Motion (https://motion.dev).
 *
 * Usage:
 *   <script lang="ts">
 *     import { reveal, press } from '#lib/motion/actions.ts';
 *   </script>
 *
 *   <section use:reveal={{ children: '.card', stagger: 0.06 }}>
 *     <article class="card">…</article>
 *   </section>
 *
 *   <button use:press>…</button>
 *
 * These use `motion/mini` (the small hardware-accelerated build) so the main
 * bundle stays light, and everything makes way for
 * `prefers-reduced-motion: reduce`.
 */
import { animate } from 'motion/mini';

const reducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Run `play` once the element enters the viewport. */
function whenInView(
  node: Element,
  play: () => void,
  amount: number | 'some' | 'all',
): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    play();
    return () => {};
  }

  const threshold = amount === 'all' ? 1 : amount === 'some' ? 0 : amount;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      play();
    },
    { threshold },
  );

  observer.observe(node);
  return () => observer.disconnect();
}

export type RevealOptions = {
  /** Seconds to wait before animating. */
  delay?: number;
  /** Seconds between each child when `children` is set. */
  stagger?: number;
  /** Starting vertical offset in pixels. */
  distance?: number;
  /** Duration in seconds. */
  duration?: number;
  /** Child selector. When set, children animate in sequence instead of the node. */
  children?: string;
  /** How much of the element must be visible before it starts. */
  amount?: number | 'some' | 'all';
};

/** Fade + slide in when the element scrolls into view. */
export function reveal(node: HTMLElement, options: RevealOptions = {}) {
  const {
    delay = 0,
    stagger = 0,
    distance = 14,
    duration = 0.45,
    children,
    amount = 0.25,
  } = options;

  if (reducedMotion()) return {};

  const targets = (
    children ? Array.from(node.querySelectorAll<HTMLElement>(children)) : [node]
  ).filter(Boolean);

  if (targets.length === 0) return {};

  // Hide before the observer fires so nothing flashes in at full opacity.
  for (const target of targets) {
    target.style.opacity = '0';
    target.style.transform = `translateY(${distance}px)`;
  }

  const controls: Array<{ stop: () => void }> = [];

  const stopObserving = whenInView(
    node,
    () => {
      targets.forEach((target, index) => {
        controls.push(
          animate(
            target,
            {
              opacity: [0, 1],
              transform: [`translateY(${distance}px)`, 'translateY(0px)'],
            },
            {
              duration,
              delay: delay + index * stagger,
              ease: [0.22, 1, 0.36, 1],
              // Drop the inline start styles once the final keyframe is applied,
              // so revealed elements don't keep an identity transform around.
              onComplete: () => {
                target.style.opacity = '';
                target.style.transform = '';
              },
            },
          ),
        );
      });
    },
    amount,
  );

  return {
    destroy() {
      stopObserving();
      for (const animation of controls) animation.stop();
    },
  };
}

export type PressOptions = {
  /** How much the button squashes vertically on press: scaleY = 1 - squash. */
  squash?: number;
  /** How much it stretches horizontally on press: scaleX = 1 + stretch. */
  stretch?: number;
  /** Pixels the button sinks while pressed. */
  sink?: number;
};

const REST = 'translateY(0px) scaleX(1) scaleY(1)';

/**
 * Tactile game-button feedback: a quick squash into the page, then a springy
 * release (overshooting bezier) so the button pops back past its resting size.
 */
export function press(node: HTMLElement, options: PressOptions = {}) {
  if (reducedMotion()) return {};

  const { squash = 0.055, stretch = 0.028, sink = 1 } = options;
  const pressed = `translateY(${sink}px) scaleX(${1 + stretch}) scaleY(${1 - squash})`;

  let current: ReturnType<typeof animate> | null = null;
  let isDown = false;

  const play = (
    transform: string,
    duration: number,
    ease: [number, number, number, number],
    onComplete?: () => void,
  ): void => {
    // Mini stops and commits any running animation for `transform` first, so
    // a single-keyframe tween continues from wherever the button currently is.
    current = animate(node, { transform }, { duration, ease, onComplete });
  };

  const down = (event?: PointerEvent): void => {
    if (event && event.button !== 0) return;
    isDown = true;
    play(pressed, 0.09, [0.3, 0.7, 0.4, 1]);
  };

  const up = (): void => {
    if (!isDown) return;
    isDown = false;
    play(REST, 0.36, [0.34, 1.56, 0.64, 1], () => {
      if (!isDown) node.style.transform = '';
    });
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    down();
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    up();
  };

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointerleave', up);
  node.addEventListener('pointercancel', up);
  node.addEventListener('keydown', onKeyDown);
  node.addEventListener('keyup', onKeyUp);
  node.addEventListener('blur', up);

  return {
    destroy() {
      current?.stop();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointerleave', up);
      node.removeEventListener('pointercancel', up);
      node.removeEventListener('keydown', onKeyDown);
      node.removeEventListener('keyup', onKeyUp);
      node.removeEventListener('blur', up);
    },
  };
}
