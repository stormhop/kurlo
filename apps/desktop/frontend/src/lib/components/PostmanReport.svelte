<script lang="ts">
  import '../../styles/postman-report.css';
  import { tick } from 'svelte';
  import { uiScale } from '../uiScale';
  import { trapFocus } from '../a11y';
  import { portal } from '../portal';
  import { clipboardCopy, methodColor } from '../utils';
  import { collapsedFolders, folderKey, postmanInventory } from '../postmanInventory';
  import type { PostmanIssue, PostmanReport, PostmanReportView, PostmanTarget } from '../postmanReport';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import Chevron from './Chevron.svelte';
  import EmptyState from './EmptyState.svelte';
  import TransferIcon from './TransferIcon.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import VirtualList from './VirtualList.svelte';

  let { report, view = $bindable(), available, navigate, close }: {
    report: PostmanReport;
    view: PostmanReportView;
    available: (target: PostmanTarget) => boolean;
    navigate: (target: PostmanTarget) => void;
    close: () => void;
  } = $props();

  type IssueRow = { key: string; height: number } & (
    { group: PostmanIssue['kind']; count: number } | { issue: PostmanIssue; index: number }
  );
  const labels = { failed: 'Save failed', unsupported: 'Unsupported', skipped: 'Skipped', review: 'Needs review' };
  const inventory = $derived(postmanInventory(report));
  const collapsed = $derived(new Set(view.collapsed ?? collapsedFolders(report)));
  const inventoryRows = $derived(inventory(view.filter, [...collapsed]));
  const filtered = $derived(report.issues.flatMap((issue, index) => matches(issue, view.filter) ? [{ issue, index }] : []));
  const selected = $derived(filtered.find(item => item.index === view.selected) ?? filtered[0]);
  const rows = $derived.by(() => {
    const result: IssueRow[] = [];
    for (const group of ['failed', 'unsupported', 'skipped', 'review'] as const) {
      const entries = filtered.filter(item => item.issue.kind === group);
      if (!entries.length) continue;
      result.push({ key: group, height: 32, group, count: entries.length });
      for (const item of entries) result.push({ key: `issue:${item.index}`, height: 50, ...item });
    }
    return result;
  });
  const placeholder = $derived(view.tab === 'issues' ? 'Filter issues' : 'Filter items');
  let sharing = $state(false);
  let copyStatus = $state('');
  let field: HTMLInputElement;
  let detail = $state<HTMLElement>();
  let list = $state<HTMLElement>();
  let preview = $state<HTMLPreElement>();

  $effect(() => {
    if (!list || !selected || view.tab !== 'issues') return;
    const container = list.querySelector('.postman-report-virtual');
    if (!container) return;
    const current = list.querySelector('.selected');
    if (current) {
      current.scrollIntoView({ block: 'nearest' });
      return;
    }
    const index = rows.findIndex(row => 'index' in row && row.index === selected.index);
    const unit = $uiScale;
    container.scrollTop = rows.slice(0, index).reduce((offset, row) => offset + row.height * unit, 0);
  });

  function matches(issue: PostmanIssue, filter: string) {
    const term = filter.trim().toLocaleLowerCase();
    const match = (text?: string) => text?.toLocaleLowerCase().includes(term);
    return !term || [issue.name, issue.where, issue.path, issue.source, issue.title, issue.reason, issue.location, labels[issue.kind]].some(match)
      || issue.related?.some(item => match(item.name) || match(item.path));
  }

  function toggleFolder(path: string[], collectionId: string) {
    const key = folderKey(path, collectionId);
    view.collapsed = collapsed.has(key) ? [...collapsed].filter(id => id !== key) : [...collapsed, key];
  }

  function select(index: number) {
    view.selected = index;
    if (detail) detail.scrollTop = 0;
  }

  function switchTab(tab: PostmanReportView['tab'], index?: number) {
    view.tab = tab;
    view.filter = '';
    if (index !== undefined) select(index);
  }

  function clearFilter() {
    view.filter = '';
    select(0);
    field.focus();
  }

  async function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (sharing) sharing = false;
      else if (view.filter) clearFilter();
      else close();
      return;
    }
    if (!selected || sharing || !list?.contains(event.target as Node) || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const current = filtered.indexOf(selected);
    const next = filtered[current + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    select(next.index);
    await tick();
    list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  }

  async function copySummary() {
    try {
      await clipboardCopy(report.summary);
      copyStatus = 'Copied';
    } catch {
      if (!preview) return;
      const range = document.createRange();
      range.selectNodeContents(preview);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      copyStatus = 'Use your copy shortcut';
    }
  }

  function quantity(n: number, label: string) {
    return `${n} ${label}${n === 1 ? '' : 's'}`;
  }
</script>

<svelte:window onkeydown={onKeydown} />
<div class="postman-report-backdrop" role="presentation" use:portal onmousedown={event => event.target === event.currentTarget && close()}>
  <div class="postman-report" role="dialog" aria-modal="true" aria-labelledby="postman-report-title" tabindex="-1" use:trapFocus inert={sharing}>
    <header class="postman-report-header">
      <h2 id="postman-report-title">Postman import report</h2>
      <TransferIcon format="postman" direction="import" />
      <button class="btn btn-ghost btn-icon" type="button" aria-label="Close report" onclick={close}><AddCloseIcon /></button>
    </header>
    <div class="postman-report-meta">
      <MenuIcon name="import" /><strong>{report.label}</strong><span>·</span><span>{report.format}</span>
      <time>{new Date(report.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>
    </div>
    <div class="postman-report-stats">
      <strong class:interrupted={!report.saved || report.issues[0]?.kind === 'failed'}>{report.headline}</strong>
      <span>{report.stats}</span>
    </div>
    <nav class="postman-report-tabs" aria-label="Report sections">
      {#if report.issues.length}
        <button class="btn btn-ghost" class:active={view.tab === 'issues'} type="button" aria-pressed={view.tab === 'issues'} onclick={() => switchTab('issues')}>
          Issues <b>{report.issues.length}</b>
        </button>
      {/if}
      {#if report.saved}
        <button class="btn btn-ghost" class:active={view.tab === 'imported'} type="button" aria-pressed={view.tab === 'imported'} onclick={() => switchTab('imported')}>Imported</button>
      {/if}
      <label class="postman-report-search">
        <MenuIcon name="replace" />
        <input bind:this={field} bind:value={view.filter} oninput={() => select(0)} placeholder={placeholder + '…'} aria-label={placeholder} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
        {#if view.filter}
          <button class="btn btn-ghost btn-icon btn-xs" type="button" aria-label="Clear search" onclick={clearFilter}><AddCloseIcon /></button>
        {/if}
      </label>
    </nav>
    <div class="postman-report-content">
      {#if view.tab === 'issues' ? !selected : !inventoryRows.length}
        <div class="postman-report-empty">
          <EmptyState title="No matches" text="Try another name or path.">
            <button class="btn btn-secondary" type="button" onclick={clearFilter}>Clear filter</button>
          </EmptyState>
        </div>
      {:else if view.tab === 'issues'}
        <aside class="postman-report-list" aria-label="Issues" bind:this={list}>
          <VirtualList growLimit={64} {rows} rowHeight={50} className="postman-report-virtual" role="list" ariaLabel="Compatibility issues">
            {#snippet row(item)}
              {#if 'group' in item}
                <div class="postman-report-group" data-kind={item.group}>
                  <MenuIcon name={item.group === 'skipped' ? 'docs' : 'warning'} />{labels[item.group]}<small>{item.count}</small>
                </div>
              {:else}
                <button class="btn btn-ghost postman-report-issue" class:selected={selected.index === item.index}
                  aria-pressed={selected.index === item.index} type="button" onclick={() => select(item.index)}>
                  <strong>{item.issue.name}</strong><small>{item.issue.where}</small>
                  {#if selected.index === item.index}<Chevron direction="right" />{/if}
                </button>
              {/if}
            {/snippet}
          </VirtualList>
        </aside>
        {@const issue = selected.issue}
        {@const stale = issue.actions?.length && issue.actions.every(action => !available(action.target))}
        <article class="postman-report-detail" bind:this={detail}>
          <div class="postman-report-breadcrumb"><MenuIcon name={issue.location ? 'copy' : 'docs'} />{issue.path}</div>
          <h3>{issue.title}</h3>
          {#if issue.location}<div class="postman-report-location">{issue.location}</div>{/if}
          <p>{issue.body}</p>
          {#if issue.source}
            <div class="postman-report-source"><span>Source</span><code>{issue.source}</code></div>
          {/if}
          {#if issue.related?.length}
            <div class="postman-report-related">
              <VirtualList growLimit={64} rows={issue.related.map((item, index) => ({ key: String(index), height: 32, item }))} rowHeight={32} role="list" ariaLabel="Affected requests">
                {#snippet row(row)}
                  <button class="btn btn-ghost" type="button" onclick={() => navigate(row.item.target)} disabled={!available(row.item.target)}>
                    {#if row.item.method}<b class={methodColor(row.item.method)}>{row.item.method}</b>{/if}<span>{row.item.name}</span><MenuIcon name="open" />
                  </button>
                {/snippet}
              </VirtualList>
            </div>
          {/if}
          {#if stale}
            <p class="postman-report-stale" role="status">This item is no longer available.</p>
          {:else}
            <h4>What to do</h4><p>{issue.fix}</p>
            <div class="postman-report-actions">
              {#each issue.actions ?? [] as action (action.label)}
                <button class="btn btn-secondary btn-lg" type="button" onclick={() => navigate(action.target)} disabled={!available(action.target)}>
                  <MenuIcon name="open" />{action.label}
                </button>
              {/each}
            </div>
          {/if}
        </article>
      {:else}
        <div class="postman-report-inventory">
          {#if !report.issues.length}<p class="postman-report-clean"><MenuIcon name="shield" />No known compatibility issues found.</p>{/if}
          <VirtualList growLimit={64} rows={inventoryRows} rowHeight={32} className="postman-report-virtual" role="list" ariaLabel="Imported items">
            {#snippet row(item)}
              {#if item.type === 'collection'}
                {@const c = item.collection}
                <div class="postman-report-inventory-head">
                  <MenuIcon name="collection" /><strong>{c.name}</strong>
                  <span>{[quantity(c.requests.length, 'request'), c.scripts && quantity(c.scripts, 'script'), c.variables && quantity(c.variables, 'variable')].filter(Boolean).join(' · ')}</span>
                </div>
              {:else if item.type === 'folder'}
                {@const expanded = Boolean(view.filter.trim()) || !collapsed.has(item.key)}
                <div class="postman-report-folder" style:padding-left={`${Math.min(item.depth - 1, 8)}rem`}>
                  <button class="btn btn-ghost btn-sm" type="button" aria-expanded={expanded} disabled={Boolean(view.filter.trim())} onclick={() => toggleFolder(item.path, item.collectionId)}>
                    <Chevron direction={expanded ? 'down' : 'right'} /><MenuIcon name="collection" /><span>{item.path.at(-1)}</span><small>{item.count}</small>
                  </button>
                </div>
              {:else if item.type === 'request'}
                {@const target = { kind: 'request', id: item.request.id } as const}
                <div class="postman-report-request" style:padding-left={`${Math.min(item.depth, 9) * 1.5}rem`}>
                  <button class="btn btn-ghost" type="button" onclick={() => navigate(target)} disabled={!available(target)}>
                    <b class={methodColor(item.request.method)}>{item.request.method}</b><span>{item.request.name}</span>
                    {#if item.request.scripts}<small>{quantity(item.request.scripts, 'script')}</small>{/if}
                    {#if item.request.examples}<small>{quantity(item.request.examples, 'example')}</small>{/if}
                    <MenuIcon name="open" />
                  </button>
                  {#if item.issues.length}
                    {@const issue = item.issues[0]}
                    <button class="btn btn-ghost btn-sm postman-report-issue-mark" data-kind={issue.kind} type="button" onclick={() => switchTab('issues', report.issues.indexOf(issue))}>
                      <MenuIcon name="warning" />{item.issues.length === 1 ? labels[issue.kind] : quantity(item.issues.length, 'issue')}
                    </button>
                  {/if}
                </div>
              {:else if item.type === 'section'}
                <div class="postman-report-inventory-head"><MenuIcon name="settings" /><strong>{item.title}</strong><span>{item.count}</span></div>
              {:else if item.type === 'environment'}
                {@const target = { kind: 'environment', id: item.env.id } as const}
                <div class="postman-report-request">
                  <button class="btn btn-ghost" type="button" onclick={() => navigate(target)} disabled={!available(target)}>
                    <span>{item.env.name}</span><small>{quantity(item.env.variables, 'variable')}{item.env.disabled ? ` · ${item.env.disabled} disabled` : ''}</small>
                    {#if item.env.active}<small class="active-at-import">Active at import</small>{/if}<MenuIcon name="open" />
                  </button>
                </div>
              {:else}
                <div class="postman-report-request">
                  <button class="btn btn-ghost" type="button" onclick={() => navigate({ kind: 'globals', id: '', variable: item.keyName })}>
                    <span>{item.keyName}</span><small>{item.status}</small><MenuIcon name="open" />
                  </button>
                </div>
              {/if}
            {/snippet}
          </VirtualList>
        </div>
      {/if}
    </div>
    <footer class="postman-report-footer">
      <button class="btn btn-ghost btn-lg" type="button" onclick={() => { sharing = true; copyStatus = ''; }}><MenuIcon name="docs" />Share summary…</button>
      <span>Static check only. No requests sent or scripts run.</span>
      <button class="btn btn-primary btn-lg" type="button" onclick={close}>Done</button>
    </footer>
  </div>
</div>
{#if sharing}
  <div class="postman-report-backdrop" role="presentation" use:portal onmousedown={event => event.target === event.currentTarget && (sharing = false)}>
    <div class="postman-share" role="dialog" aria-modal="true" aria-labelledby="postman-share-title" tabindex="-1" use:trapFocus>
      <header>
        <h2 id="postman-share-title">Share summary</h2>
        <button class="btn btn-ghost btn-icon" type="button" aria-label="Close summary" onclick={() => sharing = false}><AddCloseIcon /></button>
      </header>
      <p>Only counts and standard issue descriptions are included. Names, file paths, scripts and values stay out.</p>
      <pre bind:this={preview}>{report.summary}</pre>
      <footer>
        <button class="btn btn-secondary btn-lg" type="button" onclick={() => sharing = false}>Back</button>
        <button class="btn btn-primary btn-lg" type="button" onclick={copySummary}>{copyStatus || 'Copy summary'}</button>
      </footer>
    </div>
  </div>
{/if}
