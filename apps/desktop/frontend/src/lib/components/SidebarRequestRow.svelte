<script lang="ts">
  import MatchText from './MatchText.svelte';
  import { selectName } from '../selectName';
  import type { DropPlacement } from '../collections';
  import { NAME_MAX_LENGTH } from '../constants';
  import { fileManagerLabel, requestKindFor, requestSupportsCurl } from '../utils';
  import RequestTypeBadge from './RequestTypeBadge.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import { floatingMenu } from '../floatingMenu';
  import type { SavedRequest, WorkspaceDiagnostic } from '../types/models';
  import type { TopView } from '../stores/ui';
  import type { RequestBatchActions } from '../sidebarSelection';

  let {
    req,
    depth,
    menuKey,
    activeRequestId,
    topView,
    openRequestMenuId,
    requestTabLabel,
    filter = '',
    switchRequest,
    toggleRequestMenu,
    renameRequest,
    duplicateRequest,
    duplicateRequestAs = () => {},
    copyRequestCurl,
    openRequestToSide,
    revealInFileManager,
    createLoadTestFromRequest,
    toggleRequestPinned,
    deleteRequest,
    openWorkspaceDiagnostic,
    starred = false,
    disabled = false,
    dragEnabled = false,
    dragging = false,
    selected = false,
    batch,
    onrowclick,
    onrowmenu,
    hovered,
    dropPlacement,
    ondragstart,
    ondragover,
    ondragleave,
    ondrop,
    ondragend,
  }: {
    req: SavedRequest;
    depth: number;
    menuKey: string;
    activeRequestId: string;
    topView: TopView;
    openRequestMenuId: string;
    requestTabLabel: (request: SavedRequest) => string;
    filter?: string;
    switchRequest: (id: string) => void;
    toggleRequestMenu: (id: string, event: MouseEvent) => void;
    renameRequest: (id: string, name?: string) => void | Promise<void>;
    duplicateRequest: (id: string) => void;
    duplicateRequestAs?: (id: string) => void;
    copyRequestCurl: (id: string) => void;
    openRequestToSide: (id: string) => void;
    revealInFileManager?: (kind: 'request' | 'collection', id: string) => void;
    createLoadTestFromRequest?: (id: string) => void;
    toggleRequestPinned: (id: string) => void;
    deleteRequest: (id: string) => void;
    openWorkspaceDiagnostic: (diagnostics: WorkspaceDiagnostic[]) => void;
    starred?: boolean;
    disabled?: boolean;
    dragEnabled?: boolean;
    dragging?: boolean;
    selected?: boolean;
    batch?: RequestBatchActions;
    onrowclick?: (event: MouseEvent) => boolean;
    onrowmenu?: (event: MouseEvent) => void;
    hovered?: boolean;
    dropPlacement?: DropPlacement;
    ondragstart?: (event: DragEvent) => void;
    ondragover?: (event: DragEvent) => void;
    ondragleave?: (event: DragEvent) => void;
    ondrop?: (event: DragEvent) => void;
    ondragend?: (event: DragEvent) => void;
  } = $props();

  let editingRequestName = $state('');
  let editingRequestInput = $state<HTMLInputElement | undefined>();
  let editingRequest = $state(false);

  const canDrag = $derived(dragEnabled && !disabled && !req.isDraft && !req.isInvalid && !editingRequest);

  $effect(() => {
    if (!editingRequest || !editingRequestInput) return;
    editingRequestInput.focus();
    selectName(editingRequestInput);
  });

  function startRequestInlineRename(event: MouseEvent) {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    editingRequestName = requestTabLabel(req);
    editingRequest = true;
  }

  function cancelRequestInlineRename() {
    editingRequest = false;
    editingRequestName = '';
    editingRequestInput = undefined;
  }

  async function commitRequestInlineRename() {
    const name = editingRequestName.trim();
    const id = req.id;
    const currentName = requestTabLabel(req);
    cancelRequestInlineRename();
    if (!name || name === currentName) return;
    await renameRequest(id, name);
  }

  function onRequestNameKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitRequestInlineRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelRequestInlineRename();
    }
  }

  function onRowClick(event: MouseEvent) {
    if (onrowclick?.(event)) return;
    switchRequest(req.id);
  }

  function openRowMenu(event: MouseEvent) {
    if (onrowmenu) onrowmenu(event);
    else toggleRequestMenu(menuKey, event);
  }

  function openDiagnostics(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    openWorkspaceDiagnostic(req.workspaceDiagnostics ?? []);
  }
</script>

<div
  class="collection-request-wrap"
  class:dragging
  class:selected
  data-selected={selected ? 'true' : undefined}
  class:hovered={hovered === true}
  class:hover-managed={hovered !== undefined}
  data-sidebar-hover-key={menuKey}
  role="listitem"
  draggable={canDrag}
  {ondragstart}
  {ondragover}
  {ondragleave}
  {ondrop}
  {ondragend}
  class:in-folder={depth >= 0}
  class:active={req.id === activeRequestId && topView === 'request'}
  class:editing={editingRequest}
  class:has-diagnostic={Boolean(req.workspaceDiagnostics?.length)}
  style={depth >= 0 ? `--tree-depth: ${depth}` : ''}
