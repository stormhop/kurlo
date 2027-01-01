<script lang="ts">
  import TransferIcon from './TransferIcon.svelte';
  import Chevron from './Chevron.svelte';
  import CheckIcon from './CheckIcon.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import { trapFocus } from '../a11y';
  import { HTTP_METHODS } from '../constants';
  import { methodColor } from '../utils';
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
  let hasMethods = $derived(dialog.mode === 'prompt' && Boolean(dialog.methodChoices?.methods.length));

  let invalidFields = $derived(dialog.mode === 'fields' && dialog.fields.some(field => (field.validate?.(field.value) ?? null) !== null));

  function selectOnMount(node: HTMLInputElement, enabled?: boolean) {
    if (enabled) queueMicrotask(() => node.select());
  }

  function onMethodKeydown(event: KeyboardEvent) {
    if (dialog.mode !== 'prompt' || !dialog.methodChoices) return;
    const methods = dialog.methodChoices.methods;
    if (!methods.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onDismiss();
      return;
    }
    const current = Math.max(0, methods.indexOf(dialog.methodChoices.value));
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % methods.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current - 1 + methods.length) % methods.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = methods.length - 1;
    if (next < 0) return;
    event.preventDefault();
    dialog.methodChoices.value = methods[next];
    const group = (event.currentTarget as HTMLElement).closest('[role="radiogroup"]');
    group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  }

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
  <div class="modal app-dialog" class:wide={choiceColumns} class:with-choices={richSelect} class:has-methods={hasMethods} role="dialog" aria-modal="true" aria-labelledby="app-dialog-title" tabindex="-1" use:trapFocus>
    <div class="modal-head dialog-head">
      <h2 class="modal-title" id="app-dialog-title">{dialog.title}</h2>
      {#if dialog.direction && format}<TransferIcon {format} direction={dialog.direction} />{/if}
      <button type="button" class="btn btn-ghost btn-icon dialog-close" onclick={onDismiss} data-combo="Escape" aria-label="Close dialog"><AddCloseIcon /></button>
    </div>
    {#if dialog.message}
      <p>{dialog.message}</p>
    {/if}
    {#if dialog.mode === 'prompt'}
      {#if hasMethods}
        <label class="dialog-field-label" for="app-dialog-input">Name</label>
      {/if}
      <input
        id="app-dialog-input"
        bind:value={inputValue}
        onkeydown={onInputKeydown}
        use:selectOnMount={dialog.selectAll}
        placeholder={dialog.placeholder || 'Name'}
        maxlength={dialog.maxLength}
        spellcheck="false"
        data-autofocus
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
      />
      {#if dialog.methodChoices}
        <div class="dialog-field">
          <span class="dialog-field-label" id="app-dialog-method-label">Method</span>
          <div class="segmented dialog-method-picker" role="radiogroup" aria-labelledby="app-dialog-method-label">
            {#each dialog.methodChoices.methods as method (method)}
              <button
                class={`segmented-item dialog-method-item ${methodColor(method)} ${HTTP_METHODS.includes(method) ? '' : 'custom'}`}
                type="button"
                role="radio"
                aria-checked={dialog.methodChoices.value === method}
                tabindex={dialog.methodChoices.value === method ? 0 : -1}
                onclick={() => { if (dialog.mode === 'prompt' && dialog.methodChoices) dialog.methodChoices.value = method; }}
                onkeydown={onMethodKeydown}
              >{method}</button>
            {/each}
          </div>
        </div>
      {/if}
    {/if}
    {#if dialog.mode === 'prompt' || dialog.mode === 'confirm'}
      {#each dialog.toggles ?? [] as toggle, index (index)}
        <label class="dialog-toggle">
          <input class="check" type="checkbox" bind:checked={toggle.checked} />
          <span>{toggle.label}</span>
          {#if toggle.hint}<small class:warn={toggle.checked && toggle.warn !== false}>{toggle.hint}</small>{/if}
        </label>
      {/each}
    {/if}
    {#if dialog.mode === 'fields'}
      <div class="dialog-fields">
        {#each dialog.fields as field, index (index)}
          {#if field.options}
            <div class="dialog-field">
              <span class="dialog-field-label" id={`app-dialog-field-${index}`}>{field.label}</span>
              <div class="dialog-options" role="radiogroup" aria-labelledby={`app-dialog-field-${index}`}>
                {#each field.options as option (option.value)}
                  <label class="dialog-option"><input class="check" type="radio" name={`app-dialog-field-${index}`} value={option.value} bind:group={field.value} /><span>{option.label}</span></label>
                {/each}
              </div>
            </div>
          {:else}
            {@const problem = field.validate?.(field.value)}
            <label class="dialog-field-label" for={`app-dialog-field-${index}`}>{field.label}</label>
            <input
              id={`app-dialog-field-${index}`}
              bind:value={field.value}
              onkeydown={onInputKeydown}
              use:selectOnMount={index === 0}
              data-autofocus={index === 0 ? '' : undefined}
              placeholder={field.placeholder}
              aria-invalid={problem ? 'true' : undefined}
              aria-describedby={problem ? `app-dialog-problem-${index}` : undefined}
              spellcheck="false"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
            />
            {#if problem}<p class="dialog-field-problem" id={`app-dialog-problem-${index}`} role="alert">{problem}</p>{/if}
          {/if}
        {/each}
      </div>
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
        <button class="btn btn-primary btn-lg" class:btn-danger={dialog.danger} type="button" disabled={(dialog.mode === 'prompt' && !inputValue.trim()) || invalidFields} onclick={dialog.mode === 'alert' ? onDismiss : onSubmit}>{dialog.confirmLabel}</button>
      {/if}
    </div>
  </div>
</div>
