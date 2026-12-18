import { makeCollection, normalizeEnvironment } from '../../normalizers';
import { isRecord } from '../../utils';
import { postmanCollectionBundle, postmanVariableBundle, postmanVaultReferences, type PostmanVariableBundle } from '../../postman';
import { postmanV3FromFiles, type PostmanV3File } from '../../postmanV3';
import { createPostmanDiagnostics } from '../../postmanDiagnostics';
import type { PostmanIssue, PostmanSource, PostmanTarget } from '../../postmanReport';
import type { KVRow } from '../../types/models';
import { mergeGlobalRowsWithImportedRows } from './globals';
import type { ImportDestination, ImportExportHost } from './importExport';

export type PostmanInput = { name: string; text: string } | { name: string; files: PostmanV3File[]; single?: boolean };

function variableIssues(source: PostmanSource, bundle: PostmanVariableBundle, target: PostmanTarget, rows: KVRow[]) {
  const name = bundle.scope === 'globals' ? 'Globals' : bundle.name;
  const actions = [{ label: target.kind === 'globals' ? 'Open Globals' : 'Open environment', target }];
  for (const index of bundle.skippedRows ?? []) {
    source.issues.push({
      kind: 'skipped', name: 'Missing variable key', where: `${name} · Row ${index}`, path: `${name} / Row ${index}`,
      source: bundle.sourcePath, title: 'Variable skipped', body: 'This entry had no variable name.',
      fix: 'Add the variable with a non-empty key.', reason: 'Missing variable key', actions,
    });
  }
  for (const variable of postmanVaultReferences(rows.filter(row => row.enabled).map(row => row.value))) {
    source.issues.push({
      kind: 'review', name: 'Vault reference', where: `${name} · ${variable}`, path: name,
      source: bundle.sourcePath, title: `Check the ${variable} variable`,
      body: 'The reference was imported without the secret stored in Postman Vault.',
      fix: 'Check the active environment. Add the variable if needed and link it to a secret provider.',
      actions: [{ label: 'Open environments', target: { kind: 'activeEnvironment', id: '', variable } }],
      reason: 'Vault reference to check',
    });
  }
}

function globalRows(rows: KVRow[]) {
  const result = new Map<string, KVRow>();
  for (const row of rows) {
    const key = row.key.trim();
    if (key && !result.has(key)) result.set(key, row);
  }
  return result;
}

function recordGlobals(source: PostmanSource, bundle: PostmanVariableBundle, previous: KVRow[], saved: KVRow[]) {
  const before = globalRows(previous);
  const after = globalRows(saved);
  const keys = new Set(bundle.values.map(row => row.key.trim()).filter(Boolean));
  const rows: KVRow[] = [];
  const recorded = new Map(source.globals.map(row => [row.key, row]));
  for (const key of keys) {
    const old = before.get(key);
    const row = after.get(key);
    const actions = [{ label: 'Open Globals', target: { kind: 'globals' as const, id: '', variable: key } }];
    if (!row) {
      source.issues.push({
        kind: 'skipped', name: 'Global variable skipped', where: key, path: `Globals / ${key}`,
        title: 'The global variable limit was reached', body: 'There was no room for this key in Globals.',
        fix: 'Remove unused global variables and add this key manually.', reason: 'Global variable limit reached', actions,
      });
      continue;
    }
    const changed = old && (old.value !== row.value || old.enabled !== row.enabled || old.description !== row.description || Boolean(old.secret) !== Boolean(row.secret));
    const prior = recorded.get(key);
    const notify = changed && (!prior || prior.status === 'Unchanged');
    if (!prior) source.globals.push({ key, status: !old ? 'Added' : changed ? 'Updated' : 'Unchanged' });
    else if (changed && prior.status === 'Unchanged') prior.status = 'Updated';
    rows.push(row);
    if (notify) source.issues.push({
      kind: 'review', name: 'Existing global updated', where: `${key} · All workspaces`, path: `Globals / ${key}`,
      title: 'An existing key was updated', body: 'The import changed this global variable. Globals are shared across workspaces.',
      fix: 'Review the variable before using requests that depend on it.', reason: 'Existing global updated', actions,
    });
  }
  variableIssues(source, bundle, { kind: 'globals', id: '' }, rows);
}

async function saveVariables(host: ImportExportHost, bundle: PostmanVariableBundle, source: PostmanSource, workspaceId: string, guard: () => void) {
  const values = bundle.values.filter(row => row.key.trim());
  if (bundle.scope === 'globals') {
    if (!values.length) {
      variableIssues(source, bundle, { kind: 'globals', id: '' }, []);
      if (!bundle.skippedRows?.length) source.issues.push({
        kind: 'skipped', name: 'Empty globals', where: 'Globals', path: 'Globals', source: bundle.sourcePath,
        title: 'No global variables found', body: 'The source did not contain any global variables.',
        fix: 'Check the exported globals file.', reason: 'Empty globals file',
      });
      return;
    }
    const previous = host.globalsForStore();
    host.changeGlobalsEverywhere(rows => mergeGlobalRowsWithImportedRows(rows, values));
    const saved = host.globalsForStore();
    if (!await host.persistRequestStore()) throw new Error('Save failed');
    recordGlobals(source, bundle, previous, saved);
    return;
  }
  await host.persistActiveRequestNow();
  guard();
  const env = normalizeEnvironment({ name: bundle.name, values }, workspaceId);
  const environments = [...host.environments, env];
  host.environments = environments;
  host.activeEnvironmentId = env.id;
  if (!await host.persistRequestStore(host.requests, undefined, host.openRequestIds, host.workspaces, host.collections, workspaceId, host.requestHistory, environments, env.id)) throw new Error('Save failed');
  const filled = env.values.filter(row => row.key.trim());
  source.environments.push({ name: env.name, id: env.id, variables: filled.length, disabled: filled.filter(row => !row.enabled).length, active: false });
  variableIssues(source, bundle, { kind: 'environment', id: env.id }, filled);
}