>
  {#if canDrag}
    <span class="request-drag-handle" aria-hidden="true">
      <svg width="0.625rem" height="0.875rem" viewBox="0 0 10 14" fill="currentColor">
        <circle cx="3" cy="3" r="1"/><circle cx="7" cy="3" r="1"/>
        <circle cx="3" cy="7" r="1"/><circle cx="7" cy="7" r="1"/>
        <circle cx="3" cy="11" r="1"/><circle cx="7" cy="11" r="1"/>
      </svg>
    </span>
  {/if}
  {#if dropPlacement}
    <span class="request-drop-line {dropPlacement}" aria-hidden="true"></span>
  {/if}
  {#if editingRequest}
    <div class="collection-request collection-request-editor">
      <RequestTypeBadge request={req} invalid={req.isInvalid} />
      <input
        class="sidebar-request-title-input"
        maxlength={NAME_MAX_LENGTH}
        bind:this={editingRequestInput}
        bind:value={editingRequestName}
        aria-label="Sidebar request name"
        spellcheck="false"
        onblur={commitRequestInlineRename}
        onkeydown={onRequestNameKeydown}
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
      />
    </div>
  {:else}
    <button class="collection-request" type="button" onclick={onRowClick} ondblclick={startRequestInlineRename} oncontextmenu={(event) => { if (disabled || req.isInvalid) return; event.preventDefault(); openRowMenu(event); }} disabled={disabled}>
      <RequestTypeBadge request={req} invalid={req.isInvalid} />
      <span class="collection-title"><MatchText text={requestTabLabel(req)} query={filter} /></span>
    </button>
  {/if}
  {#if req.workspaceDiagnostics?.length}
    <button
      class="workspace-diagnostic-chip request-diagnostic-chip"
      type="button"
      aria-label="Request YAML error"
      onclick={openDiagnostics}
    >!</button>
  {/if}
  {#if !req.isDraft && !req.isInvalid}
    <button
      class="btn btn-ghost btn-icon btn-sm request-star-btn"
      class:active={starred}
      type="button"
      onclick={(event) => { event.stopPropagation(); toggleRequestPinned(req.id); }}
      aria-label={starred ? 'Unstar request' : 'Star request'}
      disabled={disabled}
    >★</button>
  {/if}
  {#if !req.isInvalid}
    <button class="btn btn-ghost btn-icon btn-sm request-menu-btn" type="button" onclick={openRowMenu} aria-label="Request menu" disabled={disabled}>•••</button>
  {/if}
  {#if !req.isInvalid && openRequestMenuId === menuKey && batch}
    <div class="menu request-menu request-batch-menu" use:floatingMenu>
      <div class="menu-label">{batch.count} requests</div>
      <button class="menu-item" type="button" onclick={batch.duplicate} disabled={disabled}><MenuIcon name="duplicate" />Duplicate {batch.count}</button>
      {#if batch.canStar}<button class="menu-item" type="button" onclick={batch.star} disabled={disabled}><MenuIcon name="star" />{batch.allStarred ? 'Unstar' : 'Star'} {batch.count}</button>{/if}
      {#if createLoadTestFromRequest && batch.canLoadTest}<button class="menu-item" type="button" onclick={batch.loadTest} disabled={disabled}><MenuIcon name="load" />Load test selected</button>{/if}
      <div class="menu-separator" role="separator"></div>
      <button class="menu-item danger" type="button" onclick={batch.remove} disabled={disabled}><MenuIcon name="trash" />Delete {batch.count}</button>
    </div>
  {:else if !req.isInvalid && openRequestMenuId === menuKey}
    <div class="menu request-menu" use:floatingMenu>
      <button class="menu-item" type="button" onclick={() => openRequestToSide(req.id)} disabled={disabled || req.id === activeRequestId}><MenuIcon name="split" />Open to the side</button>
      <button class="menu-item" type="button" onclick={() => renameRequest(req.id)} disabled={disabled}><MenuIcon name="rename" />Rename</button>
      <button class="menu-item" type="button" onclick={() => duplicateRequest(req.id)} disabled={disabled}><MenuIcon name="duplicate" />Duplicate</button>
      {#if requestKindFor(req) === 'http'}<button class="menu-item" type="button" onclick={() => duplicateRequestAs(req.id)} disabled={disabled}><MenuIcon name="duplicate" />Duplicate as…</button>{/if}
      {#if !req.isDraft}<button class="menu-item" type="button" onclick={() => toggleRequestPinned(req.id)} disabled={disabled}><MenuIcon name="star" />{starred ? 'Unstar' : 'Star'}</button>{/if}
      {#if requestSupportsCurl(req)}<button class="menu-item" type="button" onclick={() => copyRequestCurl(req.id)} disabled={disabled}><MenuIcon name="copy" />Copy as cURL</button>{/if}
      {#if createLoadTestFromRequest && !req.isDraft && req.collectionId && (!req.requestType || req.requestType === 'http' || req.requestType === 'graphql')}<button class="menu-item" type="button" onclick={() => createLoadTestFromRequest(req.id)} disabled={disabled}><MenuIcon name="load" />Load test this request</button>{/if}
      {#if revealInFileManager && fileManagerLabel() && !req.isDraft}<button class="menu-item" type="button" onclick={() => revealInFileManager('request', req.id)}><MenuIcon name="open" />{fileManagerLabel()}</button>{/if}
      <div class="menu-separator" role="separator"></div>
      <button class="menu-item danger" type="button" onclick={() => deleteRequest(req.id)} disabled={disabled}><MenuIcon name="trash" />Delete</button>
    </div>
  {/if}
</div>
