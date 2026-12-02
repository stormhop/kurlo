<script lang="ts">
  import { untrack } from 'svelte';
  import { createSideEditor } from '../stores/sideEditor.svelte';
  import { provideEditorVm } from '../stores/editorVm';
  import { vm } from '../stores/app.svelte';
  import type { SavedRequest } from '../types/models';
  import { requestTabLabel } from '../utils';
  import RequestPane from './RequestPane.svelte';

  let { request, requestTabNumbers, onLeft }: {
    request: SavedRequest;
    requestTabNumbers: Map<string, number>;
    onLeft: boolean;
  } = $props();

  let content: HTMLDivElement | undefined;

  provideEditorVm(untrack(() => createSideEditor(vm, () => request)));

  $effect(() => {
    void vm.ensureRequestExamples([request.id]);
  });

  function scrollContent(event: WheelEvent) {
    const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 20 : 1;
    const left = event.deltaX * scale;
    const top = event.deltaY * scale;
    const under = [...content?.querySelectorAll<HTMLElement>('*') ?? []].reverse();
    for (const element of under) {
      if (element.scrollHeight <= element.clientHeight && element.scrollWidth <= element.clientWidth) continue;
      const box = element.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) continue;
      const before = [element.scrollLeft, element.scrollTop];
      element.scrollBy({ left, top, behavior: 'instant' });
      if (element.scrollLeft !== before[0] || element.scrollTop !== before[1]) return;
    }
  }
</script>

<section class="side-request-pane" class:on-left={onLeft} aria-label="Side request">
  <div class="side-request-content" bind:this={content} inert>
    <RequestPane {requestTabNumbers} />
  </div>
  <button class="side-request-open" type="button" aria-label={`Edit ${requestTabLabel(request)}`} onclick={() => vm.switchRequest(request.id)} onwheel={scrollContent}></button>
  <button class="btn btn-ghost btn-icon btn-sm side-request-close" type="button" aria-label="Close split view" onclick={vm.closeSideRequest}>
    <svg width="0.625rem" height="0.625rem" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
  </button>
</section>

<style>
  .side-request-pane {
    position: relative;
    display: flex;
    flex: var(--side-share, 1) 1 0;
    min-width: 0;
    min-height: 0;
    background: var(--bg);
  }

  .side-request-pane.on-left {
    order: -2;
  }

  .side-request-content {
    display: flex;
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    opacity: 0.5;
    transition: opacity var(--dur-fast);
  }

  .side-request-pane:hover .side-request-content {
    opacity: 0.7;
  }

  .side-request-content :global(.request-pane) {
    min-width: 24rem;
  }

  .side-request-content :global(.request-meta) {
    padding-right: var(--space-8);
  }

  .side-request-open {
    position: absolute;
    inset: 0;
    z-index: 50;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }

  .side-request-open:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .side-request-close {
    position: absolute;
    top: var(--space-2-5);
    right: var(--space-4);
    z-index: 51;
  }
</style>
