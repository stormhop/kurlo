export interface ScriptMember {
  name: string;
  signature: string;
  example: string;
  type: 'method' | 'property';
  result?: string;
}

const catalog = new Map<string, Map<string, ScriptMember>>();

function group(owner: string, receiver = owner) {
  const members = new Map<string, ScriptMember>();
  catalog.set(owner, members);
  return {
    property(name: string, type: string, example = `pm.log(${receiver}.${name})`, result?: string) {
      members.set(name, { name, signature: `${receiver}.${name}: ${type}`, example, type: 'property', result });
    },
    method(names: string, parameters: string, returns: string, args: string, result?: string) {
      for (const name of names.split(' ')) {
        members.set(name, { name, signature: `${receiver}.${name}(${parameters}): ${returns}`, example: `${receiver}.${name}(${args})`, type: 'method', result });
      }
    },
  };
}

const pm = group('pm');
for (const [name, example] of Object.entries({
  variables: 'pm.variables.replaceIn("{{baseUrl}}/users")', environment: 'pm.environment.get("baseUrl")',
  globals: 'pm.globals.get("runId")', collectionVariables: 'pm.collectionVariables.get("version")',
  iterationData: 'pm.iterationData.get("userId")', vault: 'const token = await pm.vault.get("apiToken")', cookies: 'pm.cookies.names()', crypto: 'pm.crypto.uuid()',
  request: 'pm.log(pm.request.url)', response: 'pm.log(pm.response.code)', info: 'pm.log(pm.info.requestName)',
  execution: 'if (!pm.environment.get("baseUrl")) pm.execution.skipRequest()',
})) pm.property(name, 'object', example, `pm.${name}`);
pm.method('expect', 'value', 'Assertion', 'pm.info.requestName', 'assertion');
pm.method('test', 'name, callback', 'void', '"URL is set", () => pm.expect(pm.request.url).to.be.ok');
pm.method('log', '...values', 'void', 'pm.info.requestName');
pm.method('sendRequest', 'urlOrOptions, callback?', 'Promise<Response> | callback result', '"https://api.example.com/status"', 'sentResponse');

for (const scope of ['variables', 'environment', 'globals', 'collectionVariables']) {
  const vars = group(`pm.${scope}`);
  vars.method('get', 'key', 'string | undefined', '"baseUrl"');
  vars.method('set', 'key, value', 'void', '"baseUrl", "https://api.example.com"');
  vars.method('unset', 'key', 'void', '"baseUrl"');
  vars.method('clear', '', 'void', '');
  if (scope === 'variables') vars.method('replaceIn', 'text', 'string', '"{{baseUrl}}/users"');
}
group('pm.iterationData').method('get', 'key', 'string | undefined', '"userId"');
const vault = group('pm.vault', 'await pm.vault');
vault.method('get', 'key', 'Promise<string | undefined>', '"apiToken"');
const cookies = group('pm.cookies');
cookies.method('get', 'name', 'string | undefined', '"session"');
cookies.method('has', 'name', 'boolean', '"session"');
cookies.method('names', '', 'string[]', '');
const execution = group('pm.execution');
execution.method('skipRequest', '', 'void', '');
execution.method('setNextRequest', 'nameOrId', 'void', '"Login"');
execution.method('runRequest', 'nameOrId, options?', 'Promise<Response | null>', '"Login", { variables: { user: "demo" } }', 'sentResponse');
const info = group('pm.info');
info.property('requestName', 'string', 'if (pm.info.requestName === "Login") pm.log("Signing in")');
info.property('eventName', '"prerequest" | "test"');
info.property('iteration', 'number');
info.property('iterationCount', 'number');

const crypto = group('pm.crypto');
crypto.method('md5 sha1 sha256 sha384 sha512', 'data, encoding?', 'string', 'pm.request.body.raw');
crypto.method('hmacSha1 hmacSha256 hmacSha384 hmacSha512', 'data, key, encoding?', 'string', 'pm.request.body.raw, pm.environment.get("secret")');
crypto.method('hash', 'algorithm, data, encoding?', 'string', '"sha256", pm.request.body.raw');
crypto.method('hmac', 'algorithm, data, key, encoding?', 'string', '"sha256", pm.request.body.raw, pm.environment.get("secret")');
crypto.method('base64Encode', 'data', 'string', '"hello"');
crypto.method('base64Decode', 'data', 'string', '"aGVsbG8="');
crypto.method('randomHex', 'bytes?', 'string', '16');
crypto.method('uuid', '', 'string', '');

