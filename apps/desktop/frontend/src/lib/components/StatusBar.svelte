<script lang="ts">
  import { tick } from 'svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import { agentNavigation, toggleAgentDetails } from '../stores/agent.svelte';
  import { kurloChangedFiles } from '../gitFiles';
  import { vm } from '../stores/app.svelte';
  import { KURLO_UPDATES_URL, openExternalURL } from '../externalLinks';
  import { KURLO_REPO_URL } from '../starPrompt';
  import type { GitWorkspaceStatus } from '../backend';
  import type { TopView } from '../stores/ui';
  import SecretAttention from './SecretAttention.svelte';
  import {
    DARK_THEME_VARIANTS,
    LIGHT_THEME_VARIANTS,
    type AppTheme,
    type AppThemeMode,
    type ResolvedAppTheme,
    type ThemeVariantId,
  } from '../theme';

  let {
    sidebarHidden,
    responseOnRight = false,
    responseRightTooNarrow = false,
    topView,
    gitStatus,
    appVersion = '',
    appTheme,
    resolvedAppTheme,
    setThemeMode,
    setThemeVariant,
    onOpenGit,
    onOpenAbout,
    onToggleSidebar,
  }: {
    sidebarHidden: boolean;
    responseOnRight?: boolean;
    responseRightTooNarrow?: boolean;
    topView: TopView;
    gitStatus: GitWorkspaceStatus;
    appVersion?: string;
    appTheme: AppTheme;
    resolvedAppTheme: ResolvedAppTheme;
    setThemeMode: (mode: AppThemeMode) => void;
    setThemeVariant: (id: ThemeVariantId) => void;
    onOpenGit: () => void;
    onOpenAbout?: () => void;
    onToggleSidebar: () => void;
  } = $props();

  let themeMenuOpen = $state(false);
  let themeButton: HTMLButtonElement | undefined;

  export async function toggleThemeMenu() {
    themeMenuOpen = !themeMenuOpen;
    await tick();
    if (themeMenuOpen) themeButton?.parentElement?.querySelector<HTMLElement>('.theme-menu-mode.active')?.focus();
    else themeButton?.focus();
  }

  function onDocumentKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.key !== 'Escape' || !themeMenuOpen) return;
    event.preventDefault();
    event.stopPropagation();
    themeMenuOpen = false;
    themeButton?.focus();
  }
  const THEME_MODE_OPTIONS: { value: AppThemeMode; label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System' },
  ];
  let themeVariantList = $derived(resolvedAppTheme === 'light' ? LIGHT_THEME_VARIANTS : DARK_THEME_VARIANTS);
  let activeVariantId = $derived(resolvedAppTheme === 'light' ? appTheme.light : appTheme.dark);

  function starKurlo() {
    openExternalURL(KURLO_REPO_URL);
    vm.closeStarPrompt();
  }

  function branchNameOnly(value: string) {
    const branch = (value || '').trim();
    if (!branch) return '';
    const trackingIndex = branch.indexOf('...');
    const withoutTracking = trackingIndex >= 0 ? branch.slice(0, trackingIndex) : branch;
    const bracketIndex = withoutTracking.indexOf(' [');
    return (bracketIndex >= 0 ? withoutTracking.slice(0, bracketIndex) : withoutTracking).trim();
  }

  function rawBranchHasGoneUpstream(value: string) {
    return /\[\s*gone\s*\]/.test(value || '');
  }

  let changeCount = $derived(kurloChangedFiles(gitStatus).length);
  let branchLabel = $derived(branchNameOnly(gitStatus.branch) || (gitStatus.isRepo ? 'HEAD' : 'Local'));
  let upstreamGone = $derived(Boolean(gitStatus.upstreamGone || rawBranchHasGoneUpstream(gitStatus.branch)));
  let workspaceMissing = $derived(!gitStatus.isRepo && Boolean(gitStatus.missingRoot));
  let storageMode = $derived(gitStatus.isRepo ? 'Git' : (workspaceMissing ? 'Missing' : 'Local'));
  let storageLabel = $derived(gitStatus.isRepo ? branchLabel : (workspaceMissing ? 'Missing folder' : 'Local storage'));
