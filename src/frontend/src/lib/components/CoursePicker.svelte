<script lang="ts">
  import type { RoomView } from '@pelicant/shared';
  /**
   * Course ladder for the lobby.
   *
   * The six courses live here because choosing what to ride belongs to setting up
   * a run, not to looking at the result of the last one. Everything is selectable
   * while the ladder is being tested; the only rule is that the host drives it and
   * nobody can change course mid-run.
   */
  import { press } from '#lib/motion/actions.ts';

  let {
    room,
    isHost,
    onPick,
  }: {
    room: RoomView | null;
    isHost: boolean;
    onPick: (courseId: string) => void | Promise<void>;
  } = $props();

  const courses = $derived(room?.courses ?? []);
  const selected = $derived(room?.courseId ?? '');

  /** `coast-01` reads as "海岸 1" in the chip. */
  function label(id: string): string {
    const [theme, index] = id.split('-');
    const name = theme === 'beach' || theme === 'coast' ? '海岸' : theme === 'forest' || theme === 'woods' ? '森林' : theme;
    return `${name} ${index ?? ''}`.trim();
  }

  function themeOf(id: string): 'beach' | 'forest' {
    return id.startsWith('coast') || id.startsWith('beach') ? 'beach' : 'forest';
  }
</script>

<section class="courses">
  <div class="head">
    <h2>选择赛道</h2>
    <span class="progress">
      {Math.min(room?.cleared ?? 0, courses.length)} / {courses.length} 已通关
    </span>
  </div>

  <div class="grid">
    {#each courses as id, i (id)}
      <button
        class="course{id === selected ? ' active' : ''} {themeOf(id)}"
        use:press
        type="button"
        disabled={!isHost}
        onclick={() => onPick(id)}
        title={isHost ? `选择 ${label(id)}` : '只有房主可以选择赛道'}
      >
        <span class="index">{i + 1}</span>
        <span class="name">{label(id)}</span>
        {#if i < (room?.cleared ?? 0)}<span class="done">✓</span>{/if}
      </button>
    {/each}
  </div>

  {#if !isHost}
    <p class="note">等待房主选择赛道。</p>
  {/if}
</section>

<style lang="scss">
  .courses {
    display: grid;
    gap: 12px;
    padding: 18px 20px;
    border: 1px solid var(--c-edge);
    border-radius: 16px;
    background: var(--c-paper);
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;

    h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: .02em;
    }
  }

  .progress {
    font-size: 12px;
    color: var(--c-ink-muted);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;

    @media (max-width: 520px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .course {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--c-line);
    border-radius: 10px;
    background: var(--c-paper);
    font-size: 13px;
    font-weight: 600;
    color: var(--c-ink-soft);
    cursor: pointer;
    transition: border-color 120ms ease, background 120ms ease, color 120ms ease;

    &:hover:not(:disabled) {
      border-color: var(--c-role-body);
      color: var(--c-ink);
    }

    &:disabled {
      cursor: default;
      opacity: .7;
    }

    &.active {
      border-color: var(--c-ink-soft);
      background: var(--c-track-soft);
      color: var(--c-ink);
      box-shadow: inset 0 0 0 1px var(--c-ink-soft);
    }

    /* A theme stripe so beach and forest courses are told apart at a glance. */
    &::before {
      content: '';
      width: 4px;
      align-self: stretch;
      border-radius: 2px;
      background: var(--c-role-body);
    }

    &.forest::before {
      background: #2f7a4f;
    }

    &.beach::before {
      background: #d9a94a;
    }
  }

  .index {
    font-variant-numeric: tabular-nums;
    color: var(--c-ink-muted);
    font-weight: 700;
  }

  .name {
    flex: 1;
    text-align: left;
  }

  .done {
    color: var(--c-ok);
    font-weight: 800;
  }

  .note {
    margin: 0;
    font-size: 12px;
    color: var(--c-ink-muted);
  }
</style>