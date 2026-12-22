import type { SavedRequest } from './types/models';

const RUN_CALL = /\brunRequest\s*\(/g;
const LITERAL_ARGUMENT = /^\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`([^`$]*)`)\s*[,)]/;

type Scripts = Pick<SavedRequest, 'preRequestScriptJs' | 'testScriptJs' | 'collectionId'>;

export type LinkedRequestCandidate = { id: string; path: string; collection: string; request: SavedRequest };

export function savedRunTargets(source: string): { names: string[]; dynamic: boolean } {
  const names: string[] = [];
  let dynamic = false;
  for (const call of source.matchAll(RUN_CALL)) {
    const literal = LITERAL_ARGUMENT.exec(source.slice(call.index + call[0].length));
    if (literal) names.push((literal[1] ?? literal[2] ?? literal[3] ?? '').replace(/\\(.)/g, '$1'));
    else dynamic = true;
  }
  return { names, dynamic };
}

export function scriptsRunSavedRequests(req: Scripts): boolean {
  return `${req.preRequestScriptJs ?? ''}${req.testScriptJs ?? ''}`.includes('runRequest');
}

function findCandidate(candidates: LinkedRequestCandidate[], ref: string, collectionId: string) {
  const target = ref.trim();
  const byId = candidates.find(item => item.id === target);
  if (byId) return byId;
  const wanted = target.toLowerCase();
  const keys: Array<(item: LinkedRequestCandidate) => string> = [item => item.path, item => `${item.collection}/${item.path}`, item => item.request.name];
  for (const same of [true, false]) {
    const pool = candidates.filter(item => (item.request.collectionId === collectionId) === same);
    for (const key of keys) {
      const found = pool.find(item => key(item).toLowerCase() === wanted);
      if (found) return found;
    }
  }
  return undefined;
}

export function linkedRequestsFor(root: Scripts, candidates: () => LinkedRequestCandidate[], withDefaults: (req: SavedRequest) => SavedRequest): LinkedRequestCandidate[] {
  if (!scriptsRunSavedRequests(root)) return [];
  const pool = candidates();
  const linked = new Map<string, LinkedRequestCandidate>();
  const visit = (caller: Scripts) => {
    const { names, dynamic } = savedRunTargets(`${caller.preRequestScriptJs ?? ''}\n${caller.testScriptJs ?? ''}`);
    const targets = names.map(name => findCandidate(pool, name, caller.collectionId));
    if (dynamic) targets.push(...pool.filter(item => item.request.collectionId === caller.collectionId));
    for (const target of targets) {
      if (!target || linked.has(target.id)) continue;
      linked.set(target.id, target);
      visit(withDefaults(target.request));
    }
  };
  visit(root);
  return [...linked.values()];
}
