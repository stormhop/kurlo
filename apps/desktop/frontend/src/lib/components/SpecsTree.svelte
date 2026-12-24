<script lang="ts">
  import { vm } from '../stores/app.svelte';
  import Chevron from './Chevron.svelte';
  import MatchText from './MatchText.svelte';
  import { fixedPopover } from '../fixedPopover';
  import { floatingMenu } from '../floatingMenu';
  import { addFileDropZone } from '../fileDrop';
  import { specsTree } from '../specsTree.svelte';
  import { clipboardCopy } from '../utils';
  import GitIcon from './GitIcon.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import { API_SPEC_KIND_LABELS, apiSpecVersionText, apiSpecKindOf, apiSpecAttention, apiSpecFollow, apiSpecGroupAttention, apiSpecNameHints, apiSpecSourceAddress, apiSpecSourceKind, apiSpecSourceLabel, filterApiSpecs } from '../apiSpecs';
  import { virtualizeRows } from '../sidebarVirtual';
  import { uiScale } from '../uiScale';
  import type { ApiSpec, ApiSpecSource } from '../types/models';

  let { workspaceBlocked = false, filter = '', scrollTop, viewportHeight, overscan, showCollection }: {
    workspaceBlocked?: boolean;
    filter?: string;
    scrollTop: number;
    viewportHeight: number;
    overscan: number;
    showCollection: (collectionId: string) => void | Promise<void>;
  } = $props();

  type SpecsRow = { key: string; height: number; source: ApiSpecSource; spec?: ApiSpec };

  const TIP_DELAY_MS = 600;
  const ROW_HEIGHT = 28;
  const allApiSpecs = $derived(vm.workspaceApiSpecs());
  const filtering = $derived(Boolean(filter.trim()));
  const apiSpecs = $derived(filterApiSpecs(allApiSpecs, filter));
  const view = $derived(vm.topView === 'apispec' ? vm.apiSpecView : null);

  let listEl = $state<HTMLElement>();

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
    if (!source.git || apiSpecFollow(source) === 'branch') return apiSpecVersionText(spec, status.version);
    return apiSpecVersionText(spec, spec.version || status.version);
  }

  function specAttention(spec: ApiSpec) {
    return apiSpecAttention(vm.apiSpecStatusOf(spec.id));
  }

  function attentionLabel(spec: ApiSpec) {
    const status = vm.apiSpecStatusOf(spec.id);
    if (status.state === 'error') return status.message;
    return [
      status.newer ? `version ${apiSpecVersionText(spec, status.newer)} is available` : '',
      status.silent ? `the contract of ${status.silent} changed, the version did not` : '',
    ].filter(Boolean).join('; ');
  }

  function kindLabel(spec: ApiSpec) {
    return spec.kind === 'proto' && vm.apiSpecStatusOf(spec.id).operations === 0 ? 'PROTO' : API_SPEC_KIND_LABELS[apiSpecKindOf(spec.kind)];
  }

  function isService(spec: ApiSpec) {
    return spec.kind === 'proto' && /^[\w.]+\.[A-Z]\w*$/.test(spec.name);
  }

  function shortName(spec: ApiSpec) {
    return isService(spec) ? spec.name.slice(spec.name.lastIndexOf('.') + 1) : spec.name;
  }

  function packageName(spec: ApiSpec) {
    return isService(spec) ? spec.name.slice(0, spec.name.lastIndexOf('.')) : '';
  }

  function openMenu(key: string, event: MouseEvent) {
    event.preventDefault();
    if (!workspaceBlocked) vm.toggleSpecMenu(key, event);
  }

  function run(action: () => unknown) {
    vm.closeFloatingMenus();
    void action();
  }

  const rows = $derived.by(() => (apiSpecs?.sources ?? []).flatMap((source): SpecsRow[] => {
    const specs = !filtering && specsTree.collapsed.has(source.id) ? [] : specsOf(source.id).map(spec => ({ key: `spec:${spec.id}`, height: ROW_HEIGHT, source, spec }));
    return filtering ? specs : [{ key: `source:${source.id}`, height: ROW_HEIGHT, source }, ...specs];
  }));
  const visible = $derived(virtualizeRows(rows, scrollTop, viewportHeight, overscan, ROW_HEIGHT * $uiScale, undefined, $uiScale));

  export function specOffset(specId: string) {
    const spec = vm.apiSpecById(specId);
    if (!spec) return null;
    if (specsTree.collapsed.has(spec.source)) specsTree.set([spec.source], false);
    const index = rows.findIndex(row => row.spec?.id === specId);
    return index < 0 ? null : { top: index * ROW_HEIGHT * $uiScale, height: ROW_HEIGHT * $uiScale };
  }

  $effect(() => {
    const element = listEl;
    if (!element || workspaceBlocked) return;
    return addFileDropZone(element, paths => { void vm.dropFilesOnApiSpecs(paths); });
  });
