<script lang="ts">
/**
 * Rider controls.
 *
 * Two input models share one component:
 *  - Desktop: small buttons plus the keyboard, exactly as before.
 *  - Touch: the whole screen becomes the controller. A phone has no keyboard and
 *    no room for small tap targets, so each role maps to a gesture instead:
 *      feet  - hold anywhere          -> pedal
 *      body  - hold the left half     -> lean back
 *              hold the right half    -> lean forward
 *      beak  - tap anywhere           -> jump
 *    The gesture surface also stays live while the match is paused so a press
 *    made during the countdown is remembered, mirroring the keyboard path.
 */
import { ROLE_META, type InputAction, type Role } from '@pelicant/shared';
import { resolveRoleKey } from '../input/keyboard';
import { classifyViewport, inExitCorner } from '../ui/viewport';

let {
  role,
  canJump,
  disabled = false,
  jumpLabel = '等待接地',
  touch = false,
  rotated = false,
  onAction,
}: {
  role: Role | '';
  canJump: boolean;
  disabled?: boolean;
  jumpLabel?: string;
  /** Render the full-screen gesture surface instead of keycap buttons. */
  touch?: boolean;
  /** True when the shell is rotated 90 degrees (phone held upright). */
  rotated?: boolean;
  onAction: (action: InputAction, pressed: boolean) => void;
} = $props();

const accent = $derived(role ? ROLE_META[role].color : 'var(--c-sky)');

const held = new Set<InputAction>();
let heldView = $state<InputAction[]>([]);

/**
 * Keys/pointers the player is physically holding, tracked separately from
 * `held`.
 *
 * The input effect is rebuilt whenever `disabled` flips - which happens every
 * time a race ends and again when the next one starts. A rebuild must not be
 * treated as the player letting go: the browser fires keydown once per press,
 * so clearing `held` on rebuild left the next race with a key that was
 * physically down but invisible to the game, and the bike ignored input until
 * the player released and pressed again.
 */
const physicallyDown = new Set<InputAction>();

function sync(): void {
  heldView = [...held];
}

function press(action: InputAction): void {
  if (disabled || held.has(action)) return;
  held.add(action);
  onAction(action, true);
  sync();
}

function release(action: InputAction): void {
  if (!held.delete(action)) return;
  onAction(action, false);
  sync();
}

/** A genuine release: blur or pointer loss. Never used for effect cleanup. */
function releaseAll(): void {
  physicallyDown.clear();
  for (const action of [...held]) release(action);
}

/* ---------------- touch gesture surface ---------------- */

/**
 * Pointer id -> the action that pointer is currently driving. Multi-touch is
 * real: the body player can hold one side, lift it and hold the other, and the
 * server resolves both-held as neutral.
 */
const touchPointers = new Map<number, InputAction>();

/**
 * Which action a touch at CSS (x, y) should drive.
 *
 * The gesture area covers the rotated shell, whose logical width is the device's
 * long edge. `clientX/clientY` are reported in the *device* frame, so the
 * left/right split has to map back through the rotation before it means
 * anything: when rotated, the logical left-to-right axis is the device's Y axis.
 */
function actionAt(clientX: number, clientY: number): InputAction | null {
  if (!role) return null;
  if (role === 'feet') return 'pedal';
  if (role === 'beak') return 'jump';
  const middle = rotated ? window.innerHeight / 2 : window.innerWidth / 2;
  const along = rotated ? clientY : clientX;
  return along < middle ? 'leanLeft' : 'leanRight';
}

/**
 * Is this touch landing on the HUD's exit button?
 *
 * The gesture surface is full-bleed, so without this the exit button would be
 * unreachable on a phone: the rider could not leave a match at all. The corner
 * has to be located in the *logical* frame, because that is where the HUD lays
 * the button out; when the shell is rotated the logical frame is turned 90
 * degrees relative to the touch coordinates.
 */
function inExitZone(event: PointerEvent): boolean {
  const info = classifyViewport(window.innerWidth, window.innerHeight);
  if (!inExitCorner(event.clientX, event.clientY, info)) return false;
  // The corner belongs to the exit button. Whether this tap was aimed at the
  // button itself or a few pixels away from it, the button is the only thing
  // there, so press it for real instead of swallowing the touch: a rider who
  // aims at the corner expects to leave the match.
  document.getElementById('hud-exit')?.click();
  return true;
}

