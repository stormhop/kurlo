<script lang="ts">
  import type { VariableSuggestion } from '../variables';
  import { dynamicVariableDescription, variableDisplayValue, variableSourceLabel } from '../variables';
  import { isDynamicVariableName, resolveDynamicVariable } from '../dynamicVariables';
  import { parsePromptVariable } from '../promptVariables';
  import { variableEditor } from '../variableEditor';
  import { tick } from 'svelte';
  import { clipboardCopy } from '../utils';
  import MenuIcon from './MenuIcon.svelte';

  let {
    variableKey,
    suggestion = undefined,
    ondirty = undefined,
    onnavigate = undefined,
  }: {
    variableKey: string;
    suggestion?: VariableSuggestion;
    ondirty?: (dirty: boolean) => void;
    onnavigate?: () => void;
  } = $props();

  const NEW_VARIABLE_KEY = /^[^\s{}]+$/u;
  const editableValue = (candidate: VariableSuggestion | undefined) => (candidate?.source && !candidate.source.readonly && !candidate.linked ? candidate.value : '');

  let draft = $state('');
  let saved = $state<'' | 'Saved' | 'Removed' | 'Not saved' | 'Copied'>('');
  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  let shownKey = '';

  $effect.pre(() => {
    if (variableKey === shownKey) return;
    shownKey = variableKey;
    saved = '';
    draft = editableValue(suggestion);
  });

  const isDynamic = $derived(!suggestion && isDynamicVariableName(variableKey));
  const prompt = $derived(suggestion ? null : parsePromptVariable(variableKey));
  const editor = variableEditor();
  const editable = $derived(Boolean(editor && suggestion?.source && !suggestion.source.readonly && !suggestion.linked));
  const addTarget = $derived(editor && !suggestion && !isDynamic && !prompt && NEW_VARIABLE_KEY.test(variableKey) ? editor.addTarget() : null);
  const isDirty = $derived(editable ? draft !== (suggestion?.value ?? '') : draft !== '');
  const removes = $derived(editable && draft === '');

  $effect(() => { ondirty?.(isDirty); });
  $effect(() => () => clearTimeout(savedTimer));

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!editor) return;
    let outcome: 'Saved' | 'Removed';
    let done: boolean | void;
    if (editable && suggestion?.source && removes) {
      done = await editor.remove(variableKey, suggestion.source);
      outcome = 'Removed';
    } else if (!isDirty) {
      return;
    } else if (editable && suggestion?.source) {
      done = await editor.save(variableKey, draft, suggestion.source);
      outcome = 'Saved';
    } else if (addTarget) {
      done = await editor.save(variableKey, draft, addTarget);
      outcome = 'Saved';
    } else {
      return;
    }
    await tick();
    clearTimeout(savedTimer);
    if (done === false) {
      saved = 'Not saved';
      return;
    }
    saved = outcome;
    savedTimer = setTimeout(() => (saved = ''), 1600);
    draft = editableValue(suggestion);
  }

  const copyable = $derived(Boolean(suggestion && !suggestion.linked));

  async function copyValue() {
    if (!suggestion) return;
    await clipboardCopy(editable ? draft : suggestion.value);
    clearTimeout(savedTimer);
    saved = 'Copied';
    savedTimer = setTimeout(() => (saved = ''), 1600);
  }

  async function openSource() {
    const source = suggestion?.source;
    const open = editor?.open;
    if (!open || !source) return;
    onnavigate?.();
    await open(source);
  }

  function fitHeight(node: HTMLTextAreaElement) {
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
  }

  function autosize(node: HTMLTextAreaElement, _value: string) {
    fitHeight(node);
    return { update: () => fitHeight(node) };
  }

  function submitOnEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    (event.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
  }
</script>

