<script lang="ts">
  import TransferIcon from './TransferIcon.svelte';
  import Chevron from './Chevron.svelte';
  import CheckIcon from './CheckIcon.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import { trapFocus } from '../a11y';
  import type { AppDialogState } from '../types/dialog';

  let {
    dialog,
    inputValue = $bindable(''),
    selectOpen = $bindable(false),
    onCancel,
    onDismiss,
    onAlt,
    onSubmit,
    onInputKeydown,
    onSelectKeydown,
    selectLabel,
    onChooseOption,
  }: {
    dialog: AppDialogState;
    inputValue: string;
    selectOpen: boolean;
    onCancel: () => void;
    onDismiss: () => void;
    onAlt: () => void;
    onSubmit: () => void;
    onInputKeydown: (event: KeyboardEvent) => void;
    onSelectKeydown: (event: KeyboardEvent) => void;
    selectLabel: () => string;
    onChooseOption: (value: string) => void;
  } = $props();

  let richSelect = $derived(dialog.mode === 'select' && Boolean(dialog.options?.some(option => option.icon || option.format || option.description)));
  let choiceColumns = $derived(richSelect && (dialog.options?.length ?? 0) > 5);

  const format = $derived(dialog.format ?? dialog.options?.find(option => option.value === inputValue)?.format);

  const KIND_LABELS: Record<string, string> = {
    http: 'HTTP',
    graphql: 'GQL',
    ws: 'WS',
    sio: 'SIO',
    grpc: 'gRPC',
    mcp: 'MCP',
  };
</script>

<div class="dialog-backdrop dialog-backdrop-top" role="presentation" onmousedown={(event) => event.target === event.currentTarget && onDismiss()}>
  <div class="modal app-dialog" class:wide={choiceColumns} class:with-choices={richSelect} role="dialog" aria-modal="true" aria-labelledby="app-dialog-title" tabindex="-1" use:trapFocus>
    <div class="modal-head dialog-head">
      <h2 class="modal-title" id="app-dialog-title">{dialog.title}</h2>
      {#if dialog.direction && format}<TransferIcon {format} direction={dialog.direction} />{/if}
      <button type="button" class="btn btn-ghost btn-icon dialog-close" onclick={onDismiss} aria-label="Close dialog"><AddCloseIcon /></button>
    </div>
    {#if dialog.message}
      <p>{dialog.message}</p>
    {/if}
    {#if dialog.mode === 'prompt'}
      <input
        bind:value={inputValue}
        onkeydown={onInputKeydown}
        placeholder={dialog.placeholder || 'Name'}
        maxlength={dialog.maxLength}
        spellcheck="false"
        data-autofocus
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
      />
      {#each dialog.toggles ?? [] as toggle, index (index)}
        <label class="dialog-toggle">
          <input class="check" type="checkbox" bind:checked={toggle.checked} />
          <span>{toggle.label}</span>
          {#if toggle.hint}<small class:warn={toggle.checked && toggle.warn !== false}>{toggle.hint}</small>{/if}
        </label>
      {/each}
    {/if}
    {#if dialog.mode === 'select' && dialog.options}
      {#if richSelect}
        <div class="dialog-choice-grid" class:columns={choiceColumns} role="radiogroup" aria-label={dialog.title}>
          {#each dialog.options as opt, eachIndex (eachIndex)}
            <button
              class="dialog-choice-card"
              class:active={inputValue === opt.value}
              class:disabled={opt.disabled}
              type="button"
              role="radio"
              aria-checked={inputValue === opt.value}
              aria-disabled={opt.disabled}
              disabled={opt.disabled}
              onclick={() => onChooseOption(opt.value)}
            >
              {#if opt.icon}
                <span class="dialog-choice-kind" class:protocol={opt.icon !== 'http'} aria-hidden="true">{KIND_LABELS[opt.icon]}</span>
              {:else}
                <span class="dialog-choice-icon" aria-hidden="true">
                  {#if opt.format}
                    <TransferIcon format={opt.format} />
                  {:else}
                    <svg width="1.375rem" height="1.375rem" viewBox="0 0 18 18" fill="none">
                      <path d="M3.2 5.8h9.6M10.4 3.5l2.4 2.3-2.4 2.3M14.8 12.2H5.2M7.6 9.9l-2.4 2.3 2.4 2.3" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  {/if}
                </span>
              {/if}
              <span class="dialog-choice-copy">
                <strong>{opt.label}</strong>
                {#if opt.description}<small>{opt.description}</small>{/if}
              </span>
              <span class="dialog-choice-check">{#if inputValue === opt.value}<CheckIcon />{/if}</span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="dialog-select" class:open={selectOpen}>
          <button
            class="field select-trigger dialog-select-trigger"
            type="button"
            aria-haspopup="listbox"
            aria-expanded={selectOpen}
            onclick={() => (selectOpen = !selectOpen)}
            onkeydown={onSelectKeydown}
          >
            <span>{selectLabel()}</span>
            <Chevron />
          </button>
          {#if selectOpen}
            <div class="menu dialog-select-menu" role="listbox">
              {#each dialog.options as opt, eachIndex (eachIndex)}
                <button class="menu-item"
                  class:active={inputValue === opt.value}
                  class:disabled={opt.disabled}
                  role="option"
                  aria-selected={inputValue === opt.value}
                  aria-disabled={opt.disabled}
                  disabled={opt.disabled}
                  type="button"
                  onclick={() => onChooseOption(opt.value)}
                >
                  <span class="dialog-select-check">{#if inputValue === opt.value}<CheckIcon />{/if}</span>
                  <span>{opt.label}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    {/if}
    <div class="modal-foot dialog-actions">
      {#if dialog.mode === 'unsaved'}
        <button class="btn btn-secondary btn-lg" type="button" onclick={onCancel}>{dialog.cancelLabel}</button>
        <button class="btn btn-secondary btn-lg" type="button" onclick={onAlt}>{dialog.altLabel}</button>
        <button class="btn btn-primary btn-lg" type="button" onclick={onSubmit}>{dialog.confirmLabel}</button>
      {:else}
        {#if dialog.mode !== 'alert'}
          <button class="btn btn-secondary btn-lg" type="button" onclick={onCancel}>{dialog.cancelLabel}</button>
        {/if}
        <button class="btn btn-primary btn-lg" class:btn-danger={dialog.danger} type="button" onclick={dialog.mode === 'alert' ? onDismiss : onSubmit}>{dialog.confirmLabel}</button>
      {/if}
    </div>
  </div>
</div>
