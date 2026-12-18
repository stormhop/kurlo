export type PostmanTarget = {
  kind: 'request' | 'collection' | 'folder' | 'environment' | 'globals' | 'activeEnvironment';
  id: string;
  folderPath?: string[];
  section?: 'auth' | 'body' | 'headers' | 'settings' | 'scripts' | 'params' | 'examples' | 'variables';
  phase?: 'pre-request' | 'tests';
  line?: number;
  signature?: string;
  variable?: string;
};

export type PostmanIssue = {
  kind: 'failed' | 'unsupported' | 'skipped' | 'review';
  name: string;
  where: string;
  path: string;
  title: string;
  body: string;
  fix: string;
  reason: string;
  source?: string;
  location?: string;
  actions?: { label: string; target: PostmanTarget }[];
  related?: { name: string; method?: string; path?: string; target: PostmanTarget }[];
  ownerId?: string;
  skippedRequest?: boolean;
  unknownTotal?: boolean;
};

export type PostmanRequest = {
  id: string;
  name: string;
  method: string;
  folderPath: string[];
  examples: number;
  scripts: number;
};

export type PostmanCollection = {
  id: string;
  name: string;
  folders: string[][];
  scripts: number;
  variables: number;
  requests: PostmanRequest[];
};

export type PostmanSource = {
  name: string;
  format: string;
  issues: PostmanIssue[];
  collections: PostmanCollection[];
  environments: { id: string; name: string; variables: number; disabled: number; active: boolean }[];
  globals: { key: string; status: 'Added' | 'Updated' | 'Unchanged' }[];
  unconfirmed: number;
  notStarted: number;
};

export type PostmanReport = {
  workspaceId: string;
  createdAt: number;
  sources: PostmanSource[];
  label: string;
  format: string;
  headline: string;
  stats: string;
  issues: PostmanIssue[];
  saved: boolean;
  summary: string;
};

export type PostmanReportView = {
  tab: 'issues' | 'imported';
  selected: number;
  filter: string;
  collapsed: string[] | null;
};

export function postmanScriptSignature(phase: 'pre-request' | 'tests', line: number, code: string): string {
  let hash = 2166136261;
  for (const character of code.replace(/\r\n?/g, '\n')) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `${phase}:${line}:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function revealPostmanField(node: HTMLElement, active: boolean) {
  function update(show: boolean) {
    if (show !== node.classList.contains('postman-highlight')) node.classList.toggle('postman-highlight', show);
    if (show) node.scrollIntoView({ block: 'center' });
  }
  update(active);
  return { update };
}
