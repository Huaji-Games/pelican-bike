<script lang="ts">
  import { ROLE_META, type InputAction, type Role } from '@pelicant/shared';
  import { resolveRoleKey } from '../input/keyboard';

  let {
    role,
    canJump,
    disabled = false,
    jumpLabel = '等待接地',
    onAction,
  }: {
    role: Role | '';
    canJump: boolean;
    disabled?: boolean;
    jumpLabel?: string;
    onAction: (action: InputAction, pressed: boolean) => void;
  } = $props();

  const accent = $derived(role ? ROLE_META[role].color : 'var(--c-sky)');

  const held = new Set<InputAction>();
  let heldView = $state<InputAction[]>([]);

  /**
   * Keys the player is physically holding, tracked separately from `held`.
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

  function down(event: PointerEvent, action: InputAction): void {
    event.preventDefault();
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
    physicallyDown.add(action);
    press(action);
  }

  function up(action: InputAction): void {
    physicallyDown.delete(action);
    release(action);
  }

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
</script>

<div class="controls" style:--role={accent}>
  {#if role === 'feet'}
    <button
      disabled={disabled}
      class="control-btn{heldView.includes('pedal') ? ' held' : ''}"
      onpointerdown={(event) => down(event, 'pedal')}
      onpointerup={() => up('pedal')}
      onpointercancel={() => up('pedal')}
      onlostpointercapture={() => up('pedal')}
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
      onpointerdown={(event) => down(event, 'leanLeft')}
      onpointerup={() => up('leanLeft')}
      onpointercancel={() => up('leanLeft')}
      onlostpointercapture={() => up('leanLeft')}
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
      onpointerdown={(event) => down(event, 'leanRight')}
      onpointerup={() => up('leanRight')}
      onpointercancel={() => up('leanRight')}
      onlostpointercapture={() => up('leanRight')}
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
      onpointerdown={(event) => down(event, 'jump')}
      onpointerup={() => up('jump')}
      onpointercancel={() => up('jump')}
      onlostpointercapture={() => up('jump')}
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
