<script lang="ts">
  import { ROLE_META, type InputAction, type Role } from '@pelicant/shared';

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

  function releaseAll(): void {
    for (const action of [...held]) release(action);
  }

  function down(event: PointerEvent, action: InputAction): void {
    event.preventDefault();
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
    press(action);
  }

  $effect(() => {
    const available = !disabled;
    const map: Record<string, InputAction> = {};
    // Fallback keyed by `event.key`: some layouts / IME states / browser setups
    // do not report `event.code` as KeyA/KeyD even though the key works.
    const byKey: Record<string, InputAction> = {};
    if (role === 'feet') {
      map['Space'] = 'pedal';
      byKey[' '] = 'pedal';
    }
    if (role === 'beak') {
      map['Space'] = 'jump';
      byKey[' '] = 'jump';
    }
    if (role === 'body') {
      map['KeyA'] = 'leanLeft';
      map['KeyD'] = 'leanRight';
      map['ArrowLeft'] = 'leanLeft';
      map['ArrowRight'] = 'leanRight';
      byKey['a'] = 'leanLeft';
      byKey['d'] = 'leanRight';
      byKey['arrowleft'] = 'leanLeft';
      byKey['arrowright'] = 'leanRight';
    }

    const resolve = (event: KeyboardEvent): InputAction | undefined =>
      map[event.code] ?? byKey[event.key.toLowerCase()];

    const onKeyDown = (event: KeyboardEvent) => {
      const action = resolve(event);
      if (!action) return;
      event.preventDefault();
      if (event.repeat || !available) return;
      press(action);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const action = resolve(event);
      if (!action) return;
      event.preventDefault();
      release(action);
    };

    // Capture phase: nothing else on the page can swallow the key first.
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', releaseAll);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', releaseAll);
      releaseAll();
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
      onpointerup={() => release('pedal')}
      onpointercancel={() => release('pedal')}
      onlostpointercapture={() => release('pedal')}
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
      onpointerup={() => release('leanLeft')}
      onpointercancel={() => release('leanLeft')}
      onlostpointercapture={() => release('leanLeft')}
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
      onpointerup={() => release('leanRight')}
      onpointercancel={() => release('leanRight')}
      onlostpointercapture={() => release('leanRight')}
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
      onpointerup={() => release('jump')}
      onpointercancel={() => release('jump')}
      onlostpointercapture={() => release('jump')}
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
