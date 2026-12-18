import type { PostmanCollection, PostmanIssue, PostmanReport, PostmanRequest, PostmanSource } from './postmanReport';

export type InventoryRow = { key: string; height: number } & (
  | { type: 'collection'; collection: PostmanCollection }
  | { type: 'folder'; path: string[]; collectionId: string; depth: number; count: number }
  | { type: 'request'; request: PostmanRequest; depth: number; issues: PostmanIssue[] }
  | { type: 'environment'; env: PostmanSource['environments'][number] }
  | { type: 'section'; title: string; count: number }
  | { type: 'global'; keyName: string; status: string }
);

type Folder = {
  path: string[];
  children: Map<string, Folder>;
  requests: PostmanRequest[];
  count: number;
};

export function folderKey(path: string[], collectionId: string) {
  return JSON.stringify([collectionId, ...path]);
}

export function collapsedFolders(report: PostmanReport) {
  const keys: string[] = [];
  let first = true;
  for (const source of report.sources) {
    for (const collection of source.collections) {
      for (const path of collection.folders) {
        if (!first) keys.push(folderKey(path, collection.id));
        first = false;
      }
    }
  }
  return keys;
}

function tree(collection: PostmanCollection) {
  const root: Folder = { path: [], children: new Map(), requests: [], count: collection.requests.length };
  function ensure(path: string[], count: boolean) {
    let node = root;
    for (const name of path) {
      let child = node.children.get(name);
      if (!child) {
        child = { path: [...node.path, name], children: new Map(), requests: [], count: 0 };
        node.children.set(name, child);
      }
      if (count) child.count++;
      node = child;
    }
    return node;
  }
  for (const folder of collection.folders) ensure(folder, false);
  for (const request of collection.requests) ensure(request.folderPath, true).requests.push(request);
  return root;
}

function requestIssues(issues: PostmanIssue[]) {
  const linked = new Map<string, PostmanIssue[]>();
  function add(id: string, issue: PostmanIssue) {
    const list = linked.get(id);
    if (!list) linked.set(id, [issue]);
    else if (list.at(-1) !== issue) list.push(issue);
  }
  for (const issue of issues) {
    if (issue.ownerId) add(issue.ownerId, issue);
    for (const item of issue.related ?? []) {
      if (item.target.kind === 'request') add(item.target.id, issue);
    }
  }
  return linked;
}

export function postmanInventory(report: PostmanReport) {
  const linked = requestIssues(report.issues);
  const sources = report.sources.map(source => ({
    source, collections: source.collections.map(collection => ({ collection, root: tree(collection) })),
  }));
  return (filter: string, collapsed: string[] | null) => {
    const rows: InventoryRow[] = [];
    const hidden = new Set(collapsed);
    const query = filter.trim().toLocaleLowerCase();
    const matches = (value: string) => value.toLocaleLowerCase().includes(query);
    function visit(node: Folder, collectionId: string, showAll: boolean) {
      const depth = node.path.length;
      for (const folder of node.children.values()) {
        const path = folder.path;
        const key = folderKey(path, collectionId);
        const start = rows.length;
        const match = showAll || matches(path.join('/'));
        rows.push({ type: 'folder', key, path, collectionId, depth: depth + 1, count: folder.count, height: 32 });
        if (query || !hidden.has(key)) visit(folder, collectionId, match);
        if (!match && rows.length === start + 1) rows.pop();
      }
      for (const request of node.requests) {
        const issues = linked.get(request.id) ?? [];
        if (!showAll && !matches(request.name) && !matches(request.method) && !issues.some(issue => matches(issue.name))) continue;
        rows.push({ type: 'request', key: `request:${request.id}`, request, depth, issues, height: 32 });
      }
    }
    for (const [index, { source, collections }] of sources.entries()) {
      const start = rows.length;
      const all = !query || matches(source.name);
      if (sources.length > 1) rows.push({ type: 'section', key: `source:${index}`, title: source.name, count: collections.length + source.environments.length + source.globals.length, height: 36 });
      for (const { collection, root } of collections) {
        const before = rows.length;
        const match = all || matches(collection.name);
        rows.push({ type: 'collection', key: `collection:${collection.id}`, height: 40, collection });
        visit(root, collection.id, match);
        if (!match && rows.length === before + 1) rows.pop();
      }
      const environments = source.environments.filter(env => all || matches(env.name));
      if (environments.length) {
        rows.push({ type: 'section', key: `envs:${index}`, title: 'Environments', count: environments.length, height: 38 });
        for (const env of environments) rows.push({ type: 'environment', key: `env:${env.id}`, env, height: 34 });
      }
      const globals = source.globals.filter(item => all || matches(item.key) || matches(item.status));
      if (globals.length) {
        rows.push({ type: 'section', key: `globals:${index}`, title: 'Globals', count: globals.length, height: 38 });
        for (const item of globals) rows.push({ type: 'global', key: `global:${index}:${item.key}`, keyName: item.key, status: item.status, height: 34 });
      }
      if (sources.length > 1 && rows.length === start + 1) rows.pop();
    }
    return rows;
  };
}
