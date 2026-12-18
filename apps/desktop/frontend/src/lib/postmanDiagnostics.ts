import { inheritedAuthSource, mergeCollectionSettings } from './collectionDefaults';
import { postmanVaultReferences } from './postman';
import { postmanScriptCalls } from './postmanScriptAnalysis';
import { postmanScriptSignature, type PostmanCollection, type PostmanIssue, type PostmanTarget } from './postmanReport';
import type { Collection, KVRow, SavedRequest } from './types/models';
import { asArray, asText, isRecord } from './utils';

type Owner = { name: string; path: string; source: string; target: PostmanTarget };
type ScriptFields = { preRequestScriptJs?: string; testScriptJs?: string };
type VaultUser = { name: string; method?: string; target: PostmanTarget; path?: string };
type VaultUses = Map<string, Map<string, VaultUser>>;
type Input = Record<string, unknown>;

function requestLink(request: SavedRequest, section?: PostmanTarget['section']): VaultUser {
  return { name: request.name, method: request.method, path: request.folderPath.join(' / '), target: { kind: 'request', id: request.id, section } };
}

function fileIssue(entry: { path: string; reason: string }): PostmanIssue {
  const name = entry.path.split('/').at(-1)!.replace(/\.request\.ya?ml$/i, '');
  const folder = entry.path.split('/').slice(0, -1).join(' / ');
  const request = /\.request\.ya?ml$/i.test(entry.path);
  const missing = entry.reason === 'Request has no URL';
  const protocol = /^(MQTT|Kafka|LLM|Data|MCP) requests (?:over stdio )?are not supported$/.exec(entry.reason)?.[1];
  const unknown = entry.reason === 'Missing $kind' || entry.reason.startsWith('Unknown item kind ');
  const type = protocol === 'MCP' ? 'MCP over stdio' : protocol;
  const reason = missing ? 'Request has no URL' : type ? `Unsupported ${type} import`
    : unknown ? 'Missing or unknown item kind' : 'Unreadable YAML file';
  return {
    kind: 'skipped', name, path: [folder, name].filter(Boolean).join(' / '), source: entry.path,
    where: [folder, missing ? 'Missing URL' : type ? `${type} request` : reason].filter(Boolean).join(' · '),
    title: missing ? 'This request has no URL' : type ? `${type} request skipped` : reason,
    body: missing ? 'No request was created because the URL is empty.'
      : type ? `The Postman v3 importer can’t read ${type} requests. No request was created.`
      : unknown ? 'Kurlo couldn’t identify the request type.' : 'Kurlo couldn’t read this file as a YAML mapping.',
    fix: missing ? 'Add a URL to the source file and import it separately, or create the request in its original folder.'
      : type ? `Review the source file and recreate this ${type} request manually if needed.`
      : 'Check the file structure and $kind in the source before importing again.',
    reason, skippedRequest: request && Boolean(missing || type || unknown), unknownTotal: request && !(missing || type || unknown),
  };
}

function addVaultUse(uses: VaultUses, variable: string, user: VaultUser) {
  const key = variable.trim();
  if (!key) return;
  let users = uses.get(key);
  if (!users) { users = new Map(); uses.set(key, users); }
  const id = JSON.stringify([user.target.kind, user.target.id, user.target.folderPath, user.target.section, user.target.phase]);
  users.set(id, user);
}

function vaultIssues(uses: VaultUses): PostmanIssue[] {
  return [...uses].map(([variable, users]) => {
    const related = [...users.values()];
    const folder = related[0].path;
    const shared = folder && related.every(user => user.path === folder) ? folder : 'Postman Vault';
    return {
      kind: 'review', name: 'Vault reference', where: `${variable} · ${related.length} location${related.length === 1 ? '' : 's'}`,
      path: `${shared} / ${variable}`, title: `Check the ${variable} variable`,
      body: `Kurlo kept the reference to ${variable}. It reads a variable with this name. The secret itself wasn’t imported.`,
      fix: 'Check the active environment. If the variable is missing, add it and link it to a secret provider.',
      reason: 'Postman Vault reference needs a secret provider', related,
      actions: [{ label: 'Open environment', target: { kind: 'activeEnvironment', id: '', variable } }],
    };
  });
}