const req = group('pm.request');
req.property('method', 'string');
req.property('url', 'string');
req.method('set_url setUrl', 'url', 'void', '"https://api.example.com/users"');
req.method('setBody', 'value', 'void', '{ active: true }');
for (const [name, key] of [['headers', 'Accept'], ['params', 'page'], ['pathVariables', 'id']]) {
  const receiver = `pm.request.${name}`;
  req.property(name, 'object', `${receiver}.get("${key}")`, receiver);
  const fields = group(receiver);
  fields.method('get', 'key', 'string | undefined', `"${key}"`);
  fields.method('set', 'key, value', 'void', `"${key}", "${name === 'headers' ? 'application/json' : '1'}"`);
  if (name === 'pathVariables') {
    fields.method('has', 'key', 'boolean', '"id"');
    fields.method('toObject', '', 'object', '');
  } else fields.method('unset', 'key', 'void', `"${key}"`);
  if (name === 'headers') fields.method('add', 'header', 'void', '{ key: "Accept", value: "application/json" }');
}
req.property('auth', 'object', 'pm.request.auth.parameters().all()', 'pm.request.auth');
const auth = group('pm.request.auth');
auth.property('type', 'string');
auth.method('parameters', '', 'ParameterList', '', 'pm.request.auth.parameters()');
req.property('body', 'object', 'pm.request.body.json()', 'pm.request.body');
const body = group('pm.request.body');
body.property('raw', 'string');
body.property('mode', 'string');
body.method('update', 'value', 'void', '{ active: true }');
body.method('toString', '', 'string', '');
body.method('json', '', 'JSON', '');
const authTypes = ['bearer', 'basic', 'digest', 'ntlm', 'apikey', 'awsv4', 'oauth1', 'oauth2', 'jwt', 'noauth'];
for (const kind of authTypes) {
  auth.property(kind, 'ParameterList | undefined', `pm.request.auth.${kind}?.all()`, `pm.request.auth.${kind}`);
}
for (const kind of ['formdata', 'urlencoded']) body.property(kind, 'FieldList | undefined', `pm.request.body.${kind}?.all()`, `pm.request.body.${kind}`);
for (const receiver of [...['parameters()', ...authTypes].map(kind => `pm.request.auth.${kind}`), 'pm.request.body.formdata', 'pm.request.body.urlencoded']) {
  const list = group(receiver);
  const form = receiver.startsWith('pm.request.body.');
  const key = form ? 'scope' : 'token';
  list.method('get', 'key', 'value | undefined', `"${key}"`);
  list.method('has', 'key', 'boolean', `"${key}"`);
  list.method('one', 'key', 'entry | undefined', `"${key}"`, form ? 'formEntry' : 'authEntry');
  list.method('all toJSON', '', 'entry[]', '');
  list.method('count', '', 'number', '');
  list.method('each', 'callback', 'void', 'entry => pm.log(entry.key)');
  list.method('toObject', '', 'object', '');
  if (form) {
    list.method('add upsert', 'fieldOrKey, value?', 'void', '{ key: "scope", value: "read" }');
    list.method('remove', 'keyOrPredicate', 'void', '"scope"');
    list.method('clear', '', 'void', '');
  }
}
for (const [owner, receiver] of [['formEntry', 'pm.request.body.formdata.one("scope")'], ['authEntry', 'pm.request.auth.parameters().one("token")']]) {
  const entry = group(owner, receiver);
  for (const key of ['key', 'value', 'type']) entry.property(key, key === 'value' ? 'value' : 'string');
  if (owner === 'formEntry') {
    entry.property('disabled', 'boolean | undefined');
    entry.property('fileName', 'string | undefined');
    entry.property('contentType', 'string | undefined');
  }
}