function readIssue(source: string): PostmanIssue {
  return {
    kind: 'skipped', name: 'Unreadable source', where: source, path: source, source, unknownTotal: true,
    title: 'Kurlo couldn’t read this import', body: 'No supported Postman data could be read from this source.',
    fix: 'Check the file structure and export the data again from Postman.', reason: 'Unreadable Postman source',
  };
}

function failedIssue(name: string, requests: number, variableSet: boolean): PostmanIssue {
  return {
    kind: 'failed', name: `${name} was not saved`, path: name,
    where: variableSet ? 'Variables' : `Collection · ${requests} request${requests === 1 ? '' : 's'}`,
    title: 'Import stopped during save',
    body: 'Kurlo could not save the workspace. Changes may still be open in memory. Earlier confirmed saves are listed under Imported.',
    fix: 'Check write access and disk space, then save pending changes. Importing the whole source again can create duplicates.',
    reason: variableSet ? 'Variable save failed' : 'Collection save failed',
  };
}

function jsonFormat(data: unknown) {
  if (isRecord(data) && isRecord(data.info) && typeof data.info.schema === 'string') {
    if (data.info.schema.includes('/v2.1.')) return 'Postman v2.1 JSON';
    if (data.info.schema.includes('/v2.0.')) return 'Postman v2.0 JSON';
  }
  return 'Postman JSON';
}

export async function importPostmanSource(host: ImportExportHost, input: PostmanInput, destination: ImportDestination, guard: () => void) {
  const source: PostmanSource = {
    name: input.name, format: 'text' in input ? 'Postman JSON' : input.single ? 'Postman v3 file' : 'Postman v3 folder',
    issues: [], collections: [], environments: [], globals: [], unconfirmed: 0, notStarted: 0,
  };
  const diagnostics = createPostmanDiagnostics(input.name);
  const collections: { name: string; payload: unknown }[] = [];
  const variables: PostmanVariableBundle[] = [];
  try {
    if ('files' in input) {
      const result = postmanV3FromFiles(input.files, input.name, diagnostics);
      for (const collection of result.collections) collections.push(collection);
      for (const set of result.variableSets) variables.push(set);
      source.issues = diagnostics.skipped();
    } else {
      const data: unknown = JSON.parse(input.text.replace(/^\uFEFF/, ''));
      const name = input.name.replace(/(?:\.postman_(?:collection|environment|globals))?\.json$/i, '');
      const bundle = postmanVariableBundle(data, name || 'Postman Environment');
      if (bundle) {
        variables.push({ ...bundle, sourcePath: input.name });
        source.format = `Postman ${bundle.scope} JSON`;
        source.name = bundle.scope === 'globals' ? 'Globals' : bundle.name;
      } else {
        source.format = jsonFormat(data);
        collections.push({ name, payload: data });
      }
    }
  } catch {
    source.issues.push(readIssue(input.name));
    return source;
  }
  if (!collections.length && !variables.length && !source.issues.length) source.issues.push(readIssue(input.name));
  for (const [index, item] of collections.entries()) {
    guard();
    const id = makeCollection(destination.workspaceId, item.name).id;
    let bundle;
    try {
      bundle = postmanCollectionBundle(item.payload, id, item.name, diagnostics);
    } catch {
      source.issues.push(readIssue(item.name));
      continue;
    }
    if (collections.length === 1) source.name = bundle.name;
    try {
      await host.importCollectionBundle({ ...bundle, id }, destination, async (collection, requests) => {
        try {
          const result = await diagnostics.collection(collection, requests);
          source.collections.push(result.collection);
          for (const issue of result.issues) source.issues.push(issue);
        } catch {
          source.collections.push({
            name: collection.name, id, folders: collection.folderPaths ?? [], scripts: 0, variables: 0,
            requests: requests.map(req => ({ name: req.name, id: req.id, method: req.method, folderPath: req.folderPath ?? [], scripts: 0, examples: req.examples?.length ?? 0 })),
          });
          source.issues.push({
            kind: 'review', name: 'Incomplete check', where: collection.name, path: collection.name,
            title: 'Some compatibility checks could not finish', body: 'The collection was saved. Some details are unavailable.',
            fix: 'Review the imported settings and scripts before sending requests.', reason: 'Incomplete compatibility check', unknownTotal: true,
          });
        }
      });
    } catch {
      guard();
      source.unconfirmed = bundle.requests.length;
      source.notStarted = collections.length - index - 1 + variables.length;
      source.issues.push(failedIssue(bundle.name, bundle.requests.length, false));
      return source;
    }
  }
  for (const [index, bundle] of variables.entries()) {
    guard();
    try {
      await saveVariables(host, bundle, source, destination.workspaceId, guard);
    } catch {
      guard();
      source.notStarted = variables.length - index - 1;
      source.issues.push(failedIssue(bundle.name, 0, true));
      break;
    }
  }
  return source;
}
