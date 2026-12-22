<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { floatingMenu } from '../floatingMenu';
  import { focusFirstMenuItem, handleMenuKeydown } from '../menuKeyboard';

  let {
    label,
    done = false,
    resetKey = '',
    trigger,
    children,
  }: {
    label: string;
    done?: boolean;
    resetKey?: string;
    trigger: Snippet;
    children: Snippet<[() => void]>;
  } = $props();

  let open = $state(false);
  let openAtPointerDown = false;
  let root = $state<HTMLDivElement>();
  let button = $state<HTMLButtonElement>();
  let menu = $state<HTMLDivElement>();

  $effect(() => {
    void resetKey;
    open = false;
  });

  async function show() {
    open = true;
    await tick();
    focusFirstMenuItem(menu);
  }

  function close() {
    open = false;
    button?.focus({ preventScroll: true });
  }

  function toggle() {
    const wasOpen = open || openAtPointerDown;
    openAtPointerDown = false;
    if (wasOpen) close();
    else void show();
  }

  function onTriggerKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    event.stopPropagation();
    void show();
  }
</script>

<svelte:window onpointerdown={event => { if (open && event.target instanceof Node && !root?.contains(event.target)) open = false; }} />

<div class="overflow-menu" bind:this={root} onfocusout={event => { if (event.relatedTarget instanceof Node && !root?.contains(event.relatedTarget)) open = false; }}>
  <button class="btn btn-icon" class:feedback-ok={done} type="button" bind:this={button} aria-label={label} aria-haspopup="menu" aria-expanded={open} onpointerdown={() => (openAtPointerDown = open)} onclick={toggle} onkeydown={onTriggerKeydown}>
    {@render trigger()}
  </button>
  {#if open}
    <div class="menu overflow-menu-list" role="menu" tabindex="-1" aria-label={label} bind:this={menu} use:floatingMenu={'end'} onkeydown={event => handleMenuKeydown(event, close)}>
      {@render children(close)}
    </div>
  {/if}
</div>

<style>
  .overflow-menu {
    display: flex;
    flex: 0 0 auto;
  }
  .overflow-menu-list {
    z-index: 60;
    min-width: 11rem;
  }
</style>
