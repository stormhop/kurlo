<script lang="ts">
  import { inspectRequestFile, openFileDialog } from '../backend';
  import { apiSpecKindOf, apiSpecVersionText, specReference, specReferenceId } from '../apiSpecs';
  import type { ApiSpecKind } from '../types/models';
  import { vm } from '../stores/app.svelte';
  import { addFileDropZone } from '../fileDrop';
  import type { VariableSuggestion } from '../variables';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import FilePathField from './FilePathField.svelte';
  import Select from './Select.svelte';

  let { value = $bindable(''), kinds, ariaLabel, dialogTitle, placeholder, suggestions = [], onchange }: {
    value?: string;
    kinds: ApiSpecKind[];
    ariaLabel: string;
    dialogTitle: string;
    placeholder: string;
    suggestions?: VariableSuggestion[];
    onchange?: (value: string) => void;
  } = $props();

  let root = $state<HTMLElement>();
  const specs = $derived((vm.workspaceApiSpecs()?.specs ?? []).filter(spec => kinds.includes(apiSpecKindOf(spec.kind))));
  const specId = $derived(specReferenceId(value));
  const spec = $derived(specId ? vm.apiSpecById(specId) : undefined);
  const choosing = $derived(!value.trim() && specs.length > 0);

  $effect(() => {
    const element = root;
    if (!element || !choosing) return;
    return addFileDropZone(element, paths => { void accept(paths[0]); });
  });

  function commit(next: string) {
    value = next;
    onchange?.(next);
  }

  async function accept(path: string | undefined) {
    if (path) commit((await inspectRequestFile(path))?.path || path);
  }

  async function pick(next: string) {
    if (next === 'file') await accept(await openFileDialog(dialogTitle));
    else if (next) commit(next);
  }
</script>

{#if specId}
  <div class="spec-ref" class:missing={!spec} role="group" aria-label={ariaLabel}>
    {#if spec}
      <button class="btn-link spec-ref-name" type="button" aria-label={`Open the reference of ${spec.name}`} onclick={() => vm.openApiReference({ specId })}>{spec.name}</button>
      <span class="spec-ref-version">{apiSpecVersionText(spec, spec.version || vm.apiSpecStatusOf(specId).version)}</span>
    {:else}
      <span class="spec-ref-name" role="alert">{specId.includes('{{') ? specId : `Spec ${specId} is not in this workspace`}</span>
    {/if}
    <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label={`Clear ${ariaLabel.toLowerCase()}`} onclick={() => commit('')}><AddCloseIcon /></button>
  </div>
{:else if choosing}
  <div class="spec-choice" bind:this={root} style="--wails-drop-target: drop">
    <Select size="md" floating searchable={specs.length > 8} {ariaLabel} value="" options={[{ value: '', label: placeholder }, ...specs.map(item => ({ value: specReference(item.id), label: item.name })), { value: 'file', label: 'Choose a file…', separated: true }]} onChange={next => void pick(next)} />
  </div>
{:else}
  <FilePathField variant="cell" {value} onchange={commit} {ariaLabel} {dialogTitle} {placeholder} {suggestions} />
{/if}

<style>
  .spec-ref {
    display: flex;
    align-items: center;
    gap: var(--space-1-5);
    min-width: 0;
  }

  .spec-ref-name {
    min-width: 0;
    overflow: hidden;
    font-size: var(--text-label);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .spec-ref-version {
    flex: none;
    color: var(--text-3);
    font-family: var(--font-mono);
    font-size: var(--text-caption);
  }

  .missing .spec-ref-name {
    color: var(--danger);
  }

  .spec-choice {
    min-width: 0;
  }
</style>
