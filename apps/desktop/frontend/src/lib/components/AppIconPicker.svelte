<script lang="ts">
  import { onMount } from 'svelte';
  import { getAppIcon, setAppIcon } from '../backend';
  import classic from '../assets/kurlo-mark.png';
  import luna from '../assets/app-icons/luna.png';
  import sakura from '../assets/app-icons/sakura.png';
  import tide from '../assets/app-icons/tide.png';
  import ember from '../assets/app-icons/ember.png';
  import graphite from '../assets/app-icons/graphite.png';

  let { appRuntime }: { appRuntime: string } = $props();

  const icons = [
    { id: 'classic', name: 'Classic', src: classic },
    { id: 'luna', name: 'Luna', src: luna },
    { id: 'sakura', name: 'Sakura', src: sakura },
    { id: 'tide', name: 'Tide', src: tide },
    { id: 'ember', name: 'Ember', src: ember },
    { id: 'graphite', name: 'Graphite', src: graphite },
  ];
  let selected = $state('');
  let message = $state('');
  let saved = '';
  let saving = false;

  onMount(async () => {
    try {
      const current = await getAppIcon();
      saved = icons.some(icon => icon.id === current) ? current : 'classic';
      selected = saved;
    } catch {
      message = 'Could not load the app icon preference.';
    }
  });

  async function choose(id: string) {
    selected = id;
    if (saving) return;
    saving = true;
    try {
      while (saved !== selected) {
        const next = selected;
        message = await setAppIcon(next);
        saved = next;
      }
    } catch {
      selected = saved;
      message = 'Could not save the app icon. Try again.';
    } finally {
      saving = false;
    }
  }
</script>

<section class="settings-block">
  <h4 class="settings-group-label" id="app-icon-label">App icon</h4>
  <div class="app-icons" role="radiogroup" aria-labelledby="app-icon-label">
    {#each icons as icon (icon.id)}
      <label class="app-icon">
        <img src={icon.src} alt="" draggable="false" />
        <input
          class="check"
          type="radio"
          name="app-icon"
          aria-label={icon.name}
          value={icon.id}
          checked={selected === icon.id}
          disabled={!selected}
          onchange={() => choose(icon.id)}
        />
      </label>
    {/each}
  </div>
  {#if message}
    <span class="settings-row-desc icon-note" role="status">{message}</span>
  {:else if appRuntime.startsWith('windows')}
    <span class="settings-row-desc icon-note">Pinned shortcuts may keep their original icon.</span>
  {:else if appRuntime.startsWith('linux')}
    <span class="settings-row-desc icon-note">Some desktops use a separate launcher icon.</span>
  {/if}
</section>

<style>
  .app-icons {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-1-5) var(--space-3);
  }

  .app-icon {
    position: relative;
    min-width: 0;
    width: 4rem;
    cursor: pointer;
  }

  .app-icon img {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    filter: drop-shadow(0 1px 2px var(--border));
    transition: transform var(--dur-fast);
  }

  .app-icon .check {
    position: absolute;
    bottom: -0.125rem;
    right: -0.125rem;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: var(--radius-full);
    box-shadow: 0 0 0 2px var(--modal-bg);
    opacity: 0;
  }

  .app-icon .check:checked {
    opacity: 1;
  }

  .app-icon:has(:focus-visible) {
    outline: var(--focus-outline);
    outline-offset: 4px;
    border-radius: var(--radius-xl);
  }

  .app-icon .check:focus-visible {
    outline: none;
  }

  .icon-note {
    padding: 0 var(--space-3);
  }

  @media (prefers-reduced-motion: no-preference) {
    .app-icon:hover img {
      transform: translateY(-0.125rem);
    }
  }
</style>
