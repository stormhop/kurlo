<script lang="ts">
  import { resizeEnvironmentColumns } from '../environmentColumnWidths';
  import { toLogicalPx } from '../uiScale';

  let { onResize }: { onResize: (widths: number[] | null, save: boolean) => void } = $props();

  const columns = ['Variable', 'Type', 'Value', 'Description'];
  let header: HTMLDivElement;
  let drag: { id: number; x: number; widths: number[]; changed: boolean } | undefined;

  function measure() {
    return columns.map((_, i) => toLogicalPx(header.children[i + 1].getBoundingClientRect().width));
  }

  function start(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, widths: measure(), changed: false };
  }

  function move(event: PointerEvent, boundary: number, save: boolean) {
    if (drag?.id !== event.pointerId) return;
    const delta = toLogicalPx(event.clientX - drag.x);
    drag.changed ||= delta !== 0;
    if (drag.changed) onResize(resizeEnvironmentColumns(drag.widths, boundary, delta), save);
    if (save) drag = undefined;
  }

  function finish() {
    if (drag?.changed) onResize(measure(), true);
    drag = undefined;
  }

  function keydown(event: KeyboardEvent, boundary: number) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 32 : 8;
    const delta = event.key === 'Home' ? -Infinity : event.key === 'End' ? Infinity : event.key === 'ArrowLeft' ? -step : step;
    onResize(resizeEnvironmentColumns(measure(), boundary, delta), true);
  }
</script>

<span hidden id="env-column-help">Drag or use the arrow keys to resize. Double-click or press Enter to reset all columns.</span>
<div class="kv-head env-kv-head" bind:this={header}>
  <span></span>
  {#each columns as column (column)}
    <span class="env-column">{column}</span>
  {/each}
  <span></span>
</div>
<div class="env-column-resizers">
  {#each columns.slice(0, -1) as column, index (column)}
    <button
      type="button"
      class="kv-col-resizer"
      style:grid-column={index + 3}
      aria-label={`Resize ${column} column`}
      aria-describedby="env-column-help"
      onpointerdown={start}
      onpointermove={event => move(event, index, false)}
      onpointerup={event => move(event, index, true)}
      onlostpointercapture={finish}
      onkeydown={event => keydown(event, index)}
      onclick={event => { if (event.detail === 0 || event.detail === 2) onResize(null, true); }}
    ></button>
  {/each}
</div>
