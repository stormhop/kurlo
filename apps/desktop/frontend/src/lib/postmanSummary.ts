import type { PostmanIssue, PostmanReport, PostmanSource } from './postmanReport';

const groups = { failed: 'Save failed', unsupported: 'Unsupported', skipped: 'Skipped', review: 'Needs review' };

function count(n: number, label: string) {
  return `${n} ${label}${n === 1 ? '' : 's'}`;
}

function sourceNames(sources: PostmanSource[]) {
  const frequencies = new Map<string, number>();
  for (const source of sources) frequencies.set(source.name, (frequencies.get(source.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  return sources.map(source => {
    const index = (seen.get(source.name) ?? 0) + 1;
    seen.set(source.name, index);
    return frequencies.get(source.name) === 1 ? source.name : `${source.name} (${index})`;
  });
}

function shareSummary(format: string, totals: string[], issues: PostmanIssue[]) {
  const lines = ['Kurlo · Postman import report', format, '', totals.join(', ') || 'No items saved'];
  for (const [kind, title] of Object.entries(groups)) {
    const entries = issues.filter(issue => issue.kind === kind);
    if (!entries.length) continue;
    const reasons = new Map<string, number>();
    for (const { reason } of entries) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    lines.push('', `${title} (${entries.length})`);
    for (const [reason, n] of reasons) lines.push(`• ${reason}${n > 1 ? ` (${n})` : ''}`);
  }
  if (!issues.length) lines.push('', 'No known compatibility issues found.');
  return [...lines, '', 'Static check only. No requests sent or scripts run.'].join('\n');
}

export function buildPostmanReport(workspaceId: string, sources: PostmanSource[], activeEnvironmentId: string): PostmanReport {
  const names = sourceNames(sources);
  const multi = sources.length > 1;
  const format = [...new Set(sources.map(source => source.format))].join(' · ');
  const collections = sources.flatMap(source => source.collections);
  const environments = sources.flatMap(source => source.environments);
  for (const env of environments) env.active = env.id === activeEnvironmentId;
  const keys = new Map<string, PostmanSource['globals'][number]>();
  for (const source of sources) {
    for (const row of source.globals) {
      const current = keys.get(row.key);
      if (!current || current.status === 'Unchanged') keys.set(row.key, row);
    }
  }
  const globals = [...keys.values()];
  const issues = sources.flatMap((source, i) => {
    if (!multi) return source.issues;
    source.name = names[i];
    return source.issues.map(issue => ({ ...issue, path: `${source.name} / ${issue.path}`, where: `${source.name} · ${issue.where}` }));
  });
  const order = Object.keys(groups);
  issues.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const requests = collections.reduce((n, c) => n + c.requests.length, 0);
  const folders = collections.reduce((n, c) => n + c.folders.length, 0);
  const scripts = collections.reduce((n, c) => n + c.scripts, 0);
  const examples = collections.reduce((n, c) => n + c.requests.reduce((m, r) => m + r.examples, 0), 0);
  const variables = environments.reduce((n, env) => n + env.variables, 0);
  const disabled = environments.reduce((n, env) => n + env.disabled, 0);
  const skipped = issues.filter(issue => issue.skippedRequest).length;
  const unconfirmed = sources.reduce((n, s) => n + s.unconfirmed, 0);
  const notStarted = sources.reduce((n, s) => n + s.notStarted, 0);
  const interrupted = issues.some(issue => issue.kind === 'failed');
  const label = multi ? count(sources.length, 'source') : sources[0].name;
  const saved = Boolean(collections.length || environments.length || globals.length);
  const total = requests + skipped;
  const totals: string[] = [];
  for (const [n, unit] of [
    [collections.length, 'collection'], [folders, 'folder'], [requests, 'request'], [scripts, 'script'],
    [examples, 'example'], [environments.length, 'environment'], [variables, 'environment variable'],
    [globals.length, 'global variable'], [unconfirmed, 'unconfirmed request'], [notStarted, 'pending item'],
  ] as const) {
    if (n) totals.push(count(n, unit));
  }
  let headline = 'Nothing imported';
  let stats = [skipped ? `${count(skipped, 'request')} skipped` : ''];
  if (interrupted) {
    headline = 'Import interrupted';
    stats = [
      collections.length || unconfirmed ? `${count(requests, 'request')} saved` : '',
      unconfirmed ? `${unconfirmed} unconfirmed` : '', notStarted ? `${notStarted} not started` : '',
    ];
  } else if (collections.length) {
    const knownTotal = total > 0 && !issues.some(issue => issue.unknownTotal);
    headline = knownTotal ? `${requests} of ${count(total, 'request')} imported` : `${count(requests, 'request')} imported`;
    stats = [
      collections.length > 1 || !folders ? count(collections.length, 'collection') : '',
      folders ? count(folders, 'folder') : '', examples ? count(examples, 'example') : '',
      environments.length ? count(environments.length, 'environment') : '', globals.length ? count(globals.length, 'global variable') : '',
    ];
  } else if (environments.length) {
    headline = `${count(variables, 'variable')} imported`;
    stats = [count(environments.length, 'environment'), disabled ? count(disabled, 'disabled variable') : '', globals.length ? count(globals.length, 'global variable') : ''];
  } else if (globals.length || sources[0].format === 'Postman globals JSON') {
    headline = `${count(globals.length, 'global variable')} saved`;
    stats = ['Added', 'Updated', 'Unchanged'].map(status => {
      const n = globals.filter(row => row.status === status).length;
      return n ? `${n} ${status.toLowerCase()}` : '';
    });
    const lost = issues.filter(issue => issue.kind === 'skipped').length;
    if (lost) stats.push(`${lost} skipped`);
  }
  return {
    workspaceId, createdAt: Date.now(), sources, label, format, headline,
    stats: stats.filter(Boolean).join(' · '), issues, saved, summary: shareSummary(format, totals, issues),
  };
}
