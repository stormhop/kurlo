<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { ASSERTION_OPERATORS } from '../assertions';
  import { saveBase64File } from '../backend';
  import { decodeImage } from '../decodedImage';
  import { handleMenuKeydown } from '../menuKeyboard';
  import { portal } from '../portal';
  import { assertionCheck, assertionTarget, fieldText, responseExpression, suggestedVariableName, type ResponseField } from '../responseFields';
  import { writeClipboard } from '../textEditing';

  let { field, x, y, editable, onextract, onassert, onclose }: {
    field: ResponseField;
    x: number;
    y: number;
    editable: boolean;
    onextract?: (name: string, field: ResponseField) => void;
    onassert?: (field: ResponseField) => void;
    onclose: () => void;
  } = $props();

  const VARIABLE_NAME = /^[^\s{}]+$/u;

  let node: HTMLDivElement | undefined = $state();
  let input: HTMLInputElement | undefined = $state();
  let naming = $state(false);
  let name = $state('');
  let left = $state(0);
  let top = $state(0);
  let saving = $state(false);
  let saveError = $state('');

  const expression = $derived(responseExpression(field.path));
  const target = $derived(assertionTarget(field.path));
  const check = $derived(assertionCheck(field.value));
  const checkLabel = $derived(`${ASSERTION_OPERATORS.find(option => option.value === check.operator)?.label ?? ''} ${check.value}`.trim());
  const image = $derived(typeof field.value === 'string' ? decodeImage(field.value) : null);
  const validName = $derived(VARIABLE_NAME.test(name.trim()));

  async function place() {
    await tick();
    if (!node) return;
    left = Math.max(0, Math.min(x, window.innerWidth - node.offsetWidth));
    top = y + node.offsetHeight > window.innerHeight ? Math.max(0, y - node.offsetHeight) : y;
  }

  async function startNaming() {
    name = suggestedVariableName(field.path);
    naming = true;
    await place();
    input?.focus();
    input?.select();
  }

  async function saveImage() {
    if (!image || saving) return;
    saving = true;
    saveError = '';
    try {
      const name = suggestedVariableName(field.path).replace(/[\\/:*?"<>|]+/g, '_');
      saveError = (await saveBase64File(`${name}.${image.extension}`, image.base64)).error ?? '';
    } catch (error) {
      saveError = String(error);
    } finally {
      saving = false;
    }
    if (saveError) await place();
    else onclose();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!validName) return;
    onextract?.(name.trim(), field);
    onclose();
  }

  function onKeydown(event: KeyboardEvent) {
    if (!naming) handleMenuKeydown(event, onclose);
    else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onclose();
    }
  }

  onMount(() => {
    void place();
    node?.focus();
    const outside = (event: Event) => {
      if (!node?.contains(event.target as Node)) onclose();
    };
    window.addEventListener('mousedown', outside, true);
    window.addEventListener('scroll', outside, true);
    window.addEventListener('resize', onclose);
    return () => {
      window.removeEventListener('mousedown', outside, true);
      window.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', onclose);
    };
  });
</script>

<div
  class="menu response-field-menu"
  role={naming ? 'dialog' : 'menu'}
  aria-label={naming ? 'Extract to variable' : 'Response field'}
  tabindex="-1"
  bind:this={node}
  use:portal
  style:left={`${left}px`}
  style:top={`${top}px`}
  onkeydown={onKeydown}
>
  {#if naming}
    <form class="response-field-form" onsubmit={submit}>
      <input
        bind:this={input}
        bind:value={name}
        class="field field-input field-mono"
        aria-label="Variable name"
        aria-invalid={!validName}
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
      />
      <button class="btn btn-primary" type="submit" disabled={!validName}>Extract</button>
    </form>
    <p class="response-field-note">Set from <code>{expression}</code> after every response.</p>
  {:else}
    {#if editable}
      <button class="menu-item" role="menuitem" type="button" onclick={startNaming}>
        <span>Extract to variable…</span><code>{expression}</code>
      </button>
      <button class="menu-item" role="menuitem" type="button" disabled={!target} onclick={() => { onassert?.(field); onclose(); }}>
        <span>Add assertion</span><code>{checkLabel}</code>
      </button>
      <div class="menu-separator" role="separator"></div>
    {/if}
    <button class="menu-item" role="menuitem" type="button" onclick={() => { void writeClipboard(fieldText(field.value)); onclose(); }}>
      <span>Copy value</span>
    </button>
    {#if image}
      <button class="menu-item" role="menuitem" type="button" disabled={saving} onclick={saveImage}>
        <span>Save image…</span><code>{image.label}</code>
      </button>
      {#if saveError}<p class="response-field-note" role="alert">{saveError}</p>{/if}
    {/if}
  {/if}
</div>

<style>
  .response-field-menu {
    position: fixed;
    z-index: 400;
    width: max-content;
    min-width: 12rem;
    max-width: min(28rem, calc(100vw - 1rem));
  }

  .response-field-menu:focus {
    outline: none;
  }

  .menu-item {
    justify-content: space-between;
    gap: var(--space-4);
  }

  .menu-item > span {
    flex-shrink: 0;
  }

  .menu-item > code {
    min-width: 0;
    overflow: hidden;
    color: var(--text-3);
    font-family: var(--font-mono);
    font-size: var(--text-label);
    text-overflow: ellipsis;
  }

  .response-field-form {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1);
  }

  .response-field-form .field {
    flex: 1 1 14rem;
    min-width: 0;
  }

  .response-field-note {
    margin: 0;
    padding: var(--space-1);
    color: var(--text-2);
    font-size: var(--text-label);
  }

  .response-field-note code {
    color: var(--text);
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
  }
</style>