</script>

<svelte:document onkeydown={onDocumentKeydown} />

<div class="status-bar">
  <div class="status-bar-left">
    <button
      class="btn btn-ghost btn-xs storage-status-btn"
      class:active={topView === 'git'}
      class:git={gitStatus.isRepo}
      class:missing={workspaceMissing}
      type="button"
      onclick={onOpenGit}
      data-shortcut="go-git" aria-label="Open Git and storage status"
    >
      {#if gitStatus.isRepo}
        <svg class="storage-branch-icon" width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="4.5" cy="3.5" r="1.6" stroke="currentColor" stroke-width="1.3"/>
          <circle cx="4.5" cy="12.5" r="1.6" stroke="currentColor" stroke-width="1.3"/>
          <circle cx="11.5" cy="5" r="1.6" stroke="currentColor" stroke-width="1.3"/>
          <path d="M4.5 5.1v5.8M11.5 6.6c0 3-4.5 2.4-6.6 4.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg>
      {:else}
        <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2.5 4.2h4l1.3 1.3h5.7v6.3a1.2 1.2 0 01-1.2 1.2H3.7a1.2 1.2 0 01-1.2-1.2V4.2z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
        </svg>
      {/if}
      <span class="storage-status-line">
      <span class="storage-status-main">{storageLabel}</span>
      {#if gitStatus.isRepo}
        {#if gitStatus.operation}
          <span class="storage-flag warn">{gitStatus.operation}</span>
        {/if}
        {#if upstreamGone}
          <span class="storage-flag warn">gone</span>
        {/if}
        {#if gitStatus.ahead > 0 || gitStatus.behind > 0}
          <span class="storage-sync">
            {#if gitStatus.ahead > 0}<span aria-hidden="true">↑{gitStatus.ahead}</span>{/if}
            {#if gitStatus.behind > 0}<span aria-hidden="true">↓{gitStatus.behind}</span>{/if}
            <span class="sr-only">{[gitStatus.ahead ? `${gitStatus.ahead} commit${gitStatus.ahead === 1 ? '' : 's'} to push` : '', gitStatus.behind ? `${gitStatus.behind} to pull` : ''].filter(Boolean).join(' · ')}</span>
          </span>
        {/if}
        {#if changeCount > 0}
          <span class="storage-change-count"><span class="storage-change-dot" aria-hidden="true"></span>{changeCount} changed</span>
        {:else}
          <span class="storage-clean" aria-label="No changes">
            <svg width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8.5l3 3 7-7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </span>
        {/if}
      {:else}
        <span class="storage-status-mode">{storageMode}</span>
      {/if}
      </span>
    </button>
    <SecretAttention />
  </div>
  <div class="status-bar-right">
    <button
      class="btn btn-ghost btn-xs status-search-btn"
      type="button"
      onclick={() => vm.openGlobalSearch()}
      disabled={vm.workspaceBlocked}
      data-shortcut="search" aria-label="Search requests, chats and commands"
    >
      <svg width="0.875rem" height="0.875rem" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="7.5" stroke="currentColor" stroke-width="2"/>
        <path d="m16.5 16.5 4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <span class="status-search-label">Search</span>
    </button>
    {#if vm.starPromptVisible}
      <span class="star-prompt">
        <button class="btn btn-ghost btn-xs star-prompt-btn" type="button" onclick={starKurlo}>
          <svg width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 1.6l1.95 3.95 4.35.63-3.15 3.07.74 4.33L8 11.53l-3.89 2.05.74-4.33L1.7 6.18l4.35-.63L8 1.6z" fill="currentColor"/>
          </svg>
          <span>Star on GitHub</span>
        </button>
        <button class="btn btn-ghost btn-icon btn-xs star-prompt-close" type="button" onclick={() => vm.closeStarPrompt()} aria-label="Hide the GitHub star prompt">
          <AddCloseIcon />
        </button>
      </span>
    {/if}
    <button
      class="btn btn-ghost btn-icon btn-xs layout-btn github-link-btn"
      type="button"
      onclick={() => openExternalURL(KURLO_UPDATES_URL)}
      data-shortcut="open-updates" aria-label="Open Kurlo updates on GitHub"
    >
      <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M8 .9a7.1 7.1 0 00-2.25 13.84c.36.07.49-.16.49-.35v-1.25c-2 .43-2.42-.86-2.42-.86-.33-.82-.79-1.04-.79-1.04-.64-.44.05-.43.05-.43.71.05 1.09.73 1.09.73.63 1.08 1.65.77 2.05.59.06-.46.25-.77.45-.95-1.6-.18-3.28-.8-3.28-3.55 0-.78.28-1.42.73-1.92-.07-.18-.32-.91.07-1.9 0 0 .6-.19 1.96.73A6.8 6.8 0 018 4.3c.61 0 1.22.08 1.79.24 1.36-.92 1.95-.73 1.95-.73.39.99.14 1.72.07 1.9.46.5.73 1.14.73 1.92 0 2.76-1.68 3.36-3.28 3.54.26.22.49.66.49 1.34v1.88c0 .19.13.42.5.35A7.1 7.1 0 008 .9z"/>
      </svg>
    </button>
    <button class="btn btn-ghost btn-icon btn-xs layout-btn" class:active={vm.perfDockOpen} type="button" data-shortcut="toggle-performance-dock" aria-label="Toggle performance dock" aria-pressed={vm.perfDockOpen} onclick={() => void vm.togglePerformanceDock()}>
      <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 12a6 6 0 1112 0M8 9l3-4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="8" cy="10" r="1.2" fill="currentColor"/></svg>
    </button>
    <div class="theme-switcher">
      {#if themeMenuOpen}
        <button class="theme-menu-scrim" type="button" aria-label="Close theme menu" onclick={() => (themeMenuOpen = false)}></button>
        <div class="theme-menu" role="menu" aria-label="Appearance">
          <div class="theme-menu-modes">
            {#each THEME_MODE_OPTIONS as option, eachIndex (eachIndex)}
              <button
                class="theme-menu-mode"
                class:active={appTheme.mode === option.value}
                type="button"
                role="menuitemradio"
                aria-checked={appTheme.mode === option.value}
                onclick={() => setThemeMode(option.value)}
              >
                {option.label}
              </button>
            {/each}
          </div>
          <div class="theme-menu-list">
            {#each themeVariantList as variant, eachIndex (eachIndex)}
              <button
                class="theme-menu-item"
                class:active={activeVariantId === variant.id}
                type="button"
                role="menuitemradio"
                aria-checked={activeVariantId === variant.id}
                onclick={() => setThemeVariant(variant.id)}
              >
                <span class="theme-menu-swatch" style={`background:${variant.preview.accent}`}></span>
                <span class="theme-menu-name">{variant.name}</span>
                {#if activeVariantId === variant.id}
                  <svg class="theme-menu-check" width="0.75rem" height="0.75rem" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M2.5 6.3l2.4 2.4 4.6-4.9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                {/if}
              </button>
            {/each}
          </div>
        </div>
      {/if}
      <button
        bind:this={themeButton}
        class="btn btn-ghost btn-icon btn-xs layout-btn"
        class:active={themeMenuOpen}
        type="button"
        onclick={() => (themeMenuOpen = !themeMenuOpen)}
        data-shortcut="choose-theme" aria-label="Switch theme"
        aria-haspopup="menu"
        aria-expanded={themeMenuOpen}
      >
        <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 1.5a6.5 6.5 0 100 13 1.6 1.6 0 001.2-2.7 1.4 1.4 0 011-2.3h1A3.3 3.3 0 0014.5 6 6.6 6.6 0 008 1.5z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
          <circle cx="5.3" cy="6.2" r="0.9" fill="currentColor"/>
          <circle cx="8" cy="4.6" r="0.9" fill="currentColor"/>
          <circle cx="10.8" cy="6.2" r="0.9" fill="currentColor"/>
        </svg>
      </button>
    </div>
    {#if appVersion}
      <button
        class="version-pill"
        type="button"
        onclick={() => onOpenAbout?.()}
        aria-label={`Kurlo version ${appVersion} — click to open About`}
      >
        v{appVersion}
      </button>
    {/if}
    <button
      class="btn btn-ghost btn-icon btn-xs layout-btn"
      class:active={!sidebarHidden}
      type="button"
      onclick={onToggleSidebar}
      data-shortcut="toggle-left-sidebar" aria-label="Toggle sidebar"
    >
      <svg width="0.875rem" height="0.875rem" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="12" height="12" rx="2" stroke="currentColor" stroke-width="1.2"/>
        <line x1="5" y1="1" x2="5" y2="13" stroke="currentColor" stroke-width="1.2"/>
      </svg>
    </button>
    {#if topView === 'request'}
      <button
        class="btn btn-ghost btn-icon btn-xs layout-btn response-layout-btn"
        type="button"
        onclick={() => vm.setResponseLayout(responseOnRight ? 'below' : 'right')}
        disabled={responseRightTooNarrow}
        data-shortcut="toggle-response-layout" aria-label={responseOnRight ? 'Show the response below the request' : 'Show the response beside the request'}
      >
        <svg width="0.875rem" height="0.875rem" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <rect x="1" y="1" width="12" height="12" rx="2" stroke="currentColor" stroke-width="1.2"/>
          {#if responseOnRight}
            <line x1="7" y1="1" x2="7" y2="13" stroke="currentColor" stroke-width="1.2"/>
          {:else}
            <line x1="1" y1="7" x2="13" y2="7" stroke="currentColor" stroke-width="1.2"/>
          {/if}
        </svg>
      </button>
    {/if}
    {#if topView === 'agent'}
      <button
        class="btn btn-ghost btn-icon btn-xs layout-btn"
        class:active={agentNavigation.detailsOpen}
        type="button"
        onclick={toggleAgentDetails}
        data-shortcut="toggle-chat-details" aria-label="Toggle chat details"
        aria-pressed={agentNavigation.detailsOpen}
      >
        <svg width="0.875rem" height="0.875rem" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <rect x="1" y="1" width="12" height="12" rx="2" stroke="currentColor" stroke-width="1.2"/>
          <line x1="9" y1="1" x2="9" y2="13" stroke="currentColor" stroke-width="1.2"/>
        </svg>
      </button>
    {/if}
  </div>
</div>

<style>
  .theme-switcher {
    position: relative;
    display: inline-flex;
  }

  .theme-menu-scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    border: 0;
    padding: 0;
    background: transparent;
    cursor: default;
  }

  .theme-menu {
    position: absolute;
    bottom: calc(100% + 0.5rem);
    right: 0;
    z-index: 41;
    width: 13.75rem;
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--elevated, var(--surface));
    box-shadow: var(--shadow-popover);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .theme-menu-modes {
    display: flex;
    gap: var(--space-1);
    padding: var(--space-1);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  .theme-menu-mode {
    flex: 1;
    min-height: 1.625rem;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-2);
    font-size: var(--text-label);
    font-weight: var(--weight-semibold);
    cursor: pointer;
    transition: background var(--dur-fast), color var(--dur-fast);
  }

  .theme-menu-mode:hover {
    color: var(--text);
    background: var(--hover);
  }

  .theme-menu-mode.active {
    color: var(--accent-hover, var(--accent));
    background: var(--accent-tint-surface-16);
  }

  .theme-menu-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    max-height: 15rem;
    overflow-y: auto;
  }

  .theme-menu-item {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-2);
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-2);
    font-size: var(--text-body);
    text-align: left;
    cursor: pointer;
    transition: background var(--dur-fast), color var(--dur-fast);
  }

  .theme-menu-item:hover {
    background: var(--hover);
    color: var(--text);
  }

  .theme-menu-item.active {
    color: var(--text);
  }

  .theme-menu-swatch {
    width: 0.75rem;
    height: 0.75rem;
    border-radius: var(--radius-sm);
    flex-shrink: 0;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.18);
  }

  .theme-menu-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .theme-menu-check {
    flex-shrink: 0;
    color: var(--accent-text);
  }
</style>
