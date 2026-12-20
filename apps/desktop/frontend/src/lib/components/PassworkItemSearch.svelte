<script lang="ts">
  import { tick } from 'svelte';
  import BirdLoader from './BirdLoader.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import { browseSecretProvider } from '../secretProvidersBackend';
  import type { SecretBrowseEntry, SecretBrowseResult } from '../wire';

  let { workspaceId, providerId, onPick, onCancel }: {
    workspaceId: string;
    providerId: string;
    onPick: (entry: SecretBrowseEntry) => void;
    onCancel: () => void;
  } = $props();

  let query = $state('');
  let result = $state<SecretBrowseResult>();
  let loading = $state(false);
  let input: HTMLInputElement;
  let list: HTMLDivElement | undefined = $state();
  let sequence = 0;
  const valid = $derived(Boolean(query.trim()) && !query.includes('://'));

  $effect(() => {
    input.focus();
    return () => { sequence++; };
  });

  function change(event: Event) {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    query = event.currentTarget.value;
    result = undefined;
    loading = false;
    sequence++;
  }

  async function search() {
    if (!valid || loading) return;
    const request = ++sequence;
    result = undefined;
    loading = true;
    try {
      const outcome = await browseSecretProvider(workspaceId, providerId, query.trim());
      if (request === sequence) result = outcome;
    } catch {
      if (request === sequence) result = { ok: false, message: 'Could not search Passwork. Try again.', prefix: '', entries: [], durationMs: 0 };
    } finally {
      if (request === sequence) loading = false;
    }
  }

  async function navigate(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === 'Enter' && event.target === input && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      await search();
      await tick();
      if (document.activeElement === input) list?.querySelector('button')?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const choices = Array.from(list?.querySelectorAll('button') ?? []);
      if (!choices.length) return;
      event.preventDefault();
      event.stopPropagation();
      const index = choices.findIndex(node => node === event.target);
      const next = index + (event.key === 'ArrowDown' ? 1 : -1);
      (choices[next] ?? input).focus();
    }
  }
</script>

<div class="secret-popover-field" role="group" aria-label="Find a Passwork item">
  <div class="passwork-item-head">
    <label for="passwork-query">Item name</label>
    <button class="btn-link" type="button" onclick={onCancel}>Enter ID</button>
  </div>
  <div class="secret-path-row">
    <input id="passwork-query" class="field" placeholder="Search Passwork by name" value={query} bind:this={input} oninput={change} onkeydown={navigate} data-autofocus="" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" />
    <button type="button" class="btn btn-secondary" onclick={search} onkeydown={navigate} disabled={!valid || loading} aria-busy={loading}>{#if loading}<BirdLoader label="Searching Passwork" size="1rem" />{/if}Search</button>
  </div>
  {#if query.trim() && !valid}
    <small class="secret-path-error" role="alert">Enter a name without a URL.</small>
  {:else if result && !result.ok}
    <small class="secret-path-error" role="alert">{result.message}</small>
  {:else if result && !result.entries.length}
    <small role="status">No items found. Try a different name or enter the item ID.</small>
  {:else if result}
    <div class="secret-browser">
      <div class="secret-browser-list" bind:this={list}>
        {#each result.entries as entry (entry.path)}
          <button type="button" class="secret-browser-item passwork-match" onkeydown={navigate} onclick={() => onPick(entry)}>
            <MenuIcon name="key" />
            <span>
              <strong>{entry.name}</strong>
              {#if entry.detail}<small>{entry.detail}</small>{/if}
              <small class="passwork-id">{entry.path}</small>
            </span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>
