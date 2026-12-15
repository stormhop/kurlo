import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { findDefinition, isDefinitionModifier } from '../lib/scriptDefinitions';

function definitionOf(source: string, marker = '|') {
  const pos = source.indexOf(marker);
  const doc = source.slice(0, pos) + source.slice(pos + marker.length);
  const state = EditorState.create({ doc, extensions: [javascript()] });
  const found = findDefinition(state, pos);
  if (!found) return null;
  const line = state.doc.lineAt(found.from);
  return { text: doc.slice(found.from, found.to), line: line.number, column: found.from - line.from };
}

describe('script go to definition', () => {
  it('jumps from a call to a function declared later in the script', () => {
    const source = ['te|st(1, 2);', '', 'pm.test("noise", () => {});', '', 'function test(t1, t2) {', '  const r = t1 + t2;', '  return r;', '}'].join('\n');
    expect(definitionOf(source)).toEqual({ text: 'test', line: 5, column: 9 });
  });

  it('jumps from a variable use to its let declaration', () => {
    expect(definitionOf('let a = 5;\nconsole.log("x");\n|a;')).toEqual({ text: 'a', line: 1, column: 4 });
    expect(definitionOf('let a = 5;\nconsole.log("x");\na|;')).toEqual({ text: 'a', line: 1, column: 4 });
  });

  it('resolves parameters and locals inside the function that declares them', () => {
    const source = 'const t1 = 0;\nfunction test(t1, t2) {\n  const r = |t1 + t2;\n  return r;\n}';
    expect(definitionOf(source)).toEqual({ text: 't1', line: 2, column: 14 });
    expect(definitionOf(source.replace('return r', 'return |r').replace('|t1', 't1'))).toEqual({ text: 'r', line: 3, column: 8 });
  });

  it('prefers the nearest shadowing declaration', () => {
    const source = 'const value = 1;\n{\n  const value = 2;\n  console.log(|value);\n}\nconsole.log(value);';
    expect(definitionOf(source)).toEqual({ text: 'value', line: 3, column: 8 });
    expect(definitionOf(source.replace('|value', 'value').replace(/value\);$/, '|value);'))).toEqual({ text: 'value', line: 1, column: 6 });
  });

  it('hoists var declarations out of blocks to the enclosing function', () => {
    expect(definitionOf('if (ok) {\n  var count = 1;\n}\npm.expect(|count).to.eql(1);')).toEqual({ text: 'count', line: 2, column: 6 });
  });

  it('finds arrow parameters, catch bindings, loop variables, classes and destructured names', () => {
    expect(definitionOf('const f = (item) => |item.id;')).toEqual({ text: 'item', line: 1, column: 11 });
    expect(definitionOf('try { run(); } catch (error) { console.log(|error); }')).toEqual({ text: 'error', line: 1, column: 22 });
    expect(definitionOf('for (let i = 0; i < 3; i++) {\n  log(|i);\n}')).toEqual({ text: 'i', line: 1, column: 9 });
    expect(definitionOf('class Client {}\nnew |Client();')).toEqual({ text: 'Client', line: 1, column: 6 });
    expect(definitionOf('const { id, user: [first] } = pm.response.json();\nlog(|id, first);')).toEqual({ text: 'id', line: 1, column: 8 });
    expect(definitionOf('const { id, user: [first] } = pm.response.json();\nlog(id, |first);')).toEqual({ text: 'first', line: 1, column: 19 });
  });

  it('ignores names without a declaration, properties, declarations and plain text', () => {
    expect(definitionOf('|pm.test("x", () => {});')).toBeNull();
    expect(definitionOf('const body = {};\nbody.|body;')).toBeNull();
    expect(definitionOf('const |body = {};')).toBeNull();
    expect(definitionOf('log("te|st"); function test() {}')).toBeNull();
    expect(definitionOf('// te|st\nfunction test() {}')).toBeNull();
  });

  it('does not reach into a sibling function for a local name', () => {
    expect(definitionOf('function a() { const token = 1; }\nfunction b() { return |token; }')).toBeNull();
  });
});

describe('definition modifier', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const withPlatform = (platform: string, run: () => void) => {
    Object.defineProperty(globalThis, 'navigator', { value: { platform }, configurable: true });
    try { run(); } finally {
      if (original) Object.defineProperty(globalThis, 'navigator', original);
      else Reflect.deleteProperty(globalThis, 'navigator');
    }
  };
  const event = (keys: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>>) => ({ metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...keys });

  it('uses Cmd on macOS and Ctrl elsewhere', () => {
    withPlatform('MacIntel', () => {
      expect(isDefinitionModifier(event({ metaKey: true }))).toBe(true);
      expect(isDefinitionModifier(event({ ctrlKey: true }))).toBe(false);
    });
    withPlatform('Win32', () => {
      expect(isDefinitionModifier(event({ ctrlKey: true }))).toBe(true);
      expect(isDefinitionModifier(event({ metaKey: true }))).toBe(false);
      expect(isDefinitionModifier(event({ ctrlKey: true, shiftKey: true }))).toBe(false);
      expect(isDefinitionModifier(event({ ctrlKey: true, altKey: true }))).toBe(false);
    });
  });
});
