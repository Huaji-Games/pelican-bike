<script lang="ts">
  import { PinInput, REGEXP_ONLY_DIGITS } from 'bits-ui';

  let {
    value = $bindable(''),
    length = 6,
    label = '一次性验证码',
    disabled = false,
    oncomplete,
  }: {
    value?: string;
    length?: number;
    label?: string;
    disabled?: boolean;
    oncomplete?: (value: string) => void;
  } = $props();
</script>

<div class="input-otp" class:complete={value.length === length}>
  <PinInput.Root
    bind:value
    maxlength={length}
    pattern={REGEXP_ONLY_DIGITS}
    aria-label={label}
    {disabled}
    onComplete={(next) => oncomplete?.(next)}
  >
    {#snippet children({ cells })}
      {#each cells as cell, index (index)}
        <PinInput.Cell {cell} class={`otp-cell${cell.char ? ' filled' : ''}`}>
          {#if cell.char}
            {cell.char}
          {:else if cell.hasFakeCaret}
            <span class="otp-caret" aria-hidden="true"></span>
          {/if}
        </PinInput.Cell>
      {/each}
    {/snippet}
  </PinInput.Root>
</div>

<style lang="scss">
  .input-otp {
    --otp-radius: 10px;

    :global([data-pin-input-root]) {
      display: flex;
      gap: 8px;
      width: 100%;
    }

    :global(.otp-cell) {
      display: grid;
      place-items: center;
      flex: 1 1 0;
      height: 72px;
      border: 1px solid var(--c-edge);
      border-radius: var(--otp-radius);
      background: var(--c-paper-tint-soft);
      color: var(--c-ink);
      font-size: 32px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      transition:
        border-color 0.15s ease,
        background 0.15s ease,
        box-shadow 0.15s ease;
    }

    :global(.otp-cell.filled) {
      background: var(--c-sky-wash-soft);
    }

    :global(.otp-cell[data-active]) {
      border-color: var(--c-sky);
      box-shadow: 0 0 0 2px var(--c-sky);
    }

    &.complete :global(.otp-cell) {
      border-color: var(--c-sky);
    }

    .otp-caret {
      width: 1px;
      height: 22px;
      background: var(--c-ink);
      animation: otp-blink 1.1s steps(1) infinite;
    }
  }

  @keyframes otp-blink {
    50% {
      opacity: 0;
    }
  }
</style>
