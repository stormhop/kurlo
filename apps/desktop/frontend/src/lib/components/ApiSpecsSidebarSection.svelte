<script lang="ts">
  import { vm } from '../stores/app.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import Chevron from './Chevron.svelte';
  import { fixedPopover } from '../fixedPopover';
  import { addFileDropZone } from '../fileDrop';
  import PaneResizer from './PaneResizer.svelte';
  import GitIcon from './GitIcon.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import { apiSpecFollow, apiSpecNameHints, apiSpecSourceKind, apiSpecSourceLabel, filterApiSpecs } from '../apiSpecs';
  import type { ApiSpec, ApiSpecSource } from '../types/models';

  const STORAGE_KEY = 'kurlo.apiSpecs.sidebar.v1';
  const HEIGHT_KEY = 'kurlo.apiSpecs.sidebarHeight.v1';
  const MIN_HEIGHT = 5;

  let { workspaceBlocked = false, filter = '' }: { workspaceBlocked?: boolean; filter?: string } = $props();

  const allApiSpecs = $derived(vm.workspaceApiSpecs());
  const filtering = $derived(Boolean(filter.trim()));
  const apiSpecs = $derived(filterApiSpecs(allApiSpecs, filter));
  const view = $derived(vm.topView === 'apispec' ? vm.apiSpecView : null);

  function readState(): { section: boolean; sources: string[] } {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { section?: unknown; sources?: unknown };
      return { section: parsed.section === true, sources: Array.isArray(parsed.sources) ? parsed.sources.filter((item): item is string => typeof item === 'string') : [] };
    } catch {
      return { section: false, sources: [] };
    }
  }

  const initial = readState();
  let sectionCollapsed = $state(initial.section);
  let collapsedSources = $state<string[]>(initial.sources);

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ section: sectionCollapsed, sources: collapsedSources }));
    } catch {
      return;
    }
  }

  function toggleSection() {
    sectionCollapsed = !sectionCollapsed;
    persist();
  }

  function toggleSource(sourceId: string) {
    collapsedSources = collapsedSources.includes(sourceId) ? collapsedSources.filter(id => id !== sourceId) : [...collapsedSources, sourceId];
    persist();
  }

  const nameHints = $derived.by(() => {
    const hints: Record<string, string> = {};
    for (const source of allApiSpecs?.sources ?? []) Object.assign(hints, apiSpecNameHints(allApiSpecs?.specs.filter(spec => spec.source === source.id) ?? []));
    return hints;
  });

  function specsOf(sourceId: string) {
    return apiSpecs?.specs.filter(spec => spec.source === sourceId) ?? [];
  }

  function sourceMeta(source: ApiSpecSource) {
    if (apiSpecSourceKind(source) !== 'git') return apiSpecSourceKind(source) === 'url' ? 'URL' : 'File';
    const follow = apiSpecFollow(source);
    if (follow === 'tag') return 'tags';
    return source.branch || 'default branch';
  }

  function specBadge(source: ApiSpecSource, spec: ApiSpec) {
    const status = vm.apiSpecStatusOf(spec.id);
    if (!source.git || apiSpecFollow(source) === 'branch') return status.version;
    return spec.version || status.version;
  }

  function specAttention(spec: ApiSpec) {
    const status = vm.apiSpecStatusOf(spec.id);
    if (status.state === 'error') return 'error';
    if (status.newer || status.silent) return 'warning';
    return '';
  }

  function groupAttention(specs: ApiSpec[]) {
    const kinds = specs.map(specAttention);
    return kinds.includes('error') ? 'error' : kinds.includes('warning') ? 'warning' : '';
  }

  function attentionLabel(spec: ApiSpec) {
    const status = vm.apiSpecStatusOf(spec.id);
    if (status.state === 'error') return `${spec.name}: ${status.message}`;
    const parts = [
      status.newer ? `version ${status.newer} is available` : '',
      status.silent ? `the contract of ${status.silent} changed, the version did not` : '',
    ].filter(Boolean);
    return parts.length ? `${spec.name}: ${parts.join('; ')}` : '';
  }

  const sectionAttention = $derived(groupAttention(allApiSpecs?.specs ?? []));
  const sectionOpen = $derived(filtering || !sectionCollapsed);

  let sectionEl = $state<HTMLElement>();
  let height = $state(readHeight());
  let available = $state(0);
  let resizing = $state(false);
  const maxHeight = $derived(Math.max(MIN_HEIGHT, available - 9));
  const showResizer = $derived(sectionOpen && Boolean(apiSpecs?.sources.length));

  function rem() {
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }

  function readHeight() {
    try {
      const stored = Number(localStorage.getItem(HEIGHT_KEY));
      if (Number.isFinite(stored) && stored > 0) return stored;
    } catch {}
    return 0;
  }

  function syncHeight() {
    if (sectionEl) height = Math.max(MIN_HEIGHT, Math.min(maxHeight, sectionEl.getBoundingClientRect().height / rem()));
  }

  $effect(() => {
    const element = sectionEl;
    if (!element || workspaceBlocked) return;
    return addFileDropZone(element, paths => { void vm.dropFilesOnApiSpecs(paths); });
  });

  $effect(() => {
    const parent = sectionEl?.parentElement;
    if (!parent) return;
    const update = () => { available = parent.clientHeight / rem(); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(parent);
    return () => observer.disconnect();
  });

</script>

<section class="apispec-sidebar" class:collapsed={!sectionOpen} class:sized={showResizer && height > 0} class:resizing bind:this={sectionEl} style="--wails-drop-target: drop" style:--apispec-sidebar-height={height > 0 ? `${Math.max(MIN_HEIGHT, Math.min(maxHeight, height))}rem` : undefined} aria-label="API specs">
  {#if showResizer}
    <PaneResizer bind:value={height} bind:resizing min={MIN_HEIGHT} max={maxHeight} side="end" orientation="horizontal" label="Resize API specs" storageKey={HEIGHT_KEY} onstart={syncHeight} />
  {/if}
  <div class="collections-head apispec-sidebar-head">
    <button class="btn-link apispec-sidebar-toggle" type="button" aria-expanded={sectionOpen} disabled={filtering} onclick={toggleSection}>
      <Chevron class="apispec-sidebar-chevron" collapsed={!sectionOpen} />
      API specs
      {#if filtering && allApiSpecs?.specs.length}<span class="apispec-sidebar-count">{apiSpecs?.specs.length ?? 0} of {allApiSpecs.specs.length}</span>{:else if allApiSpecs?.specs.length}<span class="apispec-sidebar-count">{allApiSpecs.specs.length}</span>{/if}
      {#if !sectionOpen && sectionAttention}<span class="apispec-sidebar-dot" data-kind={sectionAttention} role="img" aria-label="Some API specs need attention"></span>{/if}
    </button>
    <div class="collections-head-actions">
      <button class="btn btn-ghost btn-icon btn-sm" type="button" onclick={() => vm.openAddApiSpecs()} aria-label="Add API specs" disabled={workspaceBlocked}><AddCloseIcon add /></button>
    </div>
  </div>
  {#if sectionOpen && filtering && allApiSpecs?.specs.length && !apiSpecs?.specs.length}
    <p class="apispec-sidebar-empty" role="status">No API specs match.</p>
  {:else if sectionOpen && apiSpecs?.sources.length}
    <div class="apispec-sidebar-list" role="list">
      {#each apiSpecs.sources as source (source.id)}
        {@const specs = specsOf(source.id)}
        {@const collapsed = !filtering && collapsedSources.includes(source.id)}
        <div class="apispec-sidebar-group" role="listitem">
          <div class="apispec-sidebar-source-row">
            <button class="btn btn-ghost btn-icon btn-sm apispec-sidebar-expand" type="button" aria-expanded={!collapsed} aria-label={collapsed ? `Show specs of ${apiSpecSourceLabel(source)}` : `Hide specs of ${apiSpecSourceLabel(source)}`} disabled={filtering} onclick={() => toggleSource(source.id)}>
              <Chevron class="apispec-sidebar-chevron" collapsed={collapsed} />
            </button>
            <button
              class="apispec-sidebar-row apispec-sidebar-source"
              class:active={view?.kind === 'source' && view.sourceId === source.id}
              type="button"
              onclick={() => vm.openApiSpecSource(source.id)}
            >
              {#if source.git}<GitIcon name="branch" size={13} />{:else}<MenuIcon name={source.url ? 'link' : 'docs'} />{/if}
              <span class="apispec-sidebar-name">{apiSpecSourceLabel(source)}</span>
              {#if collapsed && groupAttention(specs)}<span class="apispec-sidebar-dot" data-kind={groupAttention(specs)} role="img" aria-label="Some specs of this source need attention"></span>{/if}
              <span class="apispec-sidebar-meta">{collapsed ? `${specs.length} spec${specs.length === 1 ? '' : 's'}` : sourceMeta(source)}</span>
            </button>
          </div>
          {#if !collapsed}
            {#each specs as spec (spec.id)}
              <button
                class="apispec-sidebar-row apispec-sidebar-spec"
                class:active={view?.kind === 'reference' && view.specId === spec.id}
                type="button"
                use:fixedPopover
                onclick={() => vm.openApiReference({ specId: spec.id })}
              >
                <MenuIcon name="docs" />
                <span class="apispec-sidebar-name apispec-sidebar-titled"><span class="apispec-sidebar-title">{spec.name}</span>{#if nameHints[spec.id]}<span class="apispec-sidebar-hint" aria-hidden="true">{nameHints[spec.id]}</span>{/if}</span>
                {#if spec.path}
                  <span class="sr-only">{` ${spec.path}`}</span>
                  <span class="resp-info-popover apispec-path-tip" role="tooltip" aria-hidden="true">{spec.path}</span>
                {/if}
                {#if specAttention(spec)}
                  <span class="apispec-sidebar-dot" data-kind={specAttention(spec)} role="img" aria-label={attentionLabel(spec)}></span>
                {/if}
                {#if specBadge(source, spec)}<span class="apispec-sidebar-meta apispec-sidebar-version">{specBadge(source, spec)}</span>{/if}
              </button>
            {/each}
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</section>
