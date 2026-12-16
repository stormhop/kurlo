import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, keymap } from '@codemirror/view';
import type { SyntaxNode, Tree } from '@lezer/common';

export type DefinitionRange = { from: number; to: number };

const SCOPES = new Set(['Script', 'Block', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunction', 'MethodDeclaration', 'ForStatement', 'CatchClause', 'SwitchBody', 'StaticBlock']);
const FUNCTION_SCOPES = new Set(['Script', 'FunctionDeclaration', 'FunctionExpression', 'ArrowFunction', 'MethodDeclaration', 'StaticBlock']);
const HOISTED_NAMES = new Set(['FunctionDeclaration', 'ClassDeclaration']);

function scriptTree(state: EditorState): Tree {
  return ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
}

function isShorthandPattern(node: SyntaxNode) {
  if (node.name !== 'PropertyName' || node.parent?.name !== 'PatternProperty') return false;
  return !node.parent.getChild(':');
}

function isDefinitionNode(node: SyntaxNode) {
  return node.name === 'VariableDefinition' || isShorthandPattern(node);
}

function declarationKind(node: SyntaxNode): string | null {
  for (let current = node.parent; current; current = current.parent) {
    if (current.name === 'VariableDeclaration') return current.firstChild?.name ?? null;
    if (SCOPES.has(current.name) || current.name === 'ParamList') return null;
  }
  return null;
}

function definitionScope(node: SyntaxNode): SyntaxNode | null {
  const scopes = declarationKind(node) === 'var' ? FUNCTION_SCOPES : SCOPES;
  let start = node.parent;
  if (start && HOISTED_NAMES.has(start.name)) start = start.parent;
  for (let current = start; current; current = current.parent) {
    if (scopes.has(current.name)) return current;
  }
  return null;
}

function referenceAt(tree: Tree, pos: number): SyntaxNode | null {
  for (const side of [1, -1] as const) {
    const node = tree.resolveInner(pos, side);
    if (node.name === 'VariableName' && node.from <= pos && pos <= node.to) return node;
  }
  return null;
}

const sameNode = (a: SyntaxNode, b: SyntaxNode) => a.from === b.from && a.to === b.to && a.name === b.name;

export function findDefinition(state: EditorState, pos: number): DefinitionRange | null {
  const tree = scriptTree(state);
  const reference = referenceAt(tree, pos);
  if (!reference) return null;
  const name = state.sliceDoc(reference.from, reference.to);
  const definitions: { node: SyntaxNode; scope: SyntaxNode }[] = [];
  tree.iterate({
    enter: cursor => {
      if (cursor.to - cursor.from !== name.length) return;
      const node = cursor.node;
      if (!isDefinitionNode(node) || state.sliceDoc(node.from, node.to) !== name) return;
      const scope = definitionScope(node);
      if (scope) definitions.push({ node, scope });
    },
  });
  for (let current = reference.parent; current; current = current.parent) {
    if (!SCOPES.has(current.name)) continue;
    const found = definitions.find(definition => sameNode(definition.scope, current!));
    if (found) return { from: found.node.from, to: found.node.to };
  }
  return null;
}

const DEFINITION_HISTORY_LIMIT = 50;

const pushDefinitionReturn = StateEffect.define<number>();
const popDefinitionReturn = StateEffect.define<null>();

const definitionHistory = StateField.define<readonly number[]>({
  create: () => [],
  update(stack, tr) {
    let next = tr.docChanged ? stack.map(pos => tr.changes.mapPos(pos)) : stack;
    for (const effect of tr.effects) {
      if (effect.is(pushDefinitionReturn)) next = [...next, effect.value].slice(-DEFINITION_HISTORY_LIMIT);
      else if (effect.is(popDefinitionReturn)) next = next.slice(0, -1);
    }
    return next;
  },
});

function revealDefinition(view: EditorView, target: DefinitionRange, from = view.state.selection.main.head) {
  view.dispatch({
    selection: { anchor: target.from },
    effects: [EditorView.scrollIntoView(target.from, { y: 'center' }), ...(from === target.from ? [] : [pushDefinitionReturn.of(from)])],
    userEvent: 'select.definition',
  });
  view.focus();
}

export function goBackFromDefinition(view: EditorView) {
  const stack = view.state.field(definitionHistory, false) ?? [];
  const pos = stack.at(-1);
  if (pos === undefined) return false;
  const anchor = Math.min(pos, view.state.doc.length);
  view.dispatch({
    selection: { anchor },
    effects: [EditorView.scrollIntoView(anchor, { y: 'center' }), popDefinitionReturn.of(null)],
    userEvent: 'select.definition',
  });
  view.focus();
  return true;
}

export function goToDefinition(view: EditorView, pos = view.state.selection.main.head) {
  const target = findDefinition(view.state, pos);
  if (!target) return false;
  revealDefinition(view, target);
  return true;
}

const macPlatform = () => typeof navigator !== 'undefined' && /Mac|iP(hone|od|ad)/.test(navigator.platform);

export function isDefinitionModifier(event: Pick<MouseEvent, 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>) {
  if (event.altKey || event.shiftKey) return false;
  return macPlatform() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

const setDefinitionLink = StateEffect.define<DefinitionRange | null>();

const definitionLink = StateField.define<DefinitionRange | null>({
  create: () => null,
  update(current, tr) {
    for (const effect of tr.effects) if (effect.is(setDefinitionLink)) return effect.value;
    return tr.docChanged ? null : current;
  },
  provide: field => EditorView.decorations.from(field, link => link
    ? Decoration.set([Decoration.mark({ class: 'cm-definition-link', attributes: { 'data-testid': 'definition-link' } }).range(link.from, link.to)])
    : Decoration.none),
});

function referenceRangeAt(state: EditorState, pos: number): DefinitionRange | null {
  const reference = referenceAt(scriptTree(state), pos);
  return reference ? { from: reference.from, to: reference.to } : null;
}

const definitionHover = ViewPlugin.fromClass(class {
  view: EditorView;
  pointer: { x: number; y: number } | null = null;
  modifier = false;

  constructor(view: EditorView) {
    this.view = view;
    view.contentDOM.addEventListener('mousemove', this.onMove);
    view.contentDOM.addEventListener('mouseleave', this.onLeave);
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKey, true);
    window.addEventListener('blur', this.onBlur);
  }

  onMove = (event: MouseEvent) => {
    this.pointer = { x: event.clientX, y: event.clientY };
    this.modifier = isDefinitionModifier(event);
    this.refresh();
  };

  onLeave = () => {
    this.pointer = null;
    this.refresh();
  };

  onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Meta' && event.key !== 'Control' && !this.modifier) return;
    this.modifier = isDefinitionModifier(event);
    this.refresh();
  };

  onBlur = () => {
    this.modifier = false;
    this.refresh();
  };

  refresh() {
    let next: DefinitionRange | null = null;
    if (this.modifier && this.pointer) {
      const pos = this.view.posAtCoords(this.pointer);
      const reference = pos === null ? null : referenceRangeAt(this.view.state, pos);
      if (reference && findDefinition(this.view.state, reference.from)) next = reference;
    }
    const current = this.view.state.field(definitionLink, false) ?? null;
    if (current?.from === next?.from && current?.to === next?.to) return;
    this.view.dispatch({ effects: setDefinitionLink.of(next) });
  }

  destroy() {
    this.view.contentDOM.removeEventListener('mousemove', this.onMove);
    this.view.contentDOM.removeEventListener('mouseleave', this.onLeave);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    window.removeEventListener('blur', this.onBlur);
  }
});

const definitionClick = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button === 3) {
      if (!goBackFromDefinition(view)) return false;
      event.preventDefault();
      return true;
    }
    if (event.button !== 0 || !isDefinitionModifier(event)) return false;
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return false;
    const target = findDefinition(view.state, pos);
    if (!target) return false;
    event.preventDefault();
    revealDefinition(view, target, pos);
    return true;
  },
});

const definitionTheme = EditorView.baseTheme({
  '.cm-definition-link': {
    textDecoration: 'underline',
    textUnderlineOffset: '0.15em',
    cursor: 'pointer',
  },
});

export const scriptDefinitions: Extension = [
  definitionHistory,
  definitionLink,
  definitionHover,
  definitionClick,
  definitionTheme,
  keymap.of([
    { key: 'F12', run: view => goToDefinition(view) },
    { key: 'Alt-ArrowLeft', mac: 'Ctrl--', run: goBackFromDefinition },
  ]),
];