for (const owner of ['pm.response', 'sentResponse']) {
  const sent = owner === 'sentResponse';
  const receiver = sent ? 'pm.sendRequest("https://api.example.com/status")' : owner;
  const res = group(owner, receiver);
  for (const name of ['code', 'responseTime', 'time', 'size']) res.property(name, 'number');
  res.property('status', 'string');
  res.property('headers', 'object', `${receiver}.headers.get("Content-Type")`, `${owner}.headers`);
  group(`${owner}.headers`, `${receiver}.headers`).method('get', 'name', 'string | undefined', '"Content-Type"');
  res.property('to', 'Assertion', `${receiver}.to.have.status(200)`, 'assertion');
  res.method('json', '', 'JSON', '');
  res.method('text', '', 'string', '');
  if (sent) {
    res.method('body', '', 'string', '');
    res.method('then', 'onResponse, onError?', 'Promise', 'res => pm.environment.set("status", String(res.code))');
    res.method('catch', 'onError', 'Promise', 'error => pm.log(error.message)');
  }
  else {
    res.property('body', 'string');
    res.method('llm', '', 'AI response', '', 'pm.response.llm()');
  }
}
const llm = group('pm.response.llm()');
for (const name of ['text', 'thinking', 'stopReason', 'model', 'error']) llm.property(name, 'string');
for (const name of ['steps', 'toolCalls']) llm.property(name, 'object[]');
for (const [name, keys] of [['usage', ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning', 'cost']], ['timing', ['firstToken', 'total']]] as const) {
  const path = `pm.response.llm().${name}`;
  llm.property(name, 'object', `pm.log(${path}.${keys[0]})`, path);
  const fields = group(path);
  for (const key of keys) fields.property(key, 'number');
  if (name === 'usage') fields.property('costCurrency', 'string');
}

const assertion = group('assertion', 'pm.expect(value)');
for (const name of 'to be been is that which and has have with of same but does still at not deep all any'.split(' ')) {
  assertion.property(name, 'Assertion', `pm.expect(value).${name}.equal(expected)`, 'assertion');
}
for (const name of 'ok true false null undefined exist empty NaN finite'.split(' ')) {
  assertion.property(name, 'Assertion', `pm.expect(value).to.be.${name}`, 'assertion');
}
for (const name of 'info success redirection clientError serverError error accepted badRequest unauthorized forbidden notFound rateLimited withBody json html'.split(' ')) {
  assertion.property(name, 'Assertion', `pm.response.to.be.${name}`, 'assertion');
}
assertion.method('equal equals eq eql eqls', 'expected', 'Assertion', 'expected', 'assertion');
assertion.method('a an', 'type', 'Assertion', '"string"', 'assertion');
assertion.method('include includes contain contains', 'expected', 'Assertion', '"active"', 'assertion');
assertion.method('property', 'name, value?', 'Assertion', '"id"', 'assertion');
assertion.method('keys key', '...keys', 'Assertion', '"id", "name"', 'assertion');
assertion.method('lengthOf length', 'length', 'Assertion', '2', 'assertion');
assertion.method('above gt greaterThan below lt lessThan least most', 'number', 'Assertion', '100', 'assertion');
assertion.method('within', 'min, max', 'Assertion', '1, 10', 'assertion');
assertion.method('match', 'pattern', 'Assertion', '/active/i', 'assertion');
assertion.method('oneOf', 'values', 'Assertion', '[200, 201]', 'assertion');
assertion.method('jsonSchema', 'schema', 'Assertion', '{ type: "object", required: ["id"] }', 'assertion');
assertion.method('jsonBody', 'pathOrObject?, value?', 'Assertion', '"user.id", 1', 'assertion');
assertion.method('status', 'code', 'Assertion', '200', 'assertion');
assertion.method('header', 'name', 'Assertion', '"Content-Type"', 'assertion');

const consoleApi = group('console');
consoleApi.method('log info warn error debug', '...values', 'void', '"token", pm.environment.get("token")');

const json = group('JSON');
json.method('parse', 'text, reviver?', 'any', 'pm.response.text()');
json.method('stringify', 'value, replacer?, space?', 'string', 'pm.response.json(), null, 2');

const math = group('Math');
math.method('floor ceil round trunc abs sign sqrt cbrt log log10 log2 exp', 'x', 'number', '4.7');
math.method('max min hypot', '...values', 'number', '1, 5, 3');
math.method('pow', 'base, exponent', 'number', '2, 10');
math.method('random', '', 'number', '');
for (const name of ['PI', 'E', 'LN2', 'LN10', 'SQRT2']) math.property(name, 'number');

const object = group('Object');
object.method('keys', 'object', 'string[]', 'pm.response.json()');
object.method('values', 'object', 'any[]', 'pm.response.json()');
object.method('entries', 'object', '[string, any][]', 'pm.response.json()');
object.method('fromEntries', 'entries', 'object', '[["id", 1]]');
object.method('assign', 'target, ...sources', 'object', '{}, defaults, overrides');
object.method('freeze', 'object', 'object', '{ id: 1 }');

const array = group('Array');
array.method('isArray', 'value', 'boolean', 'pm.response.json()');
array.method('from', 'iterable, mapFn?', 'any[]', '{ length: 3 }, (_, i) => i');
array.method('of', '...items', 'any[]', '1, 2, 3');

const number = group('Number');
number.method('isInteger isFinite isNaN isSafeInteger', 'value', 'boolean', 'pm.response.json().id');
number.method('parseInt', 'text, radix?', 'number', '"42", 10');
number.method('parseFloat', 'text', 'number', '"4.2"');
for (const name of ['MAX_SAFE_INTEGER', 'MIN_SAFE_INTEGER', 'EPSILON']) number.property(name, 'number');

const date = group('Date');
date.method('now', '', 'number', '');
date.method('parse', 'text', 'number', '"2026-01-01T00:00:00Z"');
date.method('UTC', 'year, month, day?, hours?, minutes?, seconds?', 'number', '2026, 0, 1');

const promise = group('Promise');
promise.method('all allSettled race any', 'promises', 'Promise', '[pm.sendRequest(firstUrl), pm.sendRequest(secondUrl)]');
promise.method('resolve reject', 'value?', 'Promise', '"ready"');

const lodash = group('_');
const lodashMethods: [string, string, string, string][] = [
  ['get', 'object, path, fallback?', 'any', 'pm.response.json(), "user.roles[0]", "guest"'],
  ['set', 'object, path, value', 'object', 'body, "user.name", "Ada"'],
  ['has', 'object, path', 'boolean', 'pm.response.json(), "user.id"'],
  ['isNil isEmpty isArray isObject isString isNumber isFunction', 'value', 'boolean', 'pm.response.json().items'],
  ['keys', 'object', 'string[]', 'pm.response.json()'],
  ['values', 'object', 'any[]', 'pm.response.json()'],
  ['isEqual', 'value, other', 'boolean', 'pm.response.json(), expected'],
  ['size', 'collection', 'number', 'pm.response.json().items'],
  ['pick omit', 'object, ...paths', 'object', 'pm.response.json(), "id", "name"'],
  ['merge assign defaults', 'object, ...sources', 'object', '{}, defaults, overrides'],
  ['cloneDeep', 'value', 'any', 'pm.response.json()'],
  ['map filter reject find findIndex some every forEach each', 'collection, iteratee', 'any', 'pm.response.json().items, "id"'],
  ['reduce', 'collection, iteratee, accumulator', 'any', 'items, (sum, item) => sum + item.price, 0'],
  ['includes contains', 'collection, value', 'boolean', '["admin", "user"], "admin"'],
  ['uniq compact flatten flattenDeep head first last sample', 'array', 'any', 'pm.response.json().items'],
  ['uniqBy sortBy groupBy countBy keyBy maxBy minBy sumBy', 'collection, iteratee', 'any', 'pm.response.json().items, "type"'],
  ['chunk', 'array, size', 'any[][]', 'pm.response.json().items, 10'],
  ['sum', 'array', 'number', '[1, 2, 3]'],
  ['difference intersection', 'array, values', 'any[]', '[1, 2, 3], [2]'],
  ['range', 'start, end?, step?', 'number[]', '0, 10, 2'],
  ['times', 'n, iteratee?', 'any[]', '3, i => i * 2'],
  ['toPairs', 'object', '[string, any][]', '{ id: 1 }'],
  ['fromPairs', 'pairs', 'object', '[["id", 1]]'],
  ['trim capitalize upperFirst', 'text', 'string', '" hello "'],
  ['random', 'min?, max?', 'number', '1, 100'],
];
for (const [names, parameters, returns, args] of lodashMethods) lodash.method(names, parameters, returns, args);

const cryptoJs = group('CryptoJS');
cryptoJs.method('MD5 SHA1 SHA256 SHA384 SHA512', 'message', 'WordArray', 'pm.request.body.raw', 'CryptoJS.WordArray');
cryptoJs.method('HmacMD5 HmacSHA1 HmacSHA256 HmacSHA384 HmacSHA512', 'message, key', 'WordArray', 'pm.request.body.raw, pm.environment.get("secret")', 'CryptoJS.WordArray');
cryptoJs.property('enc', 'object', 'CryptoJS.SHA256("text").toString(CryptoJS.enc.Base64)', 'CryptoJS.enc');
const encoders = group('CryptoJS.enc');
for (const name of ['Hex', 'Base64', 'Utf8']) {
  encoders.property(name, 'Encoder', `CryptoJS.SHA256("text").toString(CryptoJS.enc.${name})`, `CryptoJS.enc.${name}`);
  const encoder = group(`CryptoJS.enc.${name}`);
  encoder.method('stringify', 'wordArray', 'string', 'CryptoJS.SHA256("text")');
  if (name === 'Utf8') encoder.method('parse', 'text', 'WordArray', '"text"', 'CryptoJS.WordArray');
}
group('CryptoJS.WordArray', 'CryptoJS.SHA256("text")').method('toString', 'encoder?', 'string', 'CryptoJS.enc.Hex');

export const scriptRoots: readonly ScriptMember[] = [
  { name: 'pm', signature: 'pm', example: 'pm.log(pm.info.requestName)', type: 'property' },
  { name: 'console', signature: 'console', example: 'console.log(pm.info.requestName)', type: 'property' },
  { name: 'JSON', signature: 'JSON', example: 'JSON.parse(pm.response.text())', type: 'property' },
  { name: 'Math', signature: 'Math', example: 'Math.round(pm.response.responseTime / 1000)', type: 'property' },
  { name: 'Object', signature: 'Object', example: 'Object.keys(pm.response.json())', type: 'property' },
  { name: 'Array', signature: 'Array', example: 'Array.isArray(pm.response.json())', type: 'property' },
  { name: 'Number', signature: 'Number', example: 'Number.parseInt(pm.environment.get("page"), 10)', type: 'property' },
  { name: 'Date', signature: 'Date', example: 'pm.environment.set("now", String(Date.now()))', type: 'property' },
  { name: 'Promise', signature: 'Promise', example: 'await new Promise(resolve => setTimeout(resolve, 1000))', type: 'property' },
  { name: 'setTimeout', signature: 'setTimeout(callback, ms, ...args): number', example: 'await new Promise(resolve => setTimeout(resolve, 1000))', type: 'method' },
  { name: 'clearTimeout', signature: 'clearTimeout(id): void', example: 'clearTimeout(timer)', type: 'method' },
  { name: 'setInterval', signature: 'setInterval(callback, ms, ...args): number', example: 'const timer = setInterval(() => pm.log("waiting"), 1000)', type: 'method' },
  { name: 'clearInterval', signature: 'clearInterval(id): void', example: 'clearInterval(timer)', type: 'method' },
  { name: '_', signature: '_ (lodash)', example: '_.get(pm.response.json(), "user.id")', type: 'property' },
  { name: 'CryptoJS', signature: 'CryptoJS', example: 'CryptoJS.SHA256("text").toString(CryptoJS.enc.Base64)', type: 'property' },
  { name: 'atob', signature: 'atob(encoded): string', example: 'atob("aGVsbG8=")', type: 'method' },
  { name: 'btoa', signature: 'btoa(text): string', example: 'btoa("hello")', type: 'method' },
  { name: 'require', signature: 'require(name): module', example: 'const _ = require("lodash")', type: 'method' },
];

const rootNames = new Set(scriptRoots.map(root => root.name));

export function isScriptRoot(name: string) {
  return rootNames.has(name) && catalog.has(name);
}

export function scriptMembers(owner: string) {
  return catalog.get(owner);
}
