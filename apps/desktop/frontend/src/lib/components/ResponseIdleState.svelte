<script lang="ts">
  import type { Snippet } from 'svelte';
  import EmptyState from './EmptyState.svelte';
  import { editorVm } from '../stores/editorVm';
  import { responseIdleState, type ResponseIdleKind } from '../streamPanel';

  const vm = editorVm();

  let { kind, children }: { kind: ResponseIdleKind; children?: Snippet } = $props();

  const idle = $derived(responseIdleState(kind));
</script>

<EmptyState
  icon="bird"
  title={idle.title}
  hint={{ combo: vm.shortcutCombo('send-request'), label: idle.hint }}
  className="response-placeholder response-empty-state response-idle"
  testId="response-idle"
  {children}
/>
