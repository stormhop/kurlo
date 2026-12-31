<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { saveBase64File } from '../backend';
  import { useClock } from '../clock.svelte';
  import { decodeValue, jwtLifetime, relativeTime, type DecodedValue } from '../decodedValue';
  import { placeFixedPopover } from '../fixedPopover';
  import { formatJwtClaimValue, formatJwtNumericDate, jwtClaimRows } from '../jwt';
  import { writeClipboard } from '../textEditing';
  import { formatSize } from '../utils';

  const HOSTS = '[data-decode], .response-line-code .js, .response-line-code .jn, .response-line-code';
  const OPEN_DELAY_MS = 300;
  const CLOSE_DELAY_MS = 250;
  const POINTER_PX = 8;
  const EDGE_PX = 8;
  const MAX_TEXT = 4000;

  const clock = useClock();

  let card: HTMLDivElement | undefined = $state();
  let decoded = $state.raw<DecodedValue | null>(null);
  let left = $state(0);
  let top = $state(0);
  let copied = $state(false);
  let dimensions = $state('');
  let brokenImage = $state(false);
  let saving = $state(false);
  let saved = $state(false);
  let saveError = $state('');
  let host: Element | null = null;
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  let pointer = { x: 0, y: 0 };

  const copyText = $derived.by(() => {
    if (!decoded || decoded.kind === 'image') return '';
    if (decoded.kind === 'jwt') return JSON.stringify(decoded.payload, null, 2);
    return decoded.kind === 'time' ? new Date(decoded.timestamp).toISOString() : decoded.text;
  });
  const copyLabel = $derived(decoded?.kind === 'jwt' ? 'Copy payload' : decoded?.kind === 'time' ? 'Copy ISO' : 'Copy');

  function close() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    closeTimer = undefined;
    host = null;
    decoded = null;
  }

  async function open(next: Element) {
    if (saving) return;
    const value = next.isConnected ? decodeValue(next.textContent ?? '') : null;
    if (!value) return;
    clearTimeout(closeTimer);
    closeTimer = undefined;
    copied = false;
    dimensions = '';
    brokenImage = false;
    saved = false;
    saveError = '';
    decoded = value;
    await place();
  }

  async function place() {
    await tick();
    if (!card) return;
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    const position = placeFixedPopover({ left: pointer.x, top: pointer.y - POINTER_PX, bottom: pointer.y + POINTER_PX }, size, { width: window.innerWidth, height: window.innerHeight });
    left = position.left;
    top = Math.max(EDGE_PX, Math.min(position.top, window.innerHeight - size.height - EDGE_PX));
  }

  function onPointerOver(event: PointerEvent) {
    if (saving || event.buttons || !(event.target instanceof Element)) return;
    if (card?.contains(event.target)) {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      closeTimer = undefined;
      return;
    }
    const next = event.target.closest(HOSTS);
    if (next && next === host) {
      clearTimeout(closeTimer);
      closeTimer = undefined;
      return;
    }
    clearTimeout(openTimer);
    host = next;
    if (decoded && !closeTimer) closeTimer = setTimeout(() => { closeTimer = undefined; decoded = null; }, CLOSE_DELAY_MS);
    if (next) openTimer = setTimeout(() => void open(next), OPEN_DELAY_MS);
  }

  async function copy() {
    await writeClipboard(copyText);
    copied = true;
  }

  function onImageLoad(event: Event) {
    const { naturalWidth, naturalHeight } = event.currentTarget as HTMLImageElement;
    dimensions = naturalWidth && naturalHeight ? `${naturalWidth} × ${naturalHeight}` : '';
    void place();
  }

  function onImageError() {
    brokenImage = true;
    void place();
  }

  async function save() {
    if (decoded?.kind !== 'image' || saving) return;
    saving = true;
    saveError = '';
    try {
      const result = await saveBase64File(`image.${decoded.extension}`, decoded.base64);
      saved = Boolean(result.savedPath);
      saveError = result.error ?? '';
    } catch (error) {
      saveError = String(error);
    } finally {
      saving = false;
    }
  }

  onMount(() => {
    const move = (event: PointerEvent) => { pointer = { x: event.clientX, y: event.clientY }; };
    const dismiss = (event: Event) => {
      if (saving || (event.target instanceof Node && card?.contains(event.target))) return;
      close();
    };
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !saving) close(); };
    const leave = () => { if (!saving) close(); };
    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('scroll', dismiss, true);
    document.addEventListener('keydown', keydown, true);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      close();
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('scroll', dismiss, true);
      document.removeEventListener('keydown', keydown, true);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  });
</script>

