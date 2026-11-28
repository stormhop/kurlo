import { mkRow } from './constants';
import type { KVRow } from './types/models';
import { rowHasContent } from './utils';

export function bulkHiddenRow(row: KVRow, hideSecrets: boolean): boolean {
  return hideSecrets && rowHasContent(row) && Boolean(row.secret || row.secretRef);
}

export function rowsToBulkText(rows: KVRow[], hideSecrets = false): string {
  return rows
    .filter(row => rowHasContent(row) && !bulkHiddenRow(row, hideSecrets))
    .map(row => `${row.enabled ? '' : '//'}${row.key}:${row.value}`)
    .join('\n');
}

export function bulkTextToRows(text: string, previous: KVRow[] = [], hideSecrets = false): KVRow[] {
  const hidden = previous.filter(row => bulkHiddenRow(row, hideSecrets));
  const hiddenKeys = new Set(hidden.map(row => row.key.trim()));
  const carried = new Map<string, KVRow>();
  for (const row of previous) {
    const key = row.key.trim();
    if (key && !carried.has(key) && !bulkHiddenRow(row, hideSecrets)) carried.set(key, row);
  }

  const rows: KVRow[] = [...hidden];
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const disabled = line.startsWith('//');
    const body = disabled ? line.slice(2).trimStart() : line;
    const separator = body.indexOf(':');
    const key = (separator >= 0 ? body.slice(0, separator) : body).trim();
    const value = separator >= 0 ? body.slice(separator + 1).trim() : '';
    if (!key && !value) continue;
    if (key && hiddenKeys.has(key)) continue;
    const source = carried.get(key);
    rows.push({
      ...mkRow(),
      key,
      value,
      enabled: !disabled,
      description: source?.description ?? '',
      ...(source?.secret ? { secret: true } : {}),
      ...(source?.secretRef ? { secretRef: source.secretRef } : {}),
      ...(source?.isFile ? { isFile: true, fileName: source.fileName } : {}),
      ...(source?.contentType ? { contentType: source.contentType } : {}),
    });
  }

  rows.push(mkRow());
  return rows;
}
