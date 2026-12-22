<script lang="ts">
  import { onDestroy } from 'svelte';
  import { tabListKeyboard } from '../a11y';
  import { editorVm } from '../stores/editorVm';
  import { scriptLineCount } from '../utils';
  import { applySnippet, preRequestSnippets, testSnippets } from '../scriptSnippets';
  import { requestConsumes } from '../requestEditorTabs';
  import ScriptEditor from './ScriptEditor.svelte';
  import AssertionsEditor from './AssertionsEditor.svelte';
  import BeautifyButton from './BeautifyButton.svelte';
  import { FormatFlash } from '../formatFlash.svelte';
  import { assertionsForStore, requestTypeSupportsAssertions } from '../assertions';

  const vm = editorVm();

  const assertionsAvailable = $derived(requestTypeSupportsAssertions(vm.requestType));
  const assertionCount = $derived(assertionsForStore(vm.assertions).length);
  let messageTab = $state(false);

  $effect(() => {
    vm.activeRequestId;
    messageTab = false;
  });
  let scriptEditor: { format: () => boolean; insertSnippet: (code: string) => boolean } | undefined = $state();
  const formatFlash = new FormatFlash();
  onDestroy(formatFlash.dispose);
  const kafka = $derived(vm.requestType === 'kafka');
  const nats = $derived(vm.requestType === 'nats');
  const amqp = $derived(vm.requestType === 'amqp');
  const consuming = $derived(requestConsumes(vm));
  const action = $derived(amqp ? (consuming ? 'consume' : vm.amqp.mode === 'publish' ? 'publish' : '') : kafka ? (consuming ? 'consume' : 'produce') : nats ? (consuming ? 'subscribe' : vm.nats.mode === 'publish' ? 'publish' : '') : '');
  const activeTab = $derived(consuming && messageTab ? 'message' : vm.scriptTab === 'assertions' && !assertionsAvailable ? 'tests' : vm.scriptTab);

  const hint = $derived(activeTab === 'message' ? 'JavaScript · runs for each received message' : activeTab === 'pre-request' ? 'JavaScript · runs before the request is sent' : activeTab === 'tests' ? 'JavaScript · runs after the response is received' : 'checked after the tests, no code needed');
</script>

<div class="script-section">
  <div class="script-head">
    <div class="segmented subtabs" role="tablist" use:tabListKeyboard>
      <button class="segmented-item" role="tab" class:active={activeTab === 'pre-request'} aria-selected={activeTab === 'pre-request'} tabindex={activeTab === 'pre-request' ? 0 : -1} type="button" onclick={() => { messageTab = false; vm.scriptTab = 'pre-request'; }}>
        {action ? `Before ${action}` : 'Pre-request'}{#if scriptLineCount(vm.preRequestScriptJs) > 0}<span class="subtab-count">{scriptLineCount(vm.preRequestScriptJs)}</span>{/if}
      </button>
      {#if consuming}
        <button class="segmented-item" role="tab" class:active={activeTab === 'message'} aria-selected={activeTab === 'message'} tabindex={activeTab === 'message' ? 0 : -1} type="button" onclick={() => messageTab = true}>On message</button>
      {/if}
      <button class="segmented-item" role="tab" class:active={activeTab === 'tests'} aria-selected={activeTab === 'tests'} tabindex={activeTab === 'tests' ? 0 : -1} type="button" onclick={() => { messageTab = false; vm.scriptTab = 'tests'; }}>
        {action ? `After ${action}` : 'Tests'}{#if scriptLineCount(vm.testScriptJs) > 0}<span class="subtab-count">{scriptLineCount(vm.testScriptJs)}</span>{/if}
      </button>
      {#if assertionsAvailable}
        <button class="segmented-item" role="tab" class:active={activeTab === 'assertions'} aria-selected={activeTab === 'assertions'} tabindex={activeTab === 'assertions' ? 0 : -1} type="button" onclick={() => (vm.scriptTab = 'assertions')}>
          Assertions{#if assertionCount > 0}<span class="subtab-count">{assertionCount}</span>{/if}
        </button>
      {/if}
    </div>
    <span class="script-hint">{hint}</span>
    {#if activeTab !== 'assertions'}
      <span class="script-head-actions"><BeautifyButton onbeautify={() => scriptEditor?.format()} beautified={formatFlash.active} /></span>
    {/if}
  </div>
  {#if activeTab === 'pre-request'}
    <div class="script-ref">
      <span class="ref-title">Snippets</span>
      {#each preRequestSnippets as snippet (snippet.label)}
        <button
          class="btn btn-secondary btn-sm script-snippet"
          type="button"
          aria-label="Insert snippet: {snippet.label}"
          data-testid="script-snippet"
          onclick={() => { if (!scriptEditor?.insertSnippet(snippet.code)) vm.preRequestScriptJs = applySnippet(vm.preRequestScriptJs, null, snippet.code); }}
        >
          {snippet.label}
        </button>
      {/each}
    </div>
    <ScriptEditor
      bind:this={scriptEditor} onformat={formatFlash.show}
      bind:value={vm.preRequestScriptJs}
      collection={vm.activeRequestCollection()}
      requestVariables={vm.requestVars}
      placeholder={'pm.environment.set("baseUrl", "https://api.example.com")'}
      testId="pre-request-script-editor"
      viewStateKey={`request:${vm.activeRequestId}:pre-request`}
      ariaLabel="Pre-request script editor"
    />
  {:else if activeTab === 'message'}
    <ScriptEditor bind:this={scriptEditor} onformat={formatFlash.show} bind:value={() => amqp ? vm.amqp.onMessage : nats ? vm.nats.onMessage : vm.kafka.onMessage, value => { if (amqp) vm.amqp.onMessage = value; else if (nats) vm.nats.onMessage = value; else vm.kafka.onMessage = value; }} tests collection={vm.activeRequestCollection()} requestVariables={vm.requestVars} placeholder={nats || amqp ? 'pm.test("Has an id", () => pm.expect(pm.message.value.id).to.exist)' : 'pm.test("Has a key", () => pm.expect(pm.message.key).to.exist)'} testId="message-script" ariaLabel="On message script" viewStateKey={`request:${vm.activeRequestId}:message`} />
  {:else if activeTab === 'assertions'}
    <AssertionsEditor />
  {:else}
    <div class="script-ref">
      <span class="ref-title">Snippets</span>
      {#each testSnippets as snippet (snippet.label)}
        <button
          class="btn btn-secondary btn-sm script-snippet"
          type="button"
          aria-label="Insert snippet: {snippet.label}"
          data-testid="script-snippet"
          onclick={() => { if (!scriptEditor?.insertSnippet(snippet.code)) vm.testScriptJs = applySnippet(vm.testScriptJs, null, snippet.code); }}
        >
          {snippet.label}
        </button>
      {/each}
    </div>
    <ScriptEditor
      bind:this={scriptEditor} onformat={formatFlash.show}
      bind:value={vm.testScriptJs}
      tests
      collection={vm.activeRequestCollection()}
      requestVariables={vm.requestVars}
      placeholder={'pm.test("Status is 200", () => pm.expect(pm.response.code).to.eql(200))'}
      testId="test-script-editor"
      viewStateKey={`request:${vm.activeRequestId}:tests`}
      ariaLabel="Test script editor"
    />
  {/if}
</div>