function gestureDown(event: PointerEvent): void {
  // Leave the HUD chrome alone: see inExitZone.
  if (inExitZone(event)) return;
  event.preventDefault();
  const action = actionAt(event.clientX, event.clientY);
  if (!action) return;
  // Capture the pointer. Without this, sliding a thumb off the gesture surface
  // (or onto the HUD) made the browser deliver pointerup to whatever element was
  // under the finger instead of us, so `release` never ran and the half-screen
  // tint - and the input itself - stayed stuck on forever.
  try {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  } catch {
    // Some browsers reject capture on a pointer they no longer consider active;
    // the lostpointercapture handler covers that case.
  }
  touchPointers.set(event.pointerId, action);
  physicallyDown.add(action);
  flash();
  if (!disabled) press(action);
}

function gestureUp(event: PointerEvent): void {
  const action = touchPointers.get(event.pointerId);
  if (!action) return;
  touchPointers.delete(event.pointerId);
  release(action);
}

/**
 * Release everything the gesture surface is holding.
 *
 * Browsers can drop a pointerup entirely (a notification pulling focus, the
 * system gesture bar swallowing the touch). Any input stuck in `held` would keep
 * the rider pedalling and keep the half-screen tint lit, so belt-and-braces:
 * the surface also releases on blur and on visibility loss.
 */
function gestureReleaseAll(): void {
  if (touchPointers.size === 0) return;
  for (const action of touchPointers.values()) {
    physicallyDown.delete(action);
    release(action);
  }
  touchPointers.clear();
}

/* ---------------- keyboard ---------------- */

$effect(() => {
  const available = !disabled;
  const activeRole = role;

  const onKeyDown = (event: KeyboardEvent) => {
    const action = resolveRoleKey(activeRole, event.code, event.key);
    if (!action) return;
    // Record the physical key before the availability check: a press that
    // lands while the race is paused still needs to be remembered, so it can
    // be reported once the match goes live again.
    if (!event.repeat) physicallyDown.add(action);
    if (!available) return;
    event.preventDefault();
    if (event.repeat) return;
    press(action);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    const action = resolveRoleKey(activeRole, event.code, event.key);
    if (!action) return;
    // Always forget the physical key, even while disabled: the player really
    // did let go, and remembering it would start the next race phantom-held.
    physicallyDown.delete(action);
    if (!available) return;
    event.preventDefault();
    release(action);
  };

  // Capture phase: nothing else on the page can swallow the key first.
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', releaseAll);

  // The effect just (re)started. Re-report anything still physically held so
  // a rebuild does not strand the player with keys the game cannot see.
  if (available) {
    for (const action of physicallyDown) {
      if (held.has(action)) continue;
      held.add(action);
      onAction(action, true);
    }
    sync();
  }

  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', releaseAll);
    document.removeEventListener('visibilitychange', releaseAll);
    // No releaseAll() here on purpose: a rebuild is not a release.
  };
});

// Re-send held state so the server's stale-input timeout never fires while a
// key is genuinely held down.
$effect(() => {
  const send = onAction;
  const id = window.setInterval(() => {
    for (const action of held) {
      if (action !== 'jump') send(action, true);
    }
  }, 100);
  return () => window.clearInterval(id);
});

/* ---------------- rendering ---------------- */

/**
 * One short line telling the player what their gesture does. Deliberately terse:
 * on a phone the text has to be readable at a glance while the course is moving,
 * so it is a single sentence, not a card.
 */
const tutorialLine = $derived.by(() => {
  if (!role) return '';
  if (touch) {
    if (role === 'feet') return '按住屏幕任意位置加速！';
    if (role === 'body') return '按屏幕左侧后仰，按屏幕右侧前倾！';
    return '点击屏幕跳跃！';
  }
  if (role === 'feet') return '按住 Space 加速！';
  if (role === 'body') return '按 A 后仰，按 D 前倾！';
  return '按 Space 跳跃！';
});

/**
 * The hint shows until the player actually uses their controls, then stays away
 * for the rest of the match. `disabled` flipping to false is the moment a rider
 * needs it, so that transition re-arms the reminder for a fresh match.
 */