function enabledValues(rows?: KVRow[]) {
  return rows?.filter(row => row.enabled).map(row => row.value) ?? [];
}

function canSend(request: SavedRequest, collection: Collection) {
  return mergeCollectionSettings(collection.defaults.settings, request.settings, request.settingsOverrides).allowSendRequest;
}

function checkScripts(fields: ScriptFields, owner: Owner, affected: SavedRequest[], collection: Collection, issues: PostmanIssue[], vault: VaultUses) {
  let total = 0;
  const { name, target, path, source } = owner;
  for (const [phase, code] of [['pre-request', fields.preRequestScriptJs], ['tests', fields.testScriptJs]] as const) {
    if (!code?.trim()) continue;
    total++;
    const script = { ...target, section: 'scripts' as const, phase };
    const phaseName = phase === 'tests' ? 'Tests' : 'Pre-request';
    const calls = code.length > 500_000 ? null : postmanScriptCalls(code);
    if (!calls) {
      issues.push({
        kind: 'review', name: 'Incomplete script check', where: `${name} · ${phaseName}`, path, source,
        title: 'This script could not be checked', body: 'Kurlo saved the code but could not analyze its syntax or size.',
        fix: 'Review the script before sending a request.', reason: 'Script could not be checked',
        ownerId: target.id, actions: [{ label: 'Open script', target: script }],
      });
      continue;
    }
    const byName = new Map<string, number[]>();
    for (const call of calls) {
      if (call.name === 'pm.vault.get') {
        if (call.argument) addVaultUse(vault, call.argument, { name, target: script });
        continue;
      }
      const lines = byName.get(call.name) ?? [];
      if (lines.at(-1) !== call.line) lines.push(call.line);
      byName.set(call.name, lines);
    }
    for (const [api, lines] of byName) {
      const network = api === 'pm.sendRequest';
      const visual = api === 'pm.visualizer.set';
      if (!network && !visual && api !== 'pm.vault.set' && api !== 'pm.vault.unset') continue;
      const impacted = network ? affected.filter(req => !canSend(req, collection)) : affected;
      if (network && !impacted.length) continue;
      const line = lines[0];
      const signature = postmanScriptSignature(phase, line, code);
      const actions: NonNullable<PostmanIssue['actions']> = [
        { label: network ? 'Review script' : 'Open script', target: { ...script, line, signature } },
      ];
      if (network && target.kind === 'request') actions.push({ label: 'Open settings', target: { ...target, section: 'settings' } });
      issues.push({
        kind: network ? 'review' : 'unsupported', name: api, where: `${name} · ${phaseName} · Line ${line}`, path, source,
        ownerId: target.id, location: `Scripts → ${phaseName}, ${lines.length === 1 ? 'line' : 'lines'} ${lines.join(', ')}`,
        title: network ? 'Script network access is off' : visual ? 'The visualization won’t render' : 'Vault writes are unavailable',
        body: network ? 'At import, Allow pm.sendRequest was off. The saved script cannot make its own HTTP calls with that setting.'
          : visual ? `The script was saved. Kurlo doesn’t provide pm.visualizer.set, so the call will fail if the script reaches line ${line}.`
          : `Kurlo saved the script, but ${api} rejects attempts to change secrets.`,
        fix: network ? 'Review the script and its destination. If you trust both, turn on Allow pm.sendRequest in the affected request’s Settings.'
          : visual ? 'Remove the visualization call. Keep the assertions and review the response body directly.'
          : 'Remove this call and manage the secret through its provider.',
        reason: network ? 'Script network access is disabled' : 'Unsupported Postman script API', actions,
        related: target.kind === 'request' ? undefined : impacted.map(req => requestLink(req, network ? 'settings' : undefined)),
      });
    }
  }
  return total;
}

