<script lang="ts">
  let { active = $bindable(false), onchange }: { active?: boolean; onchange?: (active: boolean) => void } = $props();
</script>

<button
  class="btn btn-secondary btn-xs bulk-edit-toggle"
  type="button"
  aria-pressed={active}
  onclick={() => { active = !active; onchange?.(active); }}
>
  {active ? 'Key-value edit' : 'Bulk edit'}
</button>