let hintDismissed = $state(false);
let seenMatchKey = $state('');
/** True for a brief moment after every tap, driving the translucent wash. */
let flashOn = $state(false);
let flashTimer = 0;

/** Light the tap flash and restart its timer. */
function flash(): void {
  flashOn = true;
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => {
    flashOn = false;
  }, 140);
}

$effect(() => {
  const key = `${role}|${disabled}`;
  if (key !== seenMatchKey) {
    seenMatchKey = key;
    if (!disabled) hintDismissed = false;
  }
});

$effect(() => {
  if (heldView.length > 0 && !hintDismissed) hintDismissed = true;
});

$effect(() => () => window.clearTimeout(flashTimer));

// A dropped pointerup (focus loss, the system gesture bar) would leave the
// gesture surface holding an input forever. Window-level safety net.
$effect(() => {
  const drop = () => gestureReleaseAll();
  window.addEventListener('blur', drop);
  document.addEventListener('visibilitychange', drop);
  return () => {
    window.removeEventListener('blur', drop);
    document.removeEventListener('visibilitychange', drop);
  };
});

const showHint = $derived(!!tutorialLine && !hintDismissed && !disabled);
</script>

{#if showHint}
  <!-- First-run hint: the black scrim dims the course so the instruction is the
       only thing to read, and the text sits dead centre in plain white. Nothing
       else is drawn: no card, no role badge, no sub-lines. -->
  <div class="hint-scrim" role="presentation" aria-live="polite">
    <p class="hint-line">{tutorialLine}</p>
  </div>
{/if}

{#if touch}
  <!-- Full-screen gesture surface. Two things are deliberately reserved for the
       chrome above it: the exit button in the top-right corner (or the whole top
       strip when rotated), so a rider cannot get trapped in a match. -->
  <div
    class="gesture"
    class:flash={flashOn}
    style:--role={accent}
    role="presentation"
    onpointerdown={gestureDown}
    onpointerup={gestureUp}
    onpointercancel={gestureUp}
    onlostpointercapture={gestureUp}
    oncontextmenu={(event) => event.preventDefault()}
  >    {#if role === 'body'}
      <span class="gesture-half gesture-half--left" class:held={heldView.includes('leanLeft')}>
        <span class="gesture-arrow">←</span>
      </span>
      <span class="gesture-half gesture-half--right" class:held={heldView.includes('leanRight')}>
        <span class="gesture-arrow">→</span>
      </span>
    {/if}
  </div>
{:else}
  <div class="controls" style:--role={accent}>
    {#if role === 'feet'}
      <button
        disabled={disabled}
        class="control-btn{heldView.includes('pedal') ? ' held' : ''}"
        onpointerdown={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); physicallyDown.add('pedal'); press('pedal'); }}
        onpointerup={() => { physicallyDown.delete('pedal'); release('pedal'); }}
        onpointercancel={() => { physicallyDown.delete('pedal'); release('pedal'); }}
        onlostpointercapture={() => { physicallyDown.delete('pedal'); release('pedal'); }}
        oncontextmenu={(event) => event.preventDefault()}
      >
        踩踏
        <span class="control-sub">
          按住加速
          <kbd class="keycap">Space</kbd>
        </span>
      </button>
    {/if}

    {#if role === 'body'}
      <button
        class="control-btn{heldView.includes('leanLeft') ? ' held' : ''}"
        onpointerdown={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); physicallyDown.add('leanLeft'); press('leanLeft'); }}
        onpointerup={() => { physicallyDown.delete('leanLeft'); release('leanLeft'); }}
        onpointercancel={() => { physicallyDown.delete('leanLeft'); release('leanLeft'); }}
        onlostpointercapture={() => { physicallyDown.delete('leanLeft'); release('leanLeft'); }}
        oncontextmenu={(event) => event.preventDefault()}
      >
        后仰
        <span class="control-sub">
          <kbd class="keycap">A</kbd>
          <kbd class="keycap">←</kbd>
        </span>
      </button>
      <button
        class="control-btn{heldView.includes('leanRight') ? ' held' : ''}"
        onpointerdown={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); physicallyDown.add('leanRight'); press('leanRight'); }}
        onpointerup={() => { physicallyDown.delete('leanRight'); release('leanRight'); }}
        onpointercancel={() => { physicallyDown.delete('leanRight'); release('leanRight'); }}
        onlostpointercapture={() => { physicallyDown.delete('leanRight'); release('leanRight'); }}
        oncontextmenu={(event) => event.preventDefault()}
      >
        前倾
        <span class="control-sub">
          <kbd class="keycap">D</kbd>
          <kbd class="keycap">→</kbd>
        </span>
      </button>
    {/if}

    {#if role === 'beak'}
      <button
        class="control-btn{heldView.includes('jump') ? ' held' : ''}"
        onpointerdown={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); physicallyDown.add('jump'); press('jump'); }}
        onpointerup={() => { physicallyDown.delete('jump'); release('jump'); }}
        onpointercancel={() => { physicallyDown.delete('jump'); release('jump'); }}
        onlostpointercapture={() => { physicallyDown.delete('jump'); release('jump'); }}
        oncontextmenu={(event) => event.preventDefault()}
      >
        戳地跳
        <span class="control-sub">
          {#if canJump}
            <kbd class="keycap">Space</kbd>
          {:else}
            {jumpLabel}
          {/if}
        </span>
      </button>
    {/if}

    {#if !role}
      <span class="subtle">未分配角色</span>
    {/if}
  </div>
{/if}

<style lang="scss">
  .gesture {
    pointer-events: auto;
    /* Absolute so it fills the rotated shell's logical box. Fixed would ignore
       the shell and cover the device viewport instead, which on a phone is the
       wrong shape and lands the gesture halves either side of the real screen. */
    position: absolute;
    inset: 0;
    /* Below the HUD. The HUD sits at z-index 1 and its buttons must stay on top
       of this full-bleed surface, otherwise the exit button is covered and can
       never be tapped. Zero keeps the surface above the canvas and the danger
       vignette, both of which are at or below that level. */
    z-index: 0;
    display: grid;
    place-items: center;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  /* Body role: two halves, each a large target. The halves carry only a faded
     arrow; the tint appears on press and nothing else is ever drawn, so the
     course is never covered by a permanent wash. */
  .gesture-half {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: color-mix(in srgb, var(--c-ink) 62%, transparent);
    font-weight: 800;
    transition: background 0.1s ease, color 0.1s ease;

    &.held {
      background: color-mix(in srgb, var(--role) 22%, transparent);
    }
  }

  .gesture-half--left {
    left: 0;
    border-right: 1px dashed color-mix(in srgb, var(--c-edge) 60%, transparent);
  }

  .gesture-half--right {
    right: 0;
  }

  .gesture-arrow {
    font-size: clamp(28px, 6vmin, 46px);
    line-height: 1;
    opacity: 0.5;
  }

  /* Tap feedback: a single translucent wash over the whole screen, no text.
     The animation ends at opacity 0 and `forwards` holds it there, so the wash
     is invisible when idle and only shows while the element has `.flash`. */
  .gesture.flash::after {
    content: '';
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--role) 18%, transparent);
    pointer-events: none;
    animation: tap-flash 0.14s ease-out both;
  }

  @keyframes tap-flash {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }

  /* ---------- first-run hint ---------- */
  .hint-scrim {
    pointer-events: none;
    position: absolute;
    inset: 0;
    z-index: 6;
    display: grid;
    place-items: center;
    padding: 24px;
    /* Deliberately flat: a dim wash plus one centred line of white text. No
       card, no border, no role badge - the instruction is meant to be read once
       and the course stays visible behind it. */
    background: rgba(0, 0, 0, 0.3);
    animation: hint-in 0.18s ease-out both;
  }

  .hint-line {
    margin: 0;
    max-width: 22ch;
    color: #fff;
    font-size: clamp(24px, 5vmin, 42px);
    font-weight: 800;
    letter-spacing: 0.01em;
    line-height: 1.3;
    text-align: center;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.55);
  }

  @keyframes hint-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hint-scrim {
      animation: none;
    }

    /* Without the animation the pseudo-element would be painted at its natural
       opacity and stay there for as long as `.flash` is set - a solid wash over
       the course. Keep a soft flash but drive it from opacity instead. */
    .gesture.flash::after {
      animation: none;
      opacity: 0.35;
    }
  }
</style>