function droppedEvents(events: unknown) {
  return asArray(events).filter(event => {
    if (!isRecord(event) || event.disabled === true) return false;
    const script = isRecord(event.script) ? event.script : {};
    const code = script.exec ?? event.exec;
    return (Array.isArray(code) ? code.join('') : asText(code)).trim() && !['prerequest', 'test'].includes(asText(event.listen).toLowerCase());
  }).length;
}

export type PostmanDiagnostics = ReturnType<typeof createPostmanDiagnostics>;

export function createPostmanDiagnostics(source: string) {
  const v3 = new WeakMap<object, { path: string; dropped: number }>();
  const fileIssues: PostmanIssue[] = [];
  const owners = new Map<string, Owner>();
  const issues: PostmanIssue[] = [];
  const authOwners = new Map<string, PostmanIssue>();

  function record(item: Input, target: PostmanTarget, name: string, parent: string[], position: string, raw: Input, auth: string) {
    const meta = v3.get(item);
    const path = [...parent, name].join(' / ');
    const owner = { target, name, path, source: meta?.path || [source, position].filter(Boolean).join(' · ') };
    owners.set(target.kind === 'folder' ? JSON.stringify(target.folderPath) : target.id, owner);
    const shared = { source: owner.source, path, ownerId: target.id };
    const type = isRecord(raw.auth) ? asText(raw.auth.type).toLowerCase() : '';
    if (type && auth === 'none' && type !== 'noauth' && type !== 'inherit') {
      const ntlm = type === 'ntlm';
      const issue: PostmanIssue = {
        ...shared, kind: 'unsupported', name: ntlm ? 'NTLM authentication' : 'Authentication method', where: `${name} · Auth`,
        title: ntlm ? 'NTLM settings were dropped' : 'Authentication settings were dropped',
        body: 'Kurlo saved this item with No auth. The Postman importer didn’t carry over the authentication settings.',
        fix: ntlm ? 'Open Auth and configure NTLM again before sending.' : 'Review Auth and choose an authentication method before sending.',
        reason: 'Unsupported authentication import', actions: [{ label: 'Open Auth', target: { ...target, section: 'auth' } }],
      };
      if (target.kind !== 'request') authOwners.set(JSON.stringify(target.folderPath ?? []), issue);
      issues.push(issue);
    }
    if (isRecord(raw.body) && asText(raw.body.mode).toLowerCase() === 'formdata') {
      for (const [index, row] of asArray(raw.body.formdata).entries()) {
        if (!isRecord(row) || row.type !== 'file' || !Array.isArray(row.src) || row.src.length < 2) continue;
        issues.push({
          ...shared, kind: 'skipped', name: 'Additional file paths', where: `${name} · Body · Row ${index + 1}`,
          title: 'Only the first file path was kept', body: `This field had ${row.src.length} paths. Kurlo kept the first path. The file contents were not included.`,
          fix: 'Check the first path and add a separate file row with the same field name for each remaining file.',
          reason: 'Extra file path skipped', actions: [{ label: 'Open Body', target: { ...target, section: 'body' } }],
        });
      }
    }
    const dropped = meta?.dropped ?? droppedEvents(item.event) + (item !== raw ? droppedEvents(raw.event) : 0);
    if (dropped) issues.push({
      ...shared, kind: 'skipped', name: 'Unsupported script event', where: `${name} · Scripts`,
      title: 'Script event skipped', body: `${dropped} active script event${dropped === 1 ? ' has' : 's have'} no matching phase in this importer.`,
      fix: 'Review the source and move compatible code to Pre-request or Tests.', reason: 'Unsupported script event',
    });
  }

  return {
    record,
    registerV3(item: Input, path: string, doc: Input) {
      const scripts = asArray(doc.scripts).filter(entry => isRecord(entry) && asText(entry.code).trim()).length;
      v3.set(item, { path, dropped: Math.max(0, scripts - asArray(item.event).length) });
    },
    addSkipped(position: string, reason: string, name = 'Collection entry', parent: string[] = []) {
      const missing = reason === 'Request has no URL';
      issues.push({
        kind: 'skipped', name, where: [...parent, reason].join(' · '), path: [...parent, name].join(' / '),
        title: reason, body: 'Kurlo skipped this entry because it has no usable request or URL.',
        fix: 'Correct the source or create the request manually. Reimporting the whole file can create duplicates.',
        reason, source: `${source} · ${position}`, skippedRequest: missing, unknownTotal: !missing,
      });
    },
    addFileSkips(skipped: { path: string; reason: string }[]) {
      for (const entry of skipped) fileIssues.push(fileIssue(entry));
    },
    skipped: () => fileIssues.splice(0),
    async collection(collection: Collection, requests: SavedRequest[]) {
      const vault = new Map<string, Map<string, VaultUser>>();
      const grouped = new Map<string, SavedRequest[]>();
      const folderKeys = new Set((collection.folderDefaults ?? []).map(folder => JSON.stringify(folder.path)));
      const importedRequests: PostmanCollection['requests'] = [];
      let scripts = 0;
      for (const request of requests) {
        const { id, name, folderPath, method } = request;
        const owner = owners.get(id) ?? { name, path: [...folderPath, name].join(' / '), source, target: { kind: 'request' as const, id } };
        if (folderKeys.size) {
          for (let i = 1; i <= folderPath.length; i++) {
            const key = JSON.stringify(folderPath.slice(0, i));
            if (!folderKeys.has(key)) continue;
            const children = grouped.get(key) ?? [];
            children.push(request);
            grouped.set(key, children);
          }
        }
        let auth = request.auth;
        if (auth.type === 'inherit') {
          const inherited = inheritedAuthSource(collection, folderPath);
          const path = inherited.kind === 'folder' ? inherited.folder.path : [];
          const issue = authOwners.get(JSON.stringify(path));
          if (issue) (issue.related ??= []).push(requestLink(request, 'auth'));
          auth = inherited.kind === 'folder' ? inherited.folder.auth : collection.defaults.auth;
        }
        const check = (section: PostmanTarget['section'], values: unknown) => {
          for (const variable of postmanVaultReferences(values)) addVaultUse(vault, variable, requestLink(request, section));
        };
        check('auth', auth);
        check('params', [request.url, enabledValues(request.params), enabledValues(request.pathParams)]);
        check('body', [request.bodyContent, enabledValues(request.formRows)]);
        check('variables', enabledValues(request.vars));
        check('headers', enabledValues(request.headers));
        const count = checkScripts(request, owner, [request], collection, issues, vault);
        scripts += count;
        importedRequests.push({ id, name, folderPath, method, scripts: count, examples: request.examples?.length ?? 0 });
      }
      const root = owners.get(collection.id);
      if (root) {
        scripts += checkScripts(collection.defaults, root, requests, collection, issues, vault);
        for (const key of postmanVaultReferences(enabledValues(collection.defaults.variables))) {
          addVaultUse(vault, key, { name: root.name, target: { ...root.target, section: 'variables' } });
        }
      }
      for (const folder of collection.folderDefaults ?? []) {
        const key = JSON.stringify(folder.path);
        const owner = owners.get(key);
        if (owner) scripts += checkScripts(folder, owner, grouped.get(key) ?? [], collection, issues, vault);
      }
      const result: PostmanCollection = { id: collection.id, name: collection.name, folders: collection.folderPaths ?? [],
        scripts, variables: collection.defaults.variables.filter(row => row.key.trim()).length, requests: importedRequests };
      owners.clear();
      authOwners.clear();
      return { collection: result, issues: issues.splice(0).concat(vaultIssues(vault)) };
    },
  };
}
