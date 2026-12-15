import { javascriptLanguage } from '@codemirror/lang-javascript';

export type ScriptSyntaxIssue = { position: number; message: string };

const PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}', InterpolationStart: 'InterpolationEnd' };
const CLOSERS = new Set(Object.values(PAIRS));
const SHOWN: Record<string, string> = { InterpolationStart: '${', InterpolationEnd: '}' };

function lineOf(text: string, position: number) {
  let line = 1;
  for (let index = text.indexOf('\n'); index >= 0 && index < position; index = text.indexOf('\n', index + 1)) line += 1;
  return line;
}

function nearby(text: string, position: number) {
  const token = /^\s*(\S{1,20})/.exec(text.slice(position))?.[1];
  return token ? `'${token}'` : 'end of script';
}

export function scriptSyntaxIssue(source: string): ScriptSyntaxIssue | null {
  if (!source.trim()) return null;
  const text = source.replace(/\{\{[^{}\n]*\}\}/g, match => '_'.repeat(match.length));
  const tree = javascriptLanguage.parser.parse(text);
  const open: { name: string; from: number }[] = [];
  let bracketIssue: ScriptSyntaxIssue | null = null;
  let firstError = -1;
  tree.iterate({
    enter(node) {
      if (bracketIssue) return false;
      if (node.type.isError) {
        if (firstError < 0) firstError = node.from;
        return;
      }
      if (node.name in PAIRS) {
        open.push({ name: node.name, from: node.from });
        return;
      }
      if (!CLOSERS.has(node.name)) return;
      const shown = SHOWN[node.name] ?? node.name;
      const top = open.at(-1);
      if (top && PAIRS[top.name] === node.name) {
        open.pop();
        return;
      }
      bracketIssue = top
        ? { position: node.from, message: `Unexpected '${shown}': '${SHOWN[top.name] ?? top.name}' from line ${lineOf(text, top.from)} is not closed` }
        : { position: node.from, message: `Unexpected '${shown}': nothing to close` };
    },
  });
  if (bracketIssue) return bracketIssue;
  const unclosed = open.at(-1);
  if (unclosed) return { position: unclosed.from, message: `'${SHOWN[unclosed.name] ?? unclosed.name}' is never closed` };
  if (firstError < 0) return null;
  return { position: firstError, message: `Syntax error: unexpected ${nearby(text, firstError)}` };
}
