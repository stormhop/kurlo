<script lang="ts">
  import VirtualList from './VirtualList.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import { vm } from '../stores/app.svelte';
  import { buildCookieDomainGroups, cookieValueIsMissingSecret, normalizeCookieDomain } from '../cookieJar';
  import type { DomainGroup } from '../cookieJar';
  import { cookieCountLabel, cookieSyncShortLabel, cookieSyncState, resolveCookieDomainGroup } from '../cookieSync';
  import { cookieView, selectCookieDomain, selectCookieSync } from '../stores/cookieView.svelte';

  let { workspaceBlocked }: { workspaceBlocked: boolean } = $props();

  const DOMAIN_ROW_HEIGHT = 44;

  let addingDomain = $state(false);
  let newDomainInput = $state('');
  let addError = $state('');

  let allGroups = $derived(buildCookieDomainGroups(vm.cookies, cookieView.manualDomains));
  let groups = $derived(buildCookieDomainGroups(vm.cookies, cookieView.manualDomains, cookieView.filter));
  let rows = $derived(groups.map(group => ({ key: group.domain, height: DOMAIN_ROW_HEIGHT, group })));
  let openRequestDomain = $derived(normalizeCookieDomain(vm.cookieJarDefaultDomain));
  let currentDomain = $derived(resolveCookieDomainGroup(allGroups, cookieView.domain, openRequestDomain)?.domain ?? '');
  let syncState = $derived(cookieSyncState(vm.cookieSync));

  function openDomain(domain: string) {
    selectCookieDomain(domain);
  }

  function startAddingDomain() {
    addError = '';
    addingDomain = true;
    newDomainInput = openRequestDomain && !allGroups.some(group => group.domain === openRequestDomain) ? openRequestDomain : '';
  }

  function stopAddingDomain() {
    addingDomain = false;
    newDomainInput = '';
    addError = '';
  }

  function addDomain() {
    const domain = normalizeCookieDomain(newDomainInput);
    if (!domain) {
      addError = 'Enter a domain name first.';
      return;
    }
    cookieView.manualDomains = [...new Set([...cookieView.manualDomains, domain])];
    cookieView.filter = '';
    cookieView.newCookieFor = domain;
    stopAddingDomain();
    openDomain(domain);
  }

  function focusOnMount(node: HTMLElement) {
    queueMicrotask(() => node.focus());
  }

  function domainDetail(group: DomainGroup): string {
    if (!group.cookies.length) return 'No cookies yet';
    const missing = group.cookies.some(cookie => cookieValueIsMissingSecret(cookie.value));
    return `${cookieCountLabel(group.cookies.length)}${missing ? ' · some without a value' : ''}`;
  }
</script>

<div class="cookie-panel">
  <div class="cookie-panel-head">
    <span>Domains</span>
    <button class="btn btn-ghost btn-icon btn-sm" type="button" onclick={startAddingDomain} aria-label="Add domain" disabled={workspaceBlocked}><AddCloseIcon add /></button>
  </div>

  <button
    class="cookie-nav-item cookie-sync-item"
    class:active={cookieView.section === 'sync'}
    type="button"
    aria-current={cookieView.section === 'sync' ? 'page' : undefined}
    onclick={selectCookieSync}
    disabled={workspaceBlocked}
  >
    <span class="environment-dot cookie-sync-dot" data-state={syncState} aria-hidden="true"></span>
    <span class="cookie-nav-text">
      <span>Browser sync</span>
      <small>{cookieSyncShortLabel(vm.cookieSync)}</small>
    </span>
  </button>

  {#if addingDomain}
    <div class="cookie-domain-new">
      <input
        class="field field-sm"
        bind:value={newDomainInput}
        placeholder="example.com"
        spellcheck="false"
        aria-label="New domain"
        use:focusOnMount
        onkeydown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); addDomain(); }
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); stopAddingDomain(); }
        }}
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
      />
      {#if addError}<span class="cookie-domain-new-error" role="alert">{addError}</span>{/if}
      <div class="cookie-domain-new-actions">
        <button class="btn btn-ghost btn-sm" type="button" onclick={stopAddingDomain}>Cancel</button>
        <button class="btn btn-primary btn-sm" type="button" onclick={addDomain}>Add</button>
      </div>
    </div>
  {/if}

  {#if allGroups.length}
    <div class="field field-md field-wrap sidebar-search cookie-domain-filter">
      <svg width="0.75rem" height="0.75rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
        <circle cx="5.8" cy="5.8" r="3.8" stroke="currentColor" stroke-width="1.3"/>
        <path d="M8.7 8.7l2.7 2.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
      </svg>
      <input bind:value={cookieView.filter} placeholder="Filter domains…" aria-label="Filter domains" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
    </div>
    {#if rows.length}
      <VirtualList {rows} rowHeight={DOMAIN_ROW_HEIGHT} className="cookie-domain-list" role="list" ariaLabel="Cookie domains">
        {#snippet row(item)}
          {@const active = cookieView.section === 'domains' && currentDomain === item.group.domain}
          <div class="cookie-domain-item" role="listitem">
            <button class="cookie-nav-item" class:active type="button" aria-current={active ? 'page' : undefined} onclick={() => openDomain(item.group.domain)} disabled={workspaceBlocked}>
              <span class="environment-dot cookie-domain-dot" class:active class:warning={item.group.cookies.some(cookie => cookieValueIsMissingSecret(cookie.value))} class:empty={!item.group.cookies.length} aria-hidden="true"></span>
              <span class="cookie-nav-text">
                <span>{item.group.domain}</span>
                <small>{domainDetail(item.group)}</small>
              </span>
            </button>
          </div>
        {/snippet}
      </VirtualList>
    {:else}
      <p class="cookie-domain-none">No domains match “{cookieView.filter}”</p>
    {/if}
  {:else if !addingDomain}
    <p class="cookie-domain-none">No domains yet. Cookies show up here after a response sets one.</p>
  {/if}
</div>
