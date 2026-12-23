import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { CompletionContext } from '@codemirror/autocomplete';
import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { SCRIPT_LEVEL_SEPARATOR } from '../../lib/collectionDefaults';
import { scriptMembers, scriptRoots } from '../../lib/scriptApi';
import { completeScript, type ScriptScope } from '../../lib/scriptCompletion';

const requestTargets = () => [
  { id: 'req-login', name: 'Login', folderPath: ['Auth'] },
  { id: 'req-orders-a', name: 'List orders', folderPath: ['Shop'] },
  { id: 'req-orders-b', name: 'List orders', folderPath: ['Shop Copy'] },
  { id: 'req-root', name: "Bob's cart", folderPath: [] },
];

function complete(source: string, tests = true) {
  const pos = source.indexOf('|');
  const state = EditorState.create({ doc: source.slice(0, pos) + source.slice(pos + 1), extensions: [javascript()] });
  const names = (scope: ScriptScope) => scope === 'requests' ? ["Login user's account"] : ['baseUrl', 'baseUrl'];
  return completeScript(new CompletionContext(state, pos, true), { tests, names, requestTargets });
}

function applied(source: string, label: string, detail?: string) {
  const result = complete(source)!;
  const doc = source.replaceAll('|', '');
  const option = result.options.find(item => item.label === label && (detail === undefined || item.detail === detail))!;
  return doc.slice(0, result.from) + option.apply + doc.slice(result.to);
}

function labels(source: string, tests = true) {
  return complete(source, tests)?.options.map(item => item.label) ?? [];
}