</script>

{#snippet sourceRow(source: ApiSpecSource, specs: ApiSpec[])}
  {@const collapsed = specsTree.collapsed.has(source.id)}
  {@const attention = apiSpecGroupAttention(specs.map(specAttention))}
  {@const sourceKey = `source:${source.id}`}
  <div class="apispec-sidebar-line" class:active={view?.kind === 'source' && view.sourceId === source.id} class:menu-open={vm.openSpecMenuKey === sourceKey} oncontextmenu={event => openMenu(sourceKey, event)} role="listitem">
    <button class="collection-collapse" type="button" aria-expanded={!collapsed} aria-label={collapsed ? `Show specs of ${apiSpecSourceLabel(source)}` : `Hide specs of ${apiSpecSourceLabel(source)}`} onclick={() => specsTree.set([source.id], !collapsed)}>
      <Chevron {collapsed} />
    </button>
    <button class="apispec-sidebar-row apispec-sidebar-source" type="button" use:fixedPopover={{ delay: TIP_DELAY_MS }} onclick={() => vm.openApiSpecSource(source.id)}>
      {#if source.git}<GitIcon name="branch" size={13} />{:else}<MenuIcon name={source.url ? 'link' : 'docs'} />{/if}
      <span class="apispec-sidebar-name">{apiSpecSourceLabel(source)}</span>
      {#if collapsed && attention}<span class="apispec-sidebar-dot" data-kind={attention} role="img" aria-label="Some specs of this source need attention"></span>{/if}
      <span class="apispec-sidebar-meta">{collapsed ? `${specs.length} spec${specs.length === 1 ? '' : 's'}` : sourceMeta(source)}</span>
      <span class="resp-info-popover apispec-path-tip" role="tooltip" aria-hidden="true">
        <span class="apispec-tip-name">{apiSpecSourceLabel(source)}</span>
        <span class="apispec-tip-path">{apiSpecSourceAddress(source)}</span>
      </span>
    </button>
    <button class="btn btn-ghost btn-icon btn-sm collection-menu-btn" type="button" aria-label="Source menu" onclick={event => openMenu(sourceKey, event)} disabled={workspaceBlocked}>•••</button>
    {#if vm.openSpecMenuKey === sourceKey}
      <div class="menu request-menu" use:floatingMenu>
        <button class="menu-item" type="button" onclick={() => run(() => vm.openApiSpecSource(source.id))}><MenuIcon name="open" />Open source</button>
        {#if source.git}<button class="menu-item" type="button" onclick={() => run(() => vm.openAddApiSpecs(source.id))}><MenuIcon name="docs" />Add spec…</button>{/if}
        <button class="menu-item" type="button" onclick={() => run(() => vm.checkApiSpecSource(source.id, { fetch: true }))}><MenuIcon name="refresh" />{source.git ? 'Fetch now' : 'Check now'}</button>
        <div class="menu-separator" role="separator"></div>
        <button class="menu-item danger" type="button" onclick={() => run(() => vm.removeApiSpecSource(source.id))}><MenuIcon name="trash" />Remove source</button>
      </div>
    {/if}
  </div>
{/snippet}

{#snippet specRow(source: ApiSpecSource, spec: ApiSpec)}
  {@const status = vm.apiSpecStatusOf(spec.id)}
  {@const linked = vm.collectionsForApiSpec(spec.id)}
  {@const specKey = `spec:${spec.id}`}
  <div class="apispec-sidebar-line" class:flat={filtering} class:active={view?.kind === 'reference' && view.specId === spec.id} class:menu-open={vm.openSpecMenuKey === specKey} data-spec-id={spec.id} oncontextmenu={event => openMenu(specKey, event)} role="listitem">
    <button class="apispec-sidebar-row apispec-sidebar-spec" type="button" use:fixedPopover={{ delay: TIP_DELAY_MS }} onclick={() => vm.openApiReference({ specId: spec.id })}>
      <span class="apispec-sidebar-kind" aria-hidden="true">{kindLabel(spec)}</span>
      <span class="apispec-sidebar-name apispec-sidebar-titled"><span class="apispec-sidebar-title"><MatchText text={shortName(spec)} query={filter} /></span>{#if nameHints[spec.id] || packageName(spec)}<span class="apispec-sidebar-hint" aria-hidden="true">{nameHints[spec.id] || packageName(spec)}</span>{/if}</span>
      {#if spec.path}<span class="sr-only">{` ${spec.path}`}</span>{/if}
      <span class="resp-info-popover apispec-path-tip" role="tooltip" aria-hidden="true">
        <span class="apispec-tip-name">{spec.name}</span>
        {#if spec.path}<span class="apispec-tip-path">{spec.path}</span>{/if}
        {#if specAttention(spec)}<span class="apispec-tip-note" data-kind={specAttention(spec)}>{attentionLabel(spec)}</span>{/if}
      </span>
      {#if specAttention(spec)}
        <span class="apispec-sidebar-dot" data-kind={specAttention(spec)} role="img" aria-label={`${spec.name}: ${attentionLabel(spec)}`}></span>
      {/if}
      <span class="apispec-sidebar-meta apispec-sidebar-version">{specBadge(source, spec)}</span>
    </button>
    {#if linked.length}
      <button class="btn btn-ghost btn-icon btn-sm sidebar-link-btn" type="button" aria-label={`Show the collection of ${spec.name}`} onclick={() => showCollection(linked[0].id)} disabled={workspaceBlocked}><MenuIcon name="collection" /></button>
    {/if}
    <button class="btn btn-ghost btn-icon btn-sm collection-menu-btn" type="button" aria-label="Spec menu" onclick={event => openMenu(specKey, event)} disabled={workspaceBlocked}>•••</button>
    {#if vm.openSpecMenuKey === specKey}
      <div class="menu request-menu" use:floatingMenu>
        <button class="menu-item" type="button" onclick={() => run(() => vm.openApiReference({ specId: spec.id }))}><MenuIcon name="docs" />Open reference</button>
        {#if status.newer}<button class="menu-item" type="button" onclick={() => run(() => vm.reviewApiSpecVersion(spec.id, status.newer))}><MenuIcon name="refresh" />Review {apiSpecVersionText(spec, status.newer)}</button>{/if}
        {#each linked as collection (collection.id)}
          <button class="menu-item" type="button" onclick={() => run(() => showCollection(collection.id))}><MenuIcon name="collection" />{linked.length === 1 ? 'Show collection' : `Show ${collection.name}`}</button>
        {:else}
          {#if status.callable}<button class="menu-item" type="button" onclick={() => run(() => vm.createCollectionFromApiSpec(spec.id))}><MenuIcon name="collection-add" />Create collection</button>{/if}
        {/each}
        <button class="menu-item" type="button" onclick={() => run(() => clipboardCopy(spec.path || apiSpecSourceAddress(source)))}><MenuIcon name="copy" />Copy path</button>
        <div class="menu-separator" role="separator"></div>
        <button class="menu-item danger" type="button" onclick={() => run(() => vm.removeApiSpec(spec.id))}><MenuIcon name="trash" />Remove spec</button>
      </div>
    {/if}
  </div>
{/snippet}

<div class="apispec-sidebar" role="list" aria-label="Specs" bind:this={listEl} style={`--wails-drop-target: drop; min-height: ${visible.totalHeight}px`}>
  <div class="sidebar-virtual-spacer" style={`height: ${visible.before}px`}></div>
  {#each visible.rows as row (row.key)}
    {#if row.spec}
      {@render specRow(row.source, row.spec)}
    {:else}
      {@render sourceRow(row.source, specsOf(row.source.id))}
    {/if}
  {/each}
  <div class="sidebar-virtual-spacer" style={`height: ${visible.after}px`}></div>
</div>