{#snippet valueField(secret: boolean, placeholder: string | undefined)}
  {#if secret}
    <input
      class="field field-input field-mono"
      type="password"
      bind:value={draft}
      {placeholder}
      aria-label={`Value of ${variableKey}`}
      spellcheck="false"
      autocomplete="off"
      autocorrect="off"
      autocapitalize="none"
    />
  {:else}
    <textarea
      class="field field-input field-mono var-popover-textarea"
      rows="1"
      bind:value={draft}
      use:autosize={draft}
      onkeydown={submitOnEnter}
      {placeholder}
      aria-label={`Value of ${variableKey}`}
      spellcheck="false"
      autocomplete="off"
      autocapitalize="none"
    ></textarea>
  {/if}
{/snippet}

<div class="var-popover-head">
  <code class="var-popover-key">{`{{${variableKey}}}`}</code>
  {#if suggestion?.source && editor?.open}
    <button class="btn-link var-popover-source" type="button" aria-label={`Open ${variableSourceLabel(suggestion.source)}`} onclick={openSource}>{variableSourceLabel(suggestion.source)}</button>
  {:else}
    <span class="var-popover-source" class:missing={!suggestion && !isDynamic && !prompt}>
      {#if suggestion?.source}{variableSourceLabel(suggestion.source)}{:else if suggestion}{suggestion.description || 'Defined'}{:else if isDynamic}Dynamic{:else if prompt}Asked on send{:else}Not defined{/if}
    </span>
  {/if}
</div>
{#if prompt}
  <p class="var-popover-note">Kurlo asks for <strong>{prompt.label}</strong> each time you send the request{#if prompt.fallback}, starting with <code>{prompt.fallback}</code>{/if}. Answers stay in memory until you close the app.</p>
{:else if isDynamic}
  <p class="var-popover-note">{dynamicVariableDescription(variableKey)}</p>
  <p class="var-popover-note">A new value is generated on every send, for example <code>{resolveDynamicVariable(variableKey)}</code>.</p>
{:else if suggestion && editable}
  <form class="var-popover-form" onsubmit={submit}>
    {@render valueField(Boolean(suggestion.secret), undefined)}
    <div class="var-popover-actions">
      {#if copyable}
        <button class="btn btn-ghost btn-sm var-popover-copy" type="button" onclick={copyValue}><MenuIcon name="duplicate" />Copy</button>
      {/if}
      {#if removes}
        <button class="btn btn-danger btn-sm" type="submit">Remove</button>
      {:else}
        <button class="btn btn-primary btn-sm" type="submit" disabled={!isDirty}>Save</button>
      {/if}
    </div>
  </form>
  {#if saved}<p class="var-popover-note var-popover-saved" class:var-popover-failed={saved === 'Not saved'} role="status">{saved === 'Not saved' ? 'Not saved: the change could not be written.' : saved}</p>{/if}
  {#if removes}
    <p class="var-popover-note">Removes <code>{variableKey}</code> from {suggestion.source ? variableSourceLabel(suggestion.source) : 'this scope'}.</p>
  {/if}
{:else if suggestion}
  <p class="var-popover-value">{variableDisplayValue(suggestion) || 'Empty'}</p>
  {#if copyable}
    <div class="var-popover-actions">
      <button class="btn btn-ghost btn-sm var-popover-copy" type="button" onclick={copyValue}><MenuIcon name="duplicate" />Copy</button>
    </div>
    {#if saved === 'Copied'}<p class="var-popover-note var-popover-saved" role="status">Copied</p>{/if}
  {/if}
  {#if suggestion.linked || suggestion.source?.readonly}
    <p class="var-popover-note">Read from a secret provider. Change it in Environments.</p>
  {/if}
{:else}
  <p class="var-popover-note">No environment, collection, global or request variable has this name.</p>
  {#if saved === 'Removed'}<p class="var-popover-note var-popover-saved" role="status">Removed</p>{/if}
  {#if saved === 'Not saved'}<p class="var-popover-note var-popover-saved var-popover-failed" role="status">Not saved: the change could not be written.</p>{/if}
  {#if addTarget}
    <form class="var-popover-form" onsubmit={submit}>
      {@render valueField(false, 'Value')}
      <div class="var-popover-actions">
        <button class="btn btn-primary btn-sm" type="submit" disabled={!isDirty}><span>Add to {addTarget.name}</span></button>
      </div>
    </form>
  {/if}
{/if}