describe('script completions', () => {
  it('matches the members exposed by the embedded JavaScript runtime', () => {
    const source = readFileSync(new URL('../../../../internal/script/engine_javascript.go', import.meta.url), 'utf8');
    const prelude = source.split('const jsPrelude = `')[1].split('\n`')[0];
    const host = {
      hasResponse: true, resHeadersJSON: () => '{}', resBody: () => '', resCode: () => 200,
      resStatus: () => 'OK', resTime: () => 1, reqGetAuth: () => ({ type: 'bearer', values: {} }),
      reqGetBodyMode: () => 'formdata',
    };
    const pm = runInNewContext(prelude + '\npm', { __kurloHost: host });
    const groups = {
      pm, 'pm.request': pm.request, 'pm.response': pm.response, 'pm.response.headers': pm.response.headers,
      'pm.request.body': pm.request.body, 'pm.request.body.formdata': pm.request.body.formdata,
      'pm.request.auth.parameters()': pm.request.auth.parameters(), assertion: Object.getPrototypeOf(pm.expect(1)),
      ...Object.fromEntries(['params', 'headers', 'pathVariables'].map(key => ['pm.request.' + key, pm.request[key]])),
      ...Object.fromEntries(['crypto', 'variables', 'globals', 'collectionVariables', 'environment', 'info', 'iterationData', 'execution', 'cookies'].map(key => ['pm.' + key, pm[key]])),
    };
    for (const [group, value] of Object.entries(groups)) {
      const keys = Object.getOwnPropertyNames(value).filter(key => key !== 'constructor');
      expect([...scriptMembers(group)!.keys()].sort(), group).toEqual(keys.sort());
    }
    const globals = runInNewContext(prelude + '\n({ _, console, CryptoJS })', { __kurloHost: host });
    const runtime = {
      _: globals._, console: globals.console, CryptoJS: globals.CryptoJS, 'CryptoJS.enc': globals.CryptoJS.enc,
      ...Object.fromEntries(['Hex', 'Base64', 'Utf8'].map(key => [`CryptoJS.enc.${key}`, globals.CryptoJS.enc[key]])),
    };
    for (const [group, value] of Object.entries(runtime)) {
      const keys = Object.getOwnPropertyNames(value).filter(key => !key.startsWith('__'));
      expect([...scriptMembers(group)!.keys()].sort(), group).toEqual(keys.sort());
    }
  });

  it('lists timers the sandbox defines and joins scripts with the separator it expects', () => {
    const source = readFileSync(new URL('../../../../internal/script/engine_javascript.go', import.meta.url), 'utf8');
    const loop = readFileSync(new URL('../../../../internal/script/event_loop.go', import.meta.url), 'utf8');
    for (const name of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']) {
      expect(source).toContain(`    ${name}: `);
      expect(scriptRoots.map(root => root.name)).toContain(name);
    }
    expect(loop).toContain(`= \`${SCRIPT_LEVEL_SEPARATOR}\``);
    expect(labels('setT|')).toEqual(['setTimeout']);
    expect(labels('Promise.|')).toContain('all');
    expect(labels('pm.sendRequest(url).|')).toContain('then');
  });

  it('completes the built-in globals the sandbox provides', () => {
    expect(labels('console.|')).toEqual(['log', 'info', 'warn', 'error', 'debug']);
    expect(labels('JSON.|')).toEqual(['parse', 'stringify']);
    expect(labels('Math.fl|')).toContain('floor');
    expect(labels('Object.|')).toContain('entries');
    expect(labels('Array.|')).toContain('isArray');
    expect(labels('_.|')).toContain('groupBy');
    expect(labels('_.|')).not.toContain('debounce');
    expect(labels('CryptoJS.SHA256(body).|')).toEqual(['toString']);
    expect(labels('CryptoJS.enc.|')).toEqual(['Hex', 'Base64', 'Utf8']);
    expect(labels('CryptoJS.enc.Utf8.|')).toEqual(['stringify', 'parse']);
    expect(labels('JSON.parse(text).|')).toEqual([]);
    expect(labels('items.|')).toEqual([]);
    expect(labels('Cry|')).toEqual(['CryptoJS']);
    expect(labels('co|')).toEqual(['console']);
    expect(labels('a|')).toEqual(['Array', 'atob']);
    expect(labels('p|')).toEqual(['pm', 'Promise']);
    expect(labels('xyz|')).toEqual([]);
  });

  it('resolves nested members, calls, optional chains and hook-specific fields', () => {
    expect(labels('pm.|', false)).not.toContain('response');
    expect(labels('pm.response.|')).toContain('llm');
    expect(labels('pm.request.auth.parameters().|')).toContain('toJSON');
    expect(labels('pm.expect(\n  pm.response.json()\n).to.have.|')).toContain('jsonSchema');
    expect(labels('pm.request.body.formdata?.|')).toContain('upsert');
    expect(labels('pm.sendRequest(url).|', false)).toContain('body');
    expect(labels('console.log("pm.request.|")')).toEqual([]);
    expect(labels('// pm.|')).toEqual([]);
    expect(labels('other.pm.|')).toEqual([]);
    expect(labels('pm.request.body.json().|')).toEqual([]);
  });

  it('completes request names in setNextRequest and inserts the ID when a name repeats', () => {
    expect(complete('pm.execution.setNextRequest("|")')!.options.map(item => [item.label, item.detail])).toEqual([
      ['Login', 'Auth'], ['List orders', 'Shop · ID'], ['List orders', 'Shop Copy · ID'], ["Bob's cart", 'request'],
    ]);
    expect(labels('postman.setNextRequest("or|")')).toEqual(['List orders', 'List orders']);
    expect(complete('pm.execution.setNextRequest("orders-b|")')!.options.map(item => item.detail)).toEqual(['Shop Copy · ID']);
    expect(applied('pm.execution.setNextRequest("Lo|")', 'Login')).toBe('pm.execution.setNextRequest("Login")');
    expect(applied('pm.execution.setNextRequest("|', 'List orders', 'Shop Copy · ID')).toBe('pm.execution.setNextRequest("req-orders-b"');
    expect(applied("postman.setNextRequest('|')", "Bob's cart")).toBe("postman.setNextRequest('Bob\\'s cart')");
    expect(labels('pm.execution.setNextRequest(`${x}|`)')).toEqual([]);
    expect(labels('pm.environment.setNextRequest("|")')).toEqual([]);
  });

  it('completes only relevant string arguments and replaces their contents safely', () => {
    expect(labels('pm.environment.set("x", "|")')).toEqual([]);
    expect(labels('pm.sendRequest("|")')).toEqual([]);
    expect(labels('pm.environment.get(\n"ba|se")')).toEqual(['baseUrl']);
    expect(labels('pm.variables.replaceIn("{{bas|}}")')).toEqual(['baseUrl']);
    expect(labels('pm.expect(pm.info.requestName).to.eql("Lo|")')).toEqual(["Login user's account"]);
    const s = "pm.info.requestName !== 'Lo|gin'";
    const result = complete(s)!;
    const doc = s.slice(0, s.indexOf('|')) + s.slice(s.indexOf('|') + 1);
    expect(doc.slice(0, result.from) + result.options[0].apply + doc.slice(result.to)).toBe("pm.info.requestName !== 'Login user\\'s account'");
  });
});
