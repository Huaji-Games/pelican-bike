<script lang="ts">
  import { ROLE_META, type InputAction } from '@pelicant/shared';
  import { countdown, connected, me, room, snapshot } from '#lib/state/game.ts';
  import Controls from './Controls.svelte';

  let {
    onAction,
  }: { onAction: (action: InputAction, pressed: boolean) => void } = $props();

  let remaining = $state(0);

  const bike = $derived($snapshot?.bike);
  const chaseGap = $derived(
    $snapshot ? Math.max(0, $snapshot.bike.x - $snapshot.chaseX) : 0,
  );
  const seconds = $derived((($snapshot?.elapsedMs ?? 0) / 1000).toFixed(1));
  const progress = $derived(Math.min(100, Math.max(0, ($snapshot?.progress ?? 0) * 100)));
  const danger = $derived(chaseGap < 400);
  const role = $derived($me?.role ?? '');

  $effect(() => {
    const current = $countdown;
    if (!current) {
      remaining = 0;
      return;
    }
    const update = () => {
      remaining = Math.max(0, Math.ceil((current.startAt - Date.now()) / 1000));
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  });
</script>

{#if $room}
  {@const currentRoom = $room}
  <div class="hud">
    <div class="hud-top">
      <div class="hud-card">
        <div class="hud-stats">
          <div>
            <b>{role ? ROLE_META[role].label : '观众'}</b>
            你的角色
          </div>
          <div>
            <b>{Math.round(bike?.speed ?? 0)}</b>
            px/s
          </div>
          <div>
            <b>{seconds}s</b>
            用时
          </div>
          <div>
            <b>{$snapshot?.crashCount ?? 0}</b>
            翻车
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width: {progress}%"></div>
        </div>
        <div class="chase-meter{danger ? ' danger' : ''}">
          雪崩距离 {Math.round(chaseGap)} px {danger ? '· 快跑！' : ''}
        </div>
      </div>

      <div class="hud-card">
        <div class="hud-stats">
          <div>
            <b>{progress.toFixed(0)}%</b>
            赛道进度
          </div>
          <div>
            <b>{currentRoom.players.filter((p) => p.connected).length}/3</b>
            在线
          </div>
        </div>
        <div class="status-pill{$connected ? ' ready' : ''}" style="margin-top: 10px">
          <span class="lamp"></span>
          {$connected ? '已连接' : '重连中…'}
        </div>
      </div>
    </div>

    <div class="hud-bottom">
      <div style="display: grid; gap: 8px">
        {#if role === 'body'}
          <div class="status-pill">
            倾角
            <span
              style="width: 110px; height: 8px; border-radius: 99px; background: rgba(148,163,184,.25); position: relative; display: inline-block"
            >
              <span
                style="position: absolute; left: {50 +
                  Math.min(50, Math.max(-50, (bike?.lean ?? 0) * 50))}%; top: -3px; width: 4px; height: 14px; border-radius: 2px; background: #6ee7b7; transform: translateX(-50%)"
              ></span>
            </span>
          </div>
        {/if}
        {#if role === 'beak'}
          <div class="status-pill{bike?.canJump ? ' ready' : ''}">
            <span class="lamp"></span>
            {bike?.canJump ? '可以戳地' : '冷却 / 腾空'}
          </div>
        {/if}
        <div class="status-pill">
          队友：
          {currentRoom.players
            .map((p) => `${p.role ? ROLE_META[p.role].label : '待选'}·${p.nickname}`)
            .join('  /  ')}
        </div>
      </div>

      <Controls role={role} canJump={bike?.canJump ?? false} {onAction} />
    </div>

    {#if currentRoom.phase === 'countdown'}
      <div class="countdown-overlay">
        <div>
          <div class="num">{remaining > 0 ? remaining : 'GO'}</div>
          <div class="label">准备好，三个人一起骑</div>
        </div>
      </div>
    {/if}
  </div>
{/if}
