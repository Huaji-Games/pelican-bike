<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import SceneBackdrop from '#lib/components/SceneBackdrop.svelte';
  import InputOtp from '#lib/components/ui/InputOtp.svelte';
  import { press } from '#lib/motion/actions.ts';
  import { syncThemeColor } from '#lib/theme.ts';
  import {
    connected,
    createRoom,
    dismissError,
    error,
    joinRoom,
    leavingRoom,
    room,
  } from '#lib/state/game.ts';

  let nickname = $state('');
  let code = $state('');
  let pending = $state<'create' | 'join' | null>(null);

  const name = $derived(nickname.trim());
  const busy = $derived(pending !== null);
  const canJoin = $derived($connected && !busy && code.length === 6 && name.length > 0);

  onMount(() => {
    nickname = localStorage.getItem('pelicant.nickname') ?? '';
    const fromQuery = new URL(window.location.href).searchParams.get('room') ?? '';
    code = fromQuery.replace(/\D/g, '').slice(0, 6);

    // Keep the mobile browser chrome in sync with the light home page.
    return syncThemeColor('--c-theme-home');
  });

  $effect(() => {
    // Skip while leaving: the room is still set for a beat so the lobby's
    // wordmark can morph home, and redirecting would undo the transition.
    if ($room && !$leavingRoom) goto('/lobby');
  });

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!name) return;
    localStorage.setItem('pelicant.nickname', name);
    pending = 'create';
    await createRoom(name);
    pending = null;
  }

  async function join(): Promise<void> {
    if (!name || code.length !== 6) return;
    localStorage.setItem('pelicant.nickname', name);
    pending = 'join';
    await joinRoom(code, name);
    pending = null;
  }
</script>

