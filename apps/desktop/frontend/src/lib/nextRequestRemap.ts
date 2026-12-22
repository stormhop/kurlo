import type { Collection, FolderDefaults, SavedRequest } from './types/models';

const NEXT_REQUEST_CALL = /((?:pm\.execution|postman)\s*\.\s*setNextRequest\s*\(\s*)(['"`])((?:(?!\2)[^\\\n])*)\2/g;

const RUN_REQUEST_CALL = /(pm\.execution\s*\.\s*runRequest\s*\(\s*)(['"`])((?:(?!\2)[^\\\n])*)\2/g;

export type NextRequestAmbiguity = { owner: string; target: string };

export type NextRequestRemapResult = { script: string; ambiguous: string[] };

export function remapNextRequestScript(script: string, ids: Map<string, string>, ambiguousNames: Set<string>): NextRequestRemapResult {
  const ambiguous: string[] = [];
  if (script?.includes('runRequest')) {
    script = script.replace(RUN_REQUEST_CALL, (whole, head: string, quote: string, value: string) => {
      const mapped = ids.get(value);
      return mapped ? `${head}${quote}${mapped}${quote}` : whole;
    });
  }
  if (!script || !script.includes('setNextRequest')) return { script, ambiguous };
  const next = script.replace(NEXT_REQUEST_CALL, (whole, head: string, quote: string, value: string) => {
    if (quote === '`' && value.includes('${')) return whole;
    const mapped = ids.get(value);
    if (mapped) return `${head}${quote}${mapped}${quote}`;
    if (ambiguousNames.has(value) && !ambiguous.includes(value)) ambiguous.push(value);
    return whole;
  });
  return { script: next, ambiguous };
}

export type NextRequestCopyPlan = {
  ids: Map<string, string>;
  ambiguousNames: Set<string>;
};

export function nextRequestCopyPlan(originals: SavedRequest[], copies: SavedRequest[], others: SavedRequest[]): NextRequestCopyPlan {
  const ids = new Map<string, string>();
  originals.forEach((original, index) => {
    const copy = copies[index];
    if (copy) ids.set(original.id, copy.id);
  });
  const counts = new Map<string, number>();
  for (const request of [...copies, ...others]) counts.set(request.name, (counts.get(request.name) ?? 0) + 1);
  const ambiguousNames = new Set(copies.map(request => request.name).filter(name => (counts.get(name) ?? 0) > 1));
  return { ids, ambiguousNames };
}

type ScriptHolder = { preRequestScriptJs?: string; testScriptJs?: string };

function remapHolder<T extends ScriptHolder>(holder: T, plan: NextRequestCopyPlan, owner: string, found: NextRequestAmbiguity[]): T {
  let changed = false;
  const next = { ...holder };
  for (const key of ['preRequestScriptJs', 'testScriptJs'] as const) {
    const script = holder[key];
    if (typeof script !== 'string') continue;
    const result = remapNextRequestScript(script, plan.ids, plan.ambiguousNames);
    for (const target of result.ambiguous) {
      if (!found.some(item => item.owner === owner && item.target === target)) found.push({ owner, target });
    }
    if (result.script !== script) {
      next[key] = result.script as T[typeof key];
      changed = true;
    }
  }
  return changed ? next : holder;
}

export function remapCopiedRequests(copies: SavedRequest[], plan: NextRequestCopyPlan, found: NextRequestAmbiguity[]): SavedRequest[] {
  return copies.map(request => remapHolder(request, plan, [...(request.folderPath ?? []), request.name].join(' / '), found));
}

export function remapCopiedFolderDefaults(folders: FolderDefaults[], plan: NextRequestCopyPlan, found: NextRequestAmbiguity[]): FolderDefaults[] {
  return folders.map(folder => remapHolder(folder, plan, `${folder.path.join(' / ')} folder`, found));
}

export function remapCopiedCollectionDefaults(collection: Collection, plan: NextRequestCopyPlan, found: NextRequestAmbiguity[]): Collection {
  const defaults = remapHolder(collection.defaults, plan, `${collection.name} collection`, found);
  return defaults === collection.defaults ? collection : { ...collection, defaults };
}

export function nextRequestAmbiguityMessage(found: NextRequestAmbiguity[]): string {
  const lines = found.slice(0, 8).map(item => `• ${item.owner}: setNextRequest("${item.target}")`);
  if (found.length > 8) lines.push(`• and ${found.length - 8} more`);
  return `These scripts in the copy pick the next request by a name that more than one request now has, so a run goes to the first request with that name:\n${lines.join('\n')}\nUse the request ID instead: type setNextRequest(" in the script to pick it.`;
}