{#if decoded}
  <div class="decoded-card" role="dialog" aria-label="Decoded value" bind:this={card} style:left={`${left}px`} style:top={`${top}px`}>
    <div class="decoded-head">
      {#if decoded.kind === 'jwt'}
        {@const lifetime = jwtLifetime(decoded.payload, clock())}
        <span class="decoded-title">JWT</span>
        <span class="tag" class:tag-success={lifetime.state === 'valid'} class:tag-danger={lifetime.state === 'invalid'}>{lifetime.label}</span>
      {:else if decoded.kind === 'time'}
        <span class="decoded-title">Unix time</span>
        <span class="tag">{relativeTime(decoded.timestamp, clock())}</span>
      {:else if decoded.kind === 'image'}
        <span class="decoded-title">{decoded.label} image</span>
        <span class="decoded-meta">{[dimensions, formatSize(decoded.bytes)].filter(Boolean).join(' · ')}</span>
      {:else}
        <span class="decoded-title">Base64</span>
      {/if}
      {#if decoded.kind === 'image'}
        <button class="btn btn-ghost btn-xs decoded-copy" type="button" disabled={saving} onclick={save}>{saved ? 'Saved' : 'Save image…'}</button>
      {:else}
        <button class="btn btn-ghost btn-xs decoded-copy" type="button" onclick={copy}>{copied ? 'Copied' : copyLabel}</button>
      {/if}
    </div>
    <div class="decoded-body">
      {#if decoded.kind === 'jwt'}
        <dl>
          {#each jwtClaimRows(decoded.payload) as [key, value] (key)}
            {@const date = formatJwtNumericDate(key, value)}
            <dt>{key}</dt><dd>{formatJwtClaimValue(value)}{#if date}<small>{date}</small>{/if}</dd>
          {/each}
        </dl>
        <p>{[decoded.header.alg, decoded.header.kid].filter(Boolean).join(' · ') || 'No algorithm'}. Signature not verified.</p>
      {:else if decoded.kind === 'time'}
        <dl>
          <dt>UTC</dt><dd>{new Date(decoded.timestamp).toISOString()}</dd>
          <dt>Local</dt><dd>{new Date(decoded.timestamp).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'long', hourCycle: 'h23' })}</dd>
          <dt>Unit</dt><dd>{decoded.unit}</dd>
        </dl>
      {:else if decoded.kind === 'image'}
        {#if brokenImage}
          <p class="decoded-note">This image is damaged or cannot be shown here. You can still save it.</p>
        {:else}
          <img class="decoded-image" src={decoded.src} alt="Decoded {decoded.label}" onload={onImageLoad} onerror={onImageError} />
        {/if}
        {#if saveError}<p class="decoded-error" role="alert">{saveError}</p>{/if}
      {:else}
        <pre>{decoded.text.length > MAX_TEXT ? `${decoded.text.slice(0, MAX_TEXT)}…` : decoded.text}</pre>
      {/if}
    </div>
  </div>
{/if}

<style>
  .decoded-card {
    position: fixed;
    z-index: 300;
    display: flex;
    flex-direction: column;
    width: max-content;
    min-width: 16rem;
    max-width: min(28rem, calc(100vw - 1rem));
    max-height: min(22rem, calc(100vh - 1rem));
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--modal-bg);
    box-shadow: var(--shadow-popover);
    color: var(--text);
    font-size: var(--text-label);
    overflow: hidden;
  }

  .decoded-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
  }

  .decoded-title {
    font-weight: var(--weight-semibold);
  }

  .decoded-meta {
    color: var(--text-2);
  }

  .decoded-copy {
    margin-left: auto;
  }

  .decoded-body {
    padding: var(--space-2-5) var(--space-3);
    overflow: auto;
    -webkit-user-select: text;
    user-select: text;
  }

  .decoded-image {
    display: block;
    min-width: 2rem;
    max-width: 100%;
    max-height: 16rem;
    margin: 0 auto;
    border-radius: var(--radius-sm);
    background: repeating-conic-gradient(var(--hover) 0 25%, transparent 0 50%) 0 0 / 1rem 1rem;
    object-fit: contain;
  }

  .decoded-body .decoded-note {
    margin: 0;
  }

  .decoded-body .decoded-error {
    color: var(--danger);
  }

  dl {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--space-1-5) var(--space-3);
    margin: 0;
    font-family: var(--font-mono);
  }

  dt {
    color: var(--text-2);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  small {
    display: block;
    color: var(--text-2);
    font-size: var(--text-caption);
  }

  p {
    margin: var(--space-2-5) 0 0;
    color: var(--text-2);
  }

  pre {
    margin: 0;
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