<div class="home">
  <SceneBackdrop />

  <main class="shell">
    <section class="intro">
      <h1 class="title">
        <span class="title-line brand-morph">Pelican<span class="title-mark">&rsquo;</span>t</span>
        <span class="title-line title-accent ride-morph">Ride</span>
      </h1>
    </section>

    <section class="card" aria-label="进入游戏">
      <h2 class="card-title">开始骑行</h2>

      {#if $error}
        <div class="error" role="alert">
          <span>{$error}</span>
          <button type="button" onclick={dismissError} aria-label="关闭">×</button>
        </div>
      {/if}

      <form class="form" onsubmit={create}>
        <input
          id="nickname"
          class="input"
          bind:value={nickname}
          maxlength={16}
          autocomplete="nickname"
          placeholder="昵称"
          aria-label="昵称"
        />
        <button
          class="btn primary"
          type="submit"
          use:press
          disabled={!$connected || busy || !name}
        >
          {pending === 'create' ? '创建中…' : '创建房间'}
        </button>
      </form>

      <div class="divider"><span>或者加入房间</span></div>

      <form
        class="form"
        onsubmit={(event) => {
          event.preventDefault();
          void join();
        }}
      >
        <InputOtp
          bind:value={code}
          length={6}
          label="六位房间码"
          disabled={busy}
        />
        <button class="btn secondary" type="submit" use:press disabled={!canJoin}>
          {pending === 'join' ? '加入中…' : '加入房间'}
        </button>
      </form>

      <div class="divider"><span>更多</span></div>

      <div class="btn-box">
        <button class="btn secondary" type="button" use:press onclick={() => goto('/appearance')}>
          外观
        </button>
      </div>
    </section>
  </main>
</div>

<style lang="scss">
  .home {
    --ink: var(--c-ink);
    --muted: var(--c-ink-muted);
    --brand: var(--c-sky);

    position: relative;
    min-height: 100vh;
    overflow: hidden;
    color: var(--ink);
    color-scheme: light;
    background:
      radial-gradient(1100px 560px at 12% -10%, var(--c-paper-glow) 0%, transparent 60%),
      radial-gradient(900px 520px at 88% 4%, var(--c-sky-glow) 0%, transparent 62%),
      linear-gradient(180deg, var(--c-snow-deep) 0%, var(--c-snow) 55%, var(--c-snow-fade) 100%);
  }

  :global(body:has(.home)) {
    background: var(--c-snow);
  }

  .shell {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: minmax(0, 1.08fr) minmax(340px, 0.92fr);
    align-items: center;
    gap: clamp(36px, 6vw, 88px);
    width: min(1080px, calc(100% - 40px));
    min-height: 100vh;
    margin: 0 auto;
    padding: 64px 0 120px;
  }

  .intro {
    min-width: 0;
  }

  .title {
    margin: 0;
    color: var(--c-ink);
    font-family: var(--font-display);
    font-size: clamp(76px, 16vw, 168px);
    font-weight: 900;
    letter-spacing: -0.02em;
    line-height: 0.8;
    transform: rotate(-1.5deg);
    transform-origin: left center;
  }

  .title-line {
    display: block;
    width: fit-content;
    white-space: nowrap;
  }

  .title-accent {
    color: var(--brand);
  }

  .title-mark {
    color: var(--c-beak);
  }

  .card {
    padding: clamp(26px, 3vw, 38px);
    border: 1px solid var(--c-edge);
    border-radius: 14px;
    background: var(--c-paper);
    box-shadow: 6px 6px 0 var(--c-line);
    font-weight: 500;
    transform: rotate(1.2deg);
  }

  .card-title {
    margin: 0 0 20px;
    font-size: 28px;
    font-weight: 500;
    letter-spacing: -0.01em;
    text-align: center;
  }

  .form {
    display: grid;
    gap: 12px;
  }

  .input {
    width: 100%;
    padding: 12px 14px;
    border: 1px solid var(--c-edge);
    border-radius: 10px;
    background: var(--c-paper);
    color: var(--ink);
    font: inherit;
    font-weight: 500;
    outline: none;
    transition:
      border-color 0.15s ease,
      background 0.15s ease,
      box-shadow 0.15s ease;

    &:focus {
      border-color: var(--c-sky);
      background: var(--c-paper);
      box-shadow: 0 0 0 2px var(--c-sky);
    }

    &::placeholder {
      color: color-mix(in srgb, var(--c-ink-muted) 62%, transparent);
    }
  }

  .btn {
    padding: 12px 16px;
    border: 1px solid transparent;
    border-radius: 10px;
    font-weight: 500;
    cursor: pointer;
    transition:
      background 0.15s ease,
      border-color 0.15s ease,
      box-shadow 0.08s ease,
      opacity 0.15s ease;

    &:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }

    &:focus-visible {
      outline: 2px solid var(--c-focus);
      outline-offset: 2px;
    }
  }

  .btn-box {
    width: 100%;
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
  }

  .primary {
    background: var(--c-sky);
    color: var(--c-paper);
    box-shadow: 0 4px 0 var(--c-sky-deep);

    &:hover:not(:disabled) {
      background: var(--c-sky-bright);
    }

    &:active:not(:disabled) {
      box-shadow: 0 2px 0 var(--c-sky-deep);
    }
  }

  .secondary {
    border-color: var(--c-sky-edge);
    background: var(--c-sky-wash);
    color: var(--c-sky-deep);

    &:hover:not(:disabled) {
      background: var(--c-sky-wash-hover-strong);
    }
  }

  .divider {
    display: flex;
    justify-content: center;
    margin: 22px 0;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
    padding: 10px 12px;
    border: 1px solid color-mix(in srgb, var(--c-danger) 35%, transparent);
    border-radius: 12px;
    background: var(--c-danger-wash);
    color: var(--c-danger);
    font-size: 13px;

    button {
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
    }
  }

  @media (max-width: 900px) {
    .shell {
      grid-template-columns: 1fr;
      align-content: center;
      gap: 42px;
      padding: 56px 0 104px;
    }

    .title {
      font-size: clamp(72px, 21vw, 168px);
    }

    .card {
      transform: rotate(0);
    }
  }

  @media (max-width: 540px) {
    .shell {
      width: calc(100% - 32px);
      padding: 44px 0 88px;
    }

    .card {
      border-radius: 12px;
    }
  }
</style>
