<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { ROLE_META, ROLES } from '@pelicant/shared';
  import {
    connected,
    createRoom,
    dismissError,
    error,
    joinRoom,
    room,
  } from '#lib/state/game.ts';

  let nickname = $state('');
  let code = $state('');
  let busy = $state(false);

  const name = $derived(nickname.trim());
  const canJoin = $derived($connected && !busy && code.length === 6 && name.length > 0);

  onMount(() => {
    nickname = localStorage.getItem('pelicant.nickname') ?? '';
    const fromQuery = new URL(window.location.href).searchParams.get('room') ?? '';
    code = fromQuery.replace(/\D/g, '').slice(0, 6);
  });

  $effect(() => {
    if ($room) goto('/lobby');
  });

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!name) return;
    localStorage.setItem('pelicant.nickname', name);
    busy = true;
    await createRoom(name);
    busy = false;
  }

  async function join(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!name || code.length !== 6) return;
    localStorage.setItem('pelicant.nickname', name);
    busy = true;
    await joinRoom(code, name);
    busy = false;
  }

  function onCodeInput(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    code = input.value.replace(/\D/g, '').slice(0, 6);
  }
</script>

<div class="page">
  <div class="panel">
    <div class="home-grid">
      <section>
        <h1 class="logo">Pelican&rsquo;t Ride</h1>
        <p class="tagline">不会骑车的鹈鹕，和三个自以为会骑车的人类。</p>
        <p class="subtle">
          三人实时联机合作物理游戏。一个人踩踏板，一个人控制重心，一个人负责用嘴戳地。
          没有脚，车走不了；没有身体，车骑不稳；没有嘴，车过不去。
        </p>

        <div class="roles-preview">
          {#each ROLES as role (role)}
            <div class="role-chip">
              <span class="dot" style:background={ROLE_META[role].color}></span>
              <div>
                <strong>{ROLE_META[role].short} · {ROLE_META[role].label}</strong>
                <br />
                <span>{ROLE_META[role].ability}</span>
              </div>
            </div>
          {/each}
        </div>

        <p class="subtle" style="margin-top: 22px">
          平台：桌面 / 手机浏览器 · 固定三人 · 一局约 2–4 分钟
        </p>
      </section>

      <section class="form">
        {#if $error}
          <div class="error-badge">
            <span>{$error}</span>
            <button type="button" onclick={dismissError} aria-label="关闭">×</button>
          </div>
        {/if}

        <div class="field">
          <label for="nickname">你的昵称</label>
          <input
            id="nickname"
            class="input"
            bind:value={nickname}
            maxlength={16}
            placeholder="例如：鹈鹕饲养员"
          />
        </div>

        <form onsubmit={create}>
          <button
            class="btn btn-primary"
            style="width: 100%"
            disabled={!$connected || busy || !name}
          >
            创建房间
          </button>
        </form>

        <div class="divider">或者加入朋友的房间</div>

        <form onsubmit={join} class="form">
          <div class="field">
            <label for="room-code">六位房间码</label>
            <input
              id="room-code"
              class="input code-input"
              value={code}
              oninput={onCodeInput}
              inputmode="numeric"
              maxlength={6}
              placeholder="000000"
            />
          </div>
          <button class="btn btn-ghost" disabled={!canJoin}>加入房间</button>
        </form>

        <div class="footer-note">
          <span>
            <span
              class="lamp"
              style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px"
              style:background={$connected ? '#6ee7b7' : '#fb7185'}
            ></span>
            {$connected ? '已连接服务器' : '正在连接服务器…'}
          </span>
          <span>v0.1 greybox</span>
        </div>
      </section>
    </div>
  </div>
</div>
