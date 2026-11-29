import { mkRow } from './constants';
import type { KVRow } from './types/models';
import { rowHasContent } from './utils';

export function bulkHiddenRow(row: KVRow, hideSecrets: boolean): boolean {
  return hideSecrets && rowHasContent(row) && Boolean(row.secret || row.secretRef);
}

export function rowsToBulkText(rows: KVRow[], hideSecrets = false): string {
  return rows
    .filter(row => rowHasContent(row) && !bulkHiddenRow(row, hideSecrets))
    .map(bulkLine)
    .join('\n');
}

function bulkLine(row: KVRow): string {
  return `${row.enabled ? '' : '//'}${row.key}:${row.value}`;
}

const LINE_BREAK = /\r\n|\r|\n/;

export function bulkTextToRows(text: string, previous: KVRow[] = [], hideSecrets = false): KVRow[] {
  const hidden = previous.filter(row => bulkHiddenRow(row, hideSecrets));
  const hiddenKeys = new Set(hidden.map(row => row.key.trim()));
  const carried = new Map<string, KVRow>();
  for (const row of previous) {
    const key = row.key.trim();
    if (key && !carried.has(key) && !bulkHiddenRow(row, hideSecrets)) carried.set(key, row);
  }

  const untouched = previous
    .filter(row => rowHasContent(row) && !bulkHiddenRow(row, hideSecrets))
    .map(row => ({ row, lines: bulkLine(row).split(LINE_BREAK) }))
    .sort((a, b) => b.lines.length - a.lines.length);
  const lines = text.split(LINE_BREAK);
  const rows: KVRow[] = [...hidden];
  for (let index = 0; index < lines.length; index++) {
    const match = untouched.findIndex(candidate => candidate.lines.every((line, offset) => lines[index + offset] === line));
    if (match >= 0) {
      const [{ row, lines: matched }] = untouched.splice(match, 1);
      rows.push(row);
      index += matched.length - 1;
      continue;
    }
    const line = lines[index].trim();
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
