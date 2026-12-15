import type { EditorView } from '@codemirror/view';

export type EditorCommands = { format: () => boolean; canFormat: () => boolean };

const views = new WeakMap<HTMLElement, EditorView>();
const commands = new WeakMap<HTMLElement, EditorCommands>();

export function registerEditorView(dom: HTMLElement, view: EditorView, editorCommands?: EditorCommands) {
  views.set(dom, view);
  if (editorCommands) commands.set(dom, editorCommands);
}

export function unregisterEditorView(dom: HTMLElement) {
  views.delete(dom);
  commands.delete(dom);
}

export function editorViewFor(dom: HTMLElement): EditorView | null {
  return views.get(dom) ?? null;
}

export function formatEditorAt(element: Element | null): boolean {
  const dom = element?.closest<HTMLElement>('.cm-editor');
  const editor = dom ? commands.get(dom) : undefined;
  if (!editor?.canFormat()) return false;
  editor.format();
  return true;
}

export function formatOnlyVisibleEditor(root: ParentNode): boolean {
  const candidates = [...root.querySelectorAll<HTMLElement>('.cm-editor')]
    .filter(dom => dom.getClientRects().length > 0 && commands.get(dom)?.canFormat());
  if (candidates.length !== 1) return false;
  commands.get(candidates[0])!.format();
  return true;
}
