<script lang="ts">
  import { tick } from 'svelte';
  import { postmanScriptSignature } from '../postmanReport';
  import CodeEditor from '../CodeEditor.svelte';
  import { editorSearch } from '../editorSearch';
  import { completeScript, type ScriptScope } from '../scriptCompletion';
  import { scriptDefinitions } from '../scriptDefinitions';
  import { editorVm } from '../stores/editorVm';
  import type { Collection, KVRow } from '../types/models';

  const vm = editorVm();
  let editor: { revealLine: (line: number) => void; format: () => boolean; insertSnippet: (code: string) => boolean } | undefined = $state();

  export function format() {
    return editor?.format() ?? false;
  }

  export function insertSnippet(code: string) {
    return editor?.insertSnippet(code) ?? false;
  }

  let { value = $bindable(''), tests = false, collection, requestVariables = [], placeholder, testId, ariaLabel, viewStateKey = '', onformat }: {
    value?: string;
    tests?: boolean;
    collection?: Collection;
    requestVariables?: KVRow[];
    placeholder: string;
    testId?: string;
    ariaLabel: string;
    viewStateKey?: string;
    onformat?: () => void;
  } = $props();

  $effect(() => {
    const target = vm.postmanTarget;
    if (!target?.phase || !target.line || !target.signature || tests !== (target.phase === 'tests')) return;
    const key = target.kind === 'request'
      ? `request:${target.id}:${target.phase}`
      : `settings:${target.id}\u001f${(target.folderPath ?? []).join('\u001f')}:${tests ? 'tests' : 'script'}`;
    if (key !== viewStateKey) return;
    const { phase, line, signature } = target;
    void tick().then(() => {
      if (vm.postmanTarget === target && viewStateKey === key && postmanScriptSignature(phase, line, value) === signature) editor?.revealLine(line);
    });
  });

  const keys = (rows: KVRow[]) => rows.filter(row => row.enabled && row.key.trim()).map(row => row.key.trim());
  const environment = $derived(vm.environmentVariableSuggestions().map(row => row.key));
  const globals = $derived(keys(vm.globalVariables));
  const collectionVariables = $derived(keys(collection?.defaults.variables ?? []));
  const variables = $derived([...keys(requestVariables), ...environment, ...collectionVariables, ...globals]);
  const collectionRequests = $derived(vm.requests.filter(request => collection && request.collectionId === collection.id && !request.isDraft));
  const requests = $derived(collectionRequests.map(request => request.name));
  const requestTargets = () => collectionRequests.map(request => ({ id: request.id, name: request.name, folderPath: request.folderPath ?? [] }));
  function names(scope: ScriptScope) {
    switch (scope) {
      case 'environment': return environment;
      case 'collectionVariables': return collectionVariables;
      case 'globals': return globals;
      case 'requests': return requests;
      case 'variables': return variables;
    }
  }
</script>

<CodeEditor bind:this={editor} bind:value language="javascript" fillHeight {placeholder} {testId} {ariaLabel} {viewStateKey} {onformat}
  highlightWordAtCursor
  editorExtensions={[editorSearch, scriptDefinitions]}
  completionSource={context => completeScript(context, { tests, names, requestTargets })} />
