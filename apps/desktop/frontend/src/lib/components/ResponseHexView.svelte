<script lang="ts">
  import Notice from './Notice.svelte';
  import { readResponseBytes, type HttpResponse } from '../backend';
  import { HEX_PAGE_BYTES, bytesFromBase64, hexDumpText, hexRows } from '../hexDump';
  import { clipboardCopy } from '../utils';

  let { requestId, response, onclose }: { requestId: string; response: HttpResponse; onclose: () => void } = $props();

  let page = $state(0);
  let bytes = $state.raw<Uint8Array>(new Uint8Array());
  let total = $state(0);
  let error = $state('');
  let copied = $state(false);
  let width = $state(0);
  let remPixels = 16;

  const perRow = $derived(width && width < 38 * remPixels ? 8 : 16);
  const pageCount = $derived(Math.max(1, Math.ceil(total / HEX_PAGE_BYTES)));
  const start = $derived(page * HEX_PAGE_BYTES);
  const rows = $derived(hexRows(bytes, start, perRow));
  const range = $derived(total ? `Bytes ${start.toLocaleString('en-US')}–${(start + bytes.length - 1).toLocaleString('en-US')} of ${total.toLocaleString('en-US')}` : '');

  $effect(() => {
    remPixels = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  });

  $effect(() => {
    const wanted = page;
    const source = response;
    let stale = false;
    void readResponseBytes(requestId, wanted * HEX_PAGE_BYTES, HEX_PAGE_BYTES).then(result => {
      if (stale || source !== response) return;
      error = result.error ?? '';
      total = result.totalBytes;
      bytes = bytesFromBase64(result.data);
    });
    return () => { stale = true; };
  });

  async function copyPage() {
    await clipboardCopy(hexDumpText(rows));
    copied = true;
    setTimeout(() => (copied = false), 1600);
  }
</script>

<div class="hex-view" bind:clientWidth={width}>
  <div class="response-page-bar">
    <span>Hex</span>
    <small>{range}</small>
    {#if pageCount > 1}
      <button class="btn btn-ghost btn-icon btn-xs response-search-nav" type="button" onclick={() => (page -= 1)} disabled={page <= 0} aria-label="Previous bytes">←</button>
      <span class="response-page-count">{page + 1}/{pageCount}</span>
      <button class="btn btn-ghost btn-icon btn-xs response-search-nav" type="button" onclick={() => (page += 1)} disabled={page + 1 >= pageCount} aria-label="Next bytes">→</button>
    {/if}
    <button class="btn btn-ghost btn-xs" type="button" onclick={copyPage} disabled={!rows.length}>{copied ? 'Copied' : 'Copy'}</button>
    <button class="btn btn-ghost btn-xs" type="button" onclick={onclose}>Close</button>
  </div>
  {#if error}
    <Notice bar>{error}</Notice>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <pre class="hex-dump" aria-label="Response bytes" tabindex="0">{#each rows as row (row.offset)}<span class="hex-offset">{row.offset}</span>{'  '}{row.hex}{'  '}<span class="hex-text">{row.text}</span>{'\n'}{/each}</pre>
  {/if}
</div>

<style>
  .hex-view {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .hex-dump {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: var(--space-3) var(--space-4);
    overflow: auto;
    color: var(--text);
    font-family: var(--code-editor-font, var(--font-mono));
    font-size: var(--code-editor-size, var(--text-code));
    line-height: var(--leading-normal);
    white-space: pre;
    -webkit-user-select: text;
    user-select: text;
  }

  .hex-dump:focus-visible {
    outline: 1px solid var(--accent-mix-56);
    outline-offset: -1px;
  }

  .hex-offset { color: var(--text-3); }
  .hex-text { color: var(--text-2); }
</style>
