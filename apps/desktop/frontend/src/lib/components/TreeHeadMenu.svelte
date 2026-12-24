<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { floatingMenu } from '../floatingMenu';
  import { handleMenuKeydown } from '../menuKeyboard';

  let { label, trigger = $bindable(), children }: {
    label: string;
    trigger?: HTMLButtonElement;
    children: Snippet<[() => void]>;
  } = $props();

  let open = $state(false);
  let root: HTMLDivElement;
  let menu = $state<HTMLDivElement>();
  let openAtPointerDown = false;

  function holds(target: EventTarget | null) {
    return target instanceof Node && (root.contains(target) || Boolean(menu?.contains(target)));
  }

  function closeOnFocusOut(event: FocusEvent) {
    if (!holds(event.relatedTarget)) open = false;
  }

  function placeOverWindow(node: HTMLElement) {
    const floating = floatingMenu(node, 'end');
    document.body.appendChild(node);
    return {
      destroy() {
        floating.destroy?.();
        node.remove();
      },
    };
  }

  async function show() {
    open = true;
    await tick();
    (menu?.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? menu?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
  }

  function close() {
    open = false;
    trigger?.focus();
  }

  function toggle() {
    const wasOpen = open || openAtPointerDown;
    openAtPointerDown = false;
    if (wasOpen) close();
    else void show();
  }
</script>

<svelte:window onpointerdown={event => { if (open && !holds(event.target)) open = false; }} />

<div bind:this={root} onfocusout={closeOnFocusOut}>
  <button class="btn btn-ghost btn-icon btn-sm" type="button" bind:this={trigger} aria-label={label} aria-haspopup="menu" aria-expanded={open}
    onpointerdown={() => (openAtPointerDown = open)} onclick={toggle} onkeydown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); void show(); } }}>
    •••
  </button>
  {#if open}
    <div class="menu request-menu" role="menu" tabindex="-1" aria-label={label} bind:this={menu} use:placeOverWindow onfocusout={closeOnFocusOut} onkeydown={event => handleMenuKeydown(event, close)}>
      {@render children(close)}
    </div>
  {/if}
</div>
