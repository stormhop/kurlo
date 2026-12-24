<script lang="ts">
  import { sidebarSections } from '../sidebarSections.svelte';
  import { tick, untrack } from 'svelte';
  import { vm } from '../stores/app.svelte';
  import type { PostmanReport, PostmanReportView, PostmanTarget } from '../postmanReport';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import Chevron from './Chevron.svelte';

  let { report }: { report: PostmanReport } = $props();
  let view = $state<PostmanReportView>({
    tab: untrack(() => report.issues.length || !report.saved ? 'issues' : 'imported'),
    selected: 0, filter: '', collapsed: null,
  });
  const workspaceCollections = $derived(new Map(vm.collections.filter(c => c.workspaceId === report.workspaceId).map(c => [c.id, c])));
  const workspaceEnvironments = $derived(new Set(vm.activeWorkspaceEnvironments.map(env => env.id)));

  function available(target: PostmanTarget): boolean {
    if (report.workspaceId !== vm.activeWorkspaceId) return false;
    if (target.kind === 'globals' || target.kind === 'activeEnvironment') return true;
    if (target.kind === 'environment') return workspaceEnvironments.has(target.id);
    if (target.kind === 'request') {
      const request = vm.requestsById.get(target.id);
      return Boolean(request && workspaceCollections.has(request.collectionId));
    }
    const collection = workspaceCollections.get(target.id);
    if (!collection) return false;
    if (target.kind === 'collection') return true;
    return Boolean(collection.folderPaths?.some(path => vm.folderPathEquals(path, target.folderPath)));
  }

  function close() {
    vm.postmanReportOpen = '';
    vm.postmanTarget = null;
  }

  async function navigate(target: PostmanTarget) {
    if (!available(target)) return;
    close();
    await tick();
    if (vm.lastPostmanReport !== report || !available(target)) return;
    if (target.kind === 'request') {
      vm.sidebarView = 'collections';
      sidebarSections.open('collections');
      const current = vm.activeRequestId === target.id && vm.topView === 'request';
      await vm.switchRequest(target.id);
      if (vm.activeRequestId !== target.id || vm.lastPostmanReport !== report) return;
      if (current) vm.revealRequestInSidebar(target.id);
      if (target.section) await vm.requestFiles.select(target.section === 'variables' ? 'vars' : target.section);
      if (target.phase) vm.scriptTab = target.phase;
    } else if (target.kind === 'globals') {
      vm.sidebarView = 'environments';
      vm.openGlobals();
    } else if (target.kind === 'environment' || target.kind === 'activeEnvironment') {
      const id = target.kind === 'environment' ? target.id : vm.activeEnvironment?.id;
      if (id) {
        vm.environmentView = 'single';
        await vm.openEnvironment(id);
      } else {
        vm.showSidebarView('environments');
      }
    } else {
      if (target.kind === 'folder') await vm.openFolderSettings(target.id, target.folderPath ?? []);
      else await vm.openCollectionSettings(target.id);
      if (vm.activeCollectionSettingsId !== target.id || vm.lastPostmanReport !== report) return;
      if (target.section === 'auth') vm.collectionSettingsTab = 'auth';
      if (target.section === 'variables') vm.collectionSettingsTab = 'vars';
      if (target.phase) vm.collectionSettingsTab = target.phase === 'tests' ? 'tests' : 'script';
    }
    if (vm.lastPostmanReport === report) {
      vm.postmanTarget = target.kind === 'activeEnvironment' ? { ...target, id: vm.activeEnvironmentId } : target;
    }
  }
</script>

{#if vm.postmanReportOpen === report.workspaceId}
  {#await import('./PostmanReport.svelte') then loaded}
    <loaded.default {report} bind:view {available} {navigate} {close} />
  {/await}
{:else if vm.postmanTarget}
  <div class="postman-back">
    <button class="btn btn-ghost btn-sm" type="button" onclick={vm.showPostmanReport}><Chevron direction="left" />Back to report</button>
    <span>{report.label} · Postman import</span>
    {#if vm.postmanTarget.variable}
      <span>Check <code>{vm.postmanTarget.variable}</code>{vm.postmanTarget.kind === 'activeEnvironment' ? ' and link it to a secret provider if needed.' : ''}</span>
    {/if}
    <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label="Dismiss report shortcut" onclick={close}><AddCloseIcon /></button>
  </div>
{/if}

<style>
  .postman-back {
    display: flex;
    align-items: center;
    flex: none;
    gap: var(--space-3);
    padding: var(--space-1) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--text-label);
    color: var(--text-2);
  }
  .postman-back span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .postman-back .btn:first-child { color: var(--accent-text); }
  .postman-back .btn:last-child { margin-left: auto; }
</style>
