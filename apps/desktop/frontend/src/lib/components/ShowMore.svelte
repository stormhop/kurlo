<script lang="ts">
  import { SHOW_ALL_LIMIT, showAllOffered, showMoreLabel } from '../showMore';

  let {
    shown,
    total,
    step,
    older = false,
    allLimit = SHOW_ALL_LIMIT,
    onmore,
    onall,
    className = '',
  }: {
    shown: number;
    total: number;
    step: number;
    older?: boolean;
    allLimit?: number;
    onmore: () => void;
    onall?: () => void;
    className?: string;
  } = $props();
</script>

{#if total > shown}
  <div class={['show-more', className]}>
    <span class="show-more-count">Showing {shown.toLocaleString('en-US')} of {total.toLocaleString('en-US')}</span>
    <button class="btn btn-ghost btn-sm" type="button" onclick={onmore}>{showMoreLabel(shown, total, step, older)}</button>
    {#if onall && showAllOffered(shown, total, step, allLimit)}
      <button class="btn btn-ghost btn-sm" type="button" onclick={onall}>Show all</button>
    {/if}
  </div>
{/if}
