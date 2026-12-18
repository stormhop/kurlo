import { javascriptLanguage } from '@codemirror/lang-javascript';

export type PostmanScriptCall = { name: string; line: number; argument?: string };

const WATCHED = new Set(['pm.visualizer.set', 'pm.vault.set', 'pm.vault.unset', 'pm.sendRequest', 'pm.vault.get']);
const LEXICAL_SCOPES = new Set(['Script', 'Block', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunction', 'MethodDeclaration', 'CatchClause', 'ForStatement', 'StaticBlock']);
const FUNCTION_SCOPES = new Set(['Script', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunction', 'MethodDeclaration', 'StaticBlock']);

function bindingRanges(source: string, tree: ReturnType<typeof javascriptLanguage.parser.parse>) {
  const ranges: Array<{ from: number; to: number }> = [];
  tree.iterate({
    enter(cursor) {
      const node = cursor.node;
      if (node.type.isError || node.name !== 'VariableDefinition' || source.slice(node.from, node.to) !== 'pm') return;
      let declaration = node.parent;
      while (declaration && declaration.name !== 'VariableDeclaration' && declaration.name !== 'ParamList') declaration = declaration.parent;
      let scope = declaration?.name === 'ParamList' ? declaration.parent : node.parent;
      const isVar = declaration?.name === 'VariableDeclaration' && declaration.firstChild?.name === 'var';
      const allowed = isVar ? FUNCTION_SCOPES : LEXICAL_SCOPES;
      while (scope && !allowed.has(scope.name)) scope = scope.parent;
      if (scope) ranges.push({ from: scope.from, to: scope.to });
    },
  });
  return ranges.sort((a, b) => a.from - b.from || a.to - b.to);
}

function lineAt(starts: number[], position: number) {
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (starts[middle] <= position) low = middle + 1;
    else high = middle;
  }
  return low;
}

function stringValue(source: string) {
  const quote = source[0];
  const body = source.slice(1, -1);
  if (quote === '"') {
    try { return JSON.parse(source) as string; } catch { return undefined; }
  }
  if (quote !== "'") return undefined;
  try { return JSON.parse(`"${body.replace(/\\'/g, "'").replace(/"/g, '\\"')}"`) as string; } catch { return undefined; }
}

export function postmanScriptCalls(source: string): PostmanScriptCall[] | null {
  if (!source.trim()) return [];
  const parseText = source.replace(/\{\{[^{}\n]*\}\}/g, match => '_'.repeat(match.length));
  const tree = javascriptLanguage.parser.parse(parseText);
  let parseError = false;
  tree.iterate({ enter(cursor) { if (cursor.type.isError) parseError = true; } });
  if (parseError) return null;
  const localPmRanges = bindingRanges(parseText, tree);
  const lineStarts = [0];
  for (let index = 0; index < source.length; index += 1) if (source.charCodeAt(index) === 10) lineStarts.push(index + 1);
  const calls: PostmanScriptCall[] = [];
  tree.iterate({
    enter(cursor) {
      if (cursor.name !== 'CallExpression') return;
      const callNode = cursor.node;
      const callee = callNode.firstChild;
      if (!callee) return;
      const expression = parseText.slice(callee.from, callee.to).replace(/\s+/g, '');
      if (!WATCHED.has(expression)) return;
      if (localPmRanges.some(range => range.from <= callee.from && callee.to <= range.to)) return;
      const args = callee.nextSibling;
      let firstArgument = args?.name === 'ArgList' ? args.firstChild?.nextSibling ?? null : null;
      while (firstArgument?.name === ',') firstArgument = firstArgument.nextSibling;
      const argument = expression === 'pm.vault.get' && firstArgument?.name === 'String'
        ? stringValue(source.slice(firstArgument.from, firstArgument.to))
        : undefined;
      calls.push({ name: expression, line: lineAt(lineStarts, callee.from), ...(argument === undefined ? {} : { argument }) });
    },
  });
  return calls;
}
