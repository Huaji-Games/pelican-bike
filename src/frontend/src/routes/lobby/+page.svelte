<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import {
    MAX_PLAYERS,
    ROLE_META,
    ROLES,
    type Player,
    type Role,
  } from '@pelicant/shared';
  import {
    chooseRole,
    connected,
    dismissError,
    error,
    leaveRoom,
    me,
    room,
    sessionReady,
    setReady,
    startGame,
  } from '#lib/state/game.ts';

  let copied = $state(false);
  let origin = $state('');
  let copiedTimer: number | undefined;

  const playersByRole = $derived.by(() => {
    const map = new Map<Role, Player>();
    for (const p of $room?.players ?? []) {
      if (p.role) map.set(p.role, p);
    }
    return map;
  });

  const canStart = $derived.by(() => {
    const current = $room;
    return (
      current?.players.length === MAX_PLAYERS &&
      current.players.every((p) => p.connected && p.ready && p.role)
    );
  });
  const isHost = $derived($room?.hostId === $me?.id);
  const inviteLink = $derived.by(() => {
    const current = $room;
    return origin && current ? `${origin}/?room=${current.code}` : '';
  });

  onMount(() => {
    origin = window.location.origin;
  });

  onDestroy(() => {
    if (copiedTimer) window.clearTimeout(copiedTimer);
  });

  $effect(() => {
    if (!$sessionReady) return;
    const current = $room;
    if (!current) {
      goto('/');
      return;
    }
    if (current.phase === 'countdown' || current.phase === 'playing') {
      goto('/game');
    }
  });

  async function copyInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(inviteLink);
      copied = true;
      if (copiedTimer) window.clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => {
        copied = false;
      }, 1600);
    } catch {
      copied = false;
    }
  }

  async function leave(): Promise<void> {
    await leaveRoom();
    goto('/');
  }
</script>

{#if $room}
  {@const currentRoom = $room}
  <div class="page">
    <div class="panel">
      {#if $error}
        <div class="error-badge" style="margin-bottom: 18px">
          <span>{$error}</span>
          <button type="button" onclick={dismissError} aria-label="关闭">×</button>
        </div>
      {/if}

      <div class="lobby-head">
        <div>
          <div class="room-code-label">房间码</div>
          <div class="room-code">{currentRoom.code}</div>
          <div class="subtle">
            {currentRoom.players.length}/{MAX_PLAYERS} 名玩家 · 分享链接让朋友加入
          </div>
        </div>
        <div class="btn-row">
          <button class="btn btn-ghost" onclick={copyInvite}>
            {copied ? '已复制 ✓' : '复制邀请链接'}
          </button>
          <button class="btn btn-ghost" onclick={leave}>离开房间</button>
        </div>
      </div>

      <div class="role-grid">
        {#each ROLES as role (role)}
          {@const meta = ROLE_META[role]}
          {@const occupant = playersByRole.get(role)}
          {@const mine = occupant?.id === $me?.id}
          <div class="role-card{mine ? ' mine' : ''}{occupant && !mine ? ' taken' : ''}">
            <h3>
              <span class="role-icon" style:background={meta.color}>
                {meta.short.replace('P', '')}
              </span>
              {meta.label}
            </h3>
            <p>{meta.ability}</p>

            <div class="player-slot">
              {#if occupant}
                <span class="who">
                  {occupant.nickname}
                  {occupant.id === $me?.id ? '（你）' : ''}
                </span>
                <span style="display: flex; gap: 6px">
                  {#if occupant.host}<span class="tag host">房主</span>{/if}
                  <span class="tag{occupant.ready ? ' on' : ''}">
                    {occupant.ready ? '已准备' : '未准备'}
                  </span>
                  {#if !occupant.connected}<span class="tag off">掉线</span>{/if}
                </span>
              {:else}
                <span>等待玩家加入…</span>
              {/if}
            </div>

            <button
              class="btn{mine ? '' : ' btn-ghost'}"
              disabled={!!occupant && !mine}
              onclick={() => chooseRole(role)}
            >
              {mine ? '已选择' : occupant ? '已被选择' : '选择这个角色'}
            </button>
          </div>
        {/each}
      </div>

      <div class="lobby-actions">
        <div class="subtle">
          {$me?.role
            ? `你负责「${ROLE_META[$me.role].label}」：${ROLE_META[$me.role].ability}`
            : '先选择一个角色，然后准备。'}
        </div>
        <div class="btn-row">
          <button
            class="btn {$me?.ready ? 'btn-ghost' : 'btn-mint'}"
            disabled={!$connected || !$me?.role}
            onclick={() => setReady(!$me?.ready)}
          >
            {$me?.ready ? '取消准备' : '准备好了'}
          </button>
          {#if isHost}
            <button
              class="btn btn-primary"
              disabled={!$connected || !canStart}
              onclick={startGame}
              title={canStart ? '开始游戏' : '需要三名玩家且全部准备'}
            >
              开始游戏
            </button>
          {/if}
        </div>
      </div>

      {#if !isHost}
        <p class="subtle center" style="margin-top: 18px">等待房主开始游戏…</p>
      {/if}
    </div>
  </div>
{/if}
