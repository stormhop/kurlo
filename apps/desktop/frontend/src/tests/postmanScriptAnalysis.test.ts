import { describe, expect, it } from 'vitest';
import { postmanScriptCalls } from '../lib/postmanScriptAnalysis';

describe('postmanScriptCalls', () => {
  it('finds direct watched calls and ignores strings and comments', () => {
    const source = [
      '// pm.visualizer.set("comment")',
      'const text = "pm.vault.set(1)";',
      'const template = `pm.sendRequest()`;',
      'pm.sendRequest({ url: "https://example.test" });',
      'pm.visualizer.set("html");',
    ].join('\n');
    expect(postmanScriptCalls(source)).toEqual([
      { name: 'pm.sendRequest', line: 4 },
      { name: 'pm.visualizer.set', line: 5 },
    ]);
  });

  it('decodes literal Vault keys and leaves dynamic nested arguments unknown', () => {
    expect(postmanScriptCalls([
      "pm.vault.get('billingToken')",
      'pm.vault.get("api\\u005fkey")',
      'pm.vault.get(buildKey())',
    ].join('\n'))).toEqual([
      { name: 'pm.vault.get', line: 1, argument: 'billingToken' },
      { name: 'pm.vault.get', line: 2, argument: 'api_key' },
      { name: 'pm.vault.get', line: 3 },
    ]);
  });

  it('decodes Vault key escapes once without treating quotes or backslashes as syntax', () => {
    const source = [
      String.raw`pm.vault.get('team\'s "token"')`,
      String.raw`pm.vault.get('team\\"token"')`,
      String.raw`pm.vault.get('a\"b\\c')`,
      String.raw`pm.vault.get("team\'s \\u005f")`,
      String.raw`pm.vault.get('a\x2fb\u005fc')`,
      String.raw`pm.vault.get('key\u{1F512}')`,
      String.raw`pm.vault.get('invalid\u{110000}')`,
    ];
    expect(postmanScriptCalls(source.join('\n'))?.map(call => call.argument)).toEqual([
      'team\'s "token"',
      'team\\"token"',
      'a"b\\c',
      "team's \\u005f",
      'a/b_c',
      'key🔒',
      undefined,
    ]);
  });

  it('handles local shadowing in blocks, functions and arrow functions', () => {
    const source = [
      '{ const pm = {}; pm.sendRequest(); }',
      'pm.sendRequest();',
      'function local(pm) { pm.visualizer.set("x"); }',
      'local(pm);',
      'const arrow = pm => pm.vault.get("hidden");',
      'pm.vault.get("visible");',
    ].join('\n');
    expect(postmanScriptCalls(source)).toEqual([
      { name: 'pm.sendRequest', line: 2 },
      { name: 'pm.vault.get', line: 6, argument: 'visible' },
    ]);
  });

  it('keeps duplicate calls and ignores request-flow execution calls', () => {
    expect(postmanScriptCalls([
      'pm.sendRequest("one"); pm.sendRequest("two");',
      'pm.execution.skipRequest();',
      'pm.execution.setNextRequest("next");',
    ].join('\n'))).toEqual([
      { name: 'pm.sendRequest', line: 1 },
      { name: 'pm.sendRequest', line: 1 },
    ]);
  });

  it('returns unknown for invalid syntax and no calls for empty scripts', () => {
    expect(postmanScriptCalls('pm.visualizer.set(')).toBeNull();
    expect(postmanScriptCalls('  \n')).toEqual([]);
  });
});
