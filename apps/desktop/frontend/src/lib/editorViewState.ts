import type { StateEffect } from '@codemirror/state';

export type SavedEditorView = {
  anchor: number;
  head: number;
  docLength: number;
  scroll: StateEffect<unknown> | null;
  focused: boolean;
  placed?: boolean;
};

const LIMIT = 300;
const saved = new Map<string, SavedEditorView>();

export function saveEditorView(key: string, state: SavedEditorView) {
  if (!key) return;
  saved.delete(key);
  saved.set(key, state);
  while (saved.size > LIMIT) {
    const oldest = saved.keys().next().value;
    if (oldest === undefined) break;
    saved.delete(oldest);
  }
}

export function savedEditorView(key: string): SavedEditorView | null {
  return key ? saved.get(key) ?? null : null;
}

export function clearSavedEditorViews() {
  saved.clear();
  lastPointer = null;
}

export function restorableSelection(state: SavedEditorView | null, docLength: number) {
  if (!state) return { anchor: 0, head: 0 };
  const clamp = (pos: number) => Math.min(Math.max(pos, 0), docLength);
  return { anchor: clamp(state.anchor), head: clamp(state.head) };
}

const POINTER_WINDOW_MS = 2000;
let lastPointer: { target: Element | null; at: number } | null = null;
let tracking = false;

export function trackEditorPointer(doc: Document) {
  if (tracking) return;
  tracking = true;
  doc.addEventListener('pointerdown', event => {
    lastPointer = { target: event.target instanceof Element ? event.target : null, at: Date.now() };
  }, true);
  doc.addEventListener('keydown', () => { lastPointer = null; }, true);
}

export function notePointer(target: Element | null, at = Date.now()) {
  lastPointer = { target, at };
}

export function editorCanTakeFocus(active: Element | null, now = Date.now()) {
  if (active && active !== active.ownerDocument.body) {
    if (active.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="dialog"], [role="menu"]')) return false;
    if (active.matches(':focus-visible')) return false;
  }
  if (!lastPointer || now - lastPointer.at > POINTER_WINDOW_MS) return !active || active === active.ownerDocument.body;
  return !!lastPointer.target?.closest('[role="tab"]');
}
