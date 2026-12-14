<script lang="ts">
  let {
    value = $bindable(),
    min,
    max,
    side = 'start',
    orientation = 'vertical',
    label,
    storageKey,
    resizing = $bindable(false),
    onstart,
  }: { value: number; min: number; max: number; side?: 'start' | 'end'; orientation?: 'vertical' | 'horizontal'; label: string; storageKey?: string; resizing?: boolean; onstart?: () => void } = $props();

  let drag: { pointerId: number; at: number; value: number; rem: number } | null = null;

  function position(event: PointerEvent) {
    return orientation === 'vertical' ? event.clientX : event.clientY;
  }

  function clamp(next: number) {
    return Math.max(min, Math.min(max, next));
  }

  function save() {
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, String(value)); } catch {}
  }

  function start(event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    onstart?.();
    drag = { pointerId: event.pointerId, at: position(event), value, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) };
    resizing = true;
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const delta = (position(event) - drag.at) / drag.rem;
    value = clamp(drag.value + (side === 'start' ? delta : -delta));
  }

  function finish(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
    resizing = false;
    save();
  }

  function keydown(event: KeyboardEvent) {
    const [back, forward] = orientation === 'vertical' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    if (![back, forward, 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const grow = (event.key === forward) === (side === 'start') ? 1 : -1;
    value = event.key === 'Home' ? min : event.key === 'End' ? max : clamp(value + grow);
    save();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="pane-resizer" class:pane-resizer-horizontal={orientation === 'horizontal'} class:pane-resizer-active={resizing} role="separator" tabindex="0" aria-label={label} aria-orientation={orientation === 'vertical' ? 'vertical' : 'horizontal'} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value.toFixed(1)} rem ${orientation === 'vertical' ? 'wide' : 'high'}`} onpointerdown={start} onpointermove={move} onpointerup={finish} onpointercancel={finish} onlostpointercapture={finish} onkeydown={keydown}></div>
