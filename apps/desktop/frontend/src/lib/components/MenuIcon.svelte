<script lang="ts">
  type MenuIconName = 'palette' | 'request' | 'folder' | 'settings' | 'rename' | 'docs' | 'export' | 'import' | 'trash' | 'duplicate' | 'star' | 'copy' | 'play' | 'open' | 'example' | 'collection' | 'collection-add' | 'lock' | 'replace' | 'load' | 'archive' | 'restore' | 'key' | 'warning' | 'link' | 'unlink' | 'eye' | 'refresh' | 'shield' | 'split' | 'fold' | 'unfold' | 'wrap';

  let { name }: { name: MenuIconName } = $props();
</script>

<svg class="menu-icon" width="0.9375rem" height="0.9375rem" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'palette'}
    <path d="M8 1.5a6.5 6.5 0 1 0 0 13c1.6 0 2-1.2 1.3-2.2-.8-1.1-.2-2.3 1.1-2.3H12c1.5 0 2.5-1.1 2.5-2.6C14.5 4 11.6 1.5 8 1.5Z"/>
    <path d="M4.5 8h.1M6 5.2h.1M9 4.7h.1M11.5 6.7h.1" stroke-width="1.8"/>
  {:else if name === 'request'}
    <path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3M8 8v4M6 10h4"/>
  {:else if name === 'split'}
    <rect x="2" y="3" width="12" height="10" rx="1.3"/><path d="M8 3v10"/>
  {:else if name === 'fold'}
    <path d="M5 2.5 8 5.5l3-3M5 13.5l3-3 3 3"/>
  {:else if name === 'unfold'}
    <path d="M5 5.5 8 2.5l3 3M5 10.5l3 3 3-3"/>
  {:else if name === 'wrap'}
    <path d="M2 3.5h12M2 8h9.5a2.25 2.25 0 0 1 0 4.5H8.5M2 12.5h3M10 11l-1.5 1.5L10 14"/>
  {:else if name === 'folder'}
    <path d="M2 4.2h4l1.2 1.3H14v7a1 1 0 01-1 1H3a1 1 0 01-1-1z"/><path d="M8 7.6v3.8M6.1 9.5h3.8"/>
  {:else if name === 'settings'}
    <path d="M3 5h5.5M11.5 5H13M3 11h1.5M7.5 11H13"/><circle cx="10" cy="5" r="1.6"/><circle cx="6" cy="11" r="1.6"/>
  {:else if name === 'replace'}
    <circle cx="6.5" cy="6.5" r="3.6"/><path d="M9.2 9.2l3.8 3.8"/>
  {:else if name === 'rename'}
    <path d="M9.8 3.2l3 3L6 13H3v-3z"/><path d="M8.5 4.5l3 3"/>
  {:else if name === 'archive' || name === 'restore'}
    <path d="M3.5 6v7h9V6M2.5 3h11v3h-11z"/>
    {#if name === 'archive'}<path d="M6.5 9h3"/>{:else}<path d="M8 11V7.5M6.5 9 8 7.5 9.5 9"/>{/if}
  {:else if name === 'docs'}
    <path d="M8 4c-1.6-1-3.5-1.3-6-1v9c2.5-.3 4.4 0 6 1 1.6-1 3.5-1.3 6-1V3c-2.5-.3-4.4 0-6 1Zm0 0v9"/>
  {:else if name === 'export'}
    <path d="M8 10V2.5M5.2 5.2L8 2.4l2.8 2.8"/><path d="M3 9.5V13h10V9.5"/>
  {:else if name === 'import'}
    <path d="M8 2.5V10M5.2 7.2L8 10l2.8-2.8"/><path d="M3 9.5V13h10V9.5"/>
  {:else if name === 'open'}
    <path d="M9.5 2.5h4v4M13.5 2.5L8 8"/><path d="M12 9.5v3a1 1 0 01-1 1H3.5a1 1 0 01-1-1V5a1 1 0 011-1h3"/>
  {:else if name === 'example'}
    <path d="M4.5 2.5h7a.5.5 0 01.5.5v10.5L8 11l-4 2.5V3a.5.5 0 01.5-.5z"/>
  {:else if name === 'collection'}
    <path d="M8 2.5L2.5 5.5 8 8.5l5.5-3z"/><path d="M2.5 8.5L8 11.5l5.5-3"/>
  {:else if name === 'collection-add'}
    <path d="M7 2.5L2 5.3l5 2.8 5-2.8z"/><path d="M2 8.4l5 2.8"/><path d="M12 9v4.5M9.8 11.2h4.4"/>
  {:else if name === 'trash'}
    <path d="M2.8 4.5h10.4M6.2 4.5V3h3.6v1.5M4.2 4.5l.6 8.5h6.4l.6-8.5"/>
  {:else if name === 'duplicate'}
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.3"/><path d="M10.5 5.5V3.8a1.3 1.3 0 00-1.3-1.3H3.8a1.3 1.3 0 00-1.3 1.3v5.4a1.3 1.3 0 001.3 1.3h1.7"/>
  {:else if name === 'star'}
    <path d="M8 2.3l1.7 3.5 3.8.5-2.8 2.7.7 3.8L8 11l-3.4 1.8.7-3.8-2.8-2.7 3.8-.5z"/>
  {:else if name === 'copy'}
    <path d="M5 4.5L2 8l3 3.5M11 4.5L14 8l-3 3.5M9.2 3l-2.4 10"/>
  {:else if name === 'play'}
    <path d="M5 3.2v9.6L12.5 8z"/>
  {:else if name === 'load'}
    <path d="M2.5 13.5h11"/><path d="M3.5 11l3-3.5 2.5 2 3.5-5"/><path d="M10.5 4.5h2v2"/>
  {:else if name === 'lock'}
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 015 0v2"/>
  {:else if name === 'key'}
    <circle cx="5.5" cy="10.5" r="3"/><path d="m7.6 8.4 6-6M11.5 4.5l1.8 1.8M10 6l1.5 1.5"/>
  {:else if name === 'warning'}
    <path d="M7.1 2.6 1.7 12a1 1 0 0 0 .9 1.5h10.8a1 1 0 0 0 .9-1.5L8.9 2.6a1 1 0 0 0-1.8 0Z"/><path d="M8 6.2v3M8 11.4h.01"/>
  {:else if name === 'link'}
    <path d="M6.7 9.3a3 3 0 0 0 4.4.3l2-2a3 3 0 0 0-4.3-4.3l-1 1"/><path d="M9.3 6.7a3 3 0 0 0-4.4-.3l-2 2a3 3 0 0 0 4.3 4.3l1-1"/>
  {:else if name === 'unlink'}
    <path d="m11.9 8.9 1.2-1.2a3 3 0 0 0-4.3-4.3L7.6 4.6M4.1 7.1 2.9 8.3a3 3 0 0 0 4.3 4.3l1.2-1.2M5 1.5v2M1.5 5h2M11 14.5v-2M14.5 11h-2"/>
  {:else if name === 'eye'}
    <path d="M1.5 8S3.8 3.5 8 3.5 14.5 8 14.5 8 12.2 12.5 8 12.5 1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="2"/>
  {:else if name === 'refresh'}
    <path d="M13.5 8a5.5 5.5 0 0 1-9.6 3.7L2.5 10.3M2.5 13.5v-3.2h3.2M2.5 8a5.5 5.5 0 0 1 9.6-3.7l1.4 1.4M13.5 2.5v3.2h-3.2"/>
  {:else if name === 'shield'}
    <path d="M8 14.5s5-2.4 5-6.3V3.6L8 1.5 3 3.6v4.6c0 3.9 5 6.3 5 6.3Z"/>
  {/if}
</svg>
