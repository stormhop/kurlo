<script lang="ts">
  import BirdLoader from './BirdLoader.svelte';
  import ErrorState from './ErrorState.svelte';
  import { vm } from '../stores/app.svelte';
  import type { SpecChange } from '../specRequests';
  import type { ApiSpecView } from '../stores/features/apiSpecs';
  import { apiSpecKindOf, apiSpecVersionText } from '../apiSpecs';
  import BirdSpinner from './BirdSpinner.svelte';
  import EmptyState from './EmptyState.svelte';
  import Select from './Select.svelte';

  let { view }: { view: Extract<ApiSpecView, { kind: 'review' }> } = $props();

  const MAX_DETAILS = 8;
  const HEADINGS = { removed: 'Removed', changed: 'Changed', added: 'Added' } as const;
  const spec = $derived(vm.apiSpecById(view.specId));
  const collections = $derived(vm.collectionsForApiSpec(view.specId));
  const current = $derived(apiSpecVersionText(spec, spec?.version || vm.apiSpecStatusOf(view.specId).version));
  const next = $derived(apiSpecVersionText(spec, view.version));

  let changes = $state.raw<SpecChange[] | null>(null);
  let error = $state('');
  let moving = $state(false);
  let add = $state.raw<string[]>([]);
  let collectionId = $state('');
  let seq = 0;

  const breaking = $derived((changes ?? []).filter(change => change.kind === 'removed').reduce((count, change) => count + change.requests.length, 0));

  $effect(() => {
    const { specId, version } = view;
    const token = ++seq;
    changes = null;
    error = '';
    void (async () => {
      try {
        const [{ compareSpecs }, before, after] = await Promise.all([import('../specRequests'), vm.loadApiSpec(specId), vm.loadApiSpec(specId, version)]);
        if (token !== seq) return;
        changes = compareSpecs(before.spec, after.spec, vm.requestsForApiSpec(specId));
        collectionId = vm.collectionsForApiSpec(specId)[0]?.id ?? '';
        add = collectionId ? changes.filter(change => change.kind === 'added').map(change => change.key) : [];
      } catch (cause) {
        if (token === seq) error = cause instanceof Error ? cause.message : String(cause);
      }
    })();
  });

  function toggle(key: string) {
    add = add.includes(key) ? add.filter(item => item !== key) : [...add, key];
  }

  async function move() {
    moving = true;
    try {
      await vm.moveApiSpecVersion(view.specId, view.version, add, collectionId);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      moving = false;
    }
  }

  function keep() {
    vm.openApiReference({ specId: view.specId });
  }
</script>

{#if spec}
  <div class="apispec-source spec-review" aria-label="Review a new version">
    <header class="apiref-head">
      <h1 class="apiref-title">{spec.name}</h1>
      <span class="apiref-chip apiref-mono">{current} → {next}</span>
      <div class="apiref-head-actions">
        <button class="btn btn-secondary btn-sm" type="button" onclick={keep}>Keep {current}</button>
        <button class="btn btn-primary btn-sm" type="button" onclick={move} disabled={!changes || moving || vm.workspaceBlocked}>{#if moving}<BirdSpinner />{/if}Move to {next}</button>
      </div>
    </header>
    <div class="apispec-source-body"><div class="spec-review-inner">
      {#if error}
        <ErrorState title="Could not compare the versions" message={error} />
      {:else if !changes}
        <BirdLoader label="Comparing the versions" />
      {:else}
        <p class="apiref-muted">
          {#if !changes.length}The {apiSpecKindOf(spec.kind) === 'proto' ? 'methods and their messages' : 'operations and their messages'} are the same in both versions.
          {:else}Requests are not rewritten. After the move, every request linked to this spec uses {next}.{/if}
          {#if breaking}<strong class="spec-review-breaking">{breaking} request{breaking === 1 ? '' : 's'} will fail: the operation is gone.</strong>{/if}
        </p>
        {#each ['removed', 'changed', 'added'] as const as kind (kind)}
          {@const rows = changes.filter(change => change.kind === kind)}
          {#if rows.length}
            <section class="apiref-section" aria-label={HEADINGS[kind]}>
              <div class="spec-review-head">
                <h2 class="apiref-section-title">{HEADINGS[kind]}</h2>
                {#if kind === 'added' && collections.length > 1}
                  <Select size="sm" floating ariaLabel="Collection for new requests" value={collectionId} options={collections.map(collection => ({ value: collection.id, label: collection.name }))} onChange={value => (collectionId = value)} />
                {/if}
              </div>
              {#each rows as change (change.key)}
                <div class="spec-review-row">
                  <span class="apiref-mono spec-review-label">{change.label}</span>
                  <div class="spec-review-operation">
                    <span class="spec-review-title">{change.title}</span>
                    {#if kind === 'added'}
                      {#if collections.length}
                        <label class="spec-review-add"><input type="checkbox" class="check" checked={add.includes(change.key)} onchange={() => toggle(change.key)} />Add a request</label>
                      {/if}
                    {:else}
                      <span class="apiref-muted">{change.requests.length ? `${change.requests.length} request${change.requests.length === 1 ? '' : 's'}` : 'No requests'}</span>
                    {/if}
                  </div>
                  {#if change.details.length}
                    <ul class="spec-review-details">
                      {#each change.details.slice(0, MAX_DETAILS) as detail (detail)}<li class="apiref-mono">{detail}</li>{/each}
                      {#if change.details.length > MAX_DETAILS}<li>and {change.details.length - MAX_DETAILS} more</li>{/if}
                    </ul>
                  {/if}
                  {#if change.requests.length}
                    <div class="spec-review-requests">
                      {#each change.requests as request (request.id)}<button class="btn-link" type="button" onclick={() => vm.switchRequest(request.id)}>{request.name}</button>{/each}
                    </div>
                  {/if}
                </div>
              {/each}
            </section>
          {/if}
        {/each}
      {/if}
    </div></div>
  </div>
{:else}
  <EmptyState icon="docs" title="This spec is gone" text="It was removed from the workspace." />
{/if}

<style>
  .spec-review-inner {
    display: grid;
    align-content: start;
    gap: var(--space-4);
    max-width: 56rem;
    padding: var(--space-4) var(--space-5);
  }

  .spec-review-inner > p {
    margin: 0;
  }

  .spec-review-breaking {
    display: block;
    margin-top: var(--space-1);
    color: var(--danger);
    font-weight: var(--weight-medium);
  }

  .spec-review-head,
  .spec-review-operation,
  .spec-review-requests {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }

  .spec-review-row {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr);
    gap: var(--space-1-5) var(--space-3);
    padding: var(--space-2-5) 0;
    border-bottom: 0.0625rem solid var(--border-subtle);
  }

  .spec-review-details,
  .spec-review-requests {
    grid-column: 2;
  }

  .spec-review-label {
    align-self: center;
    color: var(--text-3);
    font-size: var(--text-caption);
  }

  .spec-review-title {
    flex: 1 1 10rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .spec-review-add {
    display: flex;
    align-items: center;
    gap: var(--space-1-5);
    font-size: var(--text-label);
  }

  .spec-review-details {
    display: grid;
    gap: var(--space-0-5);
    margin: 0;
    padding: 0;
    color: var(--text-2);
    font-size: var(--text-caption);
    list-style: none;
    overflow-wrap: anywhere;
  }

  .spec-review-requests {
    font-size: var(--text-label);
  }
</style>
