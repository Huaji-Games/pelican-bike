<script lang="ts">
  import { dangerState } from '../game/danger';
  let {distance, active}: {distance:number;active:boolean} = $props();
  const warning = $derived(dangerState(distance, active));
</script>
{#if warning}
  <div class="danger-vignette" aria-hidden="true" style="--danger-min: {warning.min}; --danger-max: {warning.max}; --danger-period: {warning.period}s"></div>
{/if}
