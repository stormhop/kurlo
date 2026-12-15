import { afterEach, describe, expect, it } from 'vitest';
import { clearSavedEditorViews, editorCanTakeFocus, notePointer, restorableSelection, saveEditorView, savedEditorView, type SavedEditorView } from '../lib/editorViewState';

const state = (anchor: number, head = anchor): SavedEditorView => ({ anchor, head, docLength: 100, scroll: null, focused: false });

type FakeElement = Element & { setFocusVisible(value: boolean): void };

function element(kind: { editable?: boolean; tab?: boolean } = {}, body?: Element): FakeElement {
  let focusVisible = false;
  const node = {
    ownerDocument: { body: body ?? null },
    closest: (selector: string) => {
      if (selector.includes('contenteditable') && kind.editable) return node;
      if (selector === '[role="tab"]' && kind.tab) return node;
      return null;
    },
    matches: (selector: string) => selector === ':focus-visible' && focusVisible,
    setFocusVisible: (value: boolean) => { focusVisible = value; },
  } as unknown as FakeElement;
  return node;
}

afterEach(() => clearSavedEditorViews());

describe('saved editor view state', () => {
  it('keeps one entry per key and returns the latest one', () => {
    saveEditorView('request:one:tests', state(10));
    saveEditorView('request:one:tests', state(42, 50));
    saveEditorView('request:two:tests', state(5));
    expect(savedEditorView('request:one:tests')).toMatchObject({ anchor: 42, head: 50 });
    expect(savedEditorView('request:two:tests')).toMatchObject({ anchor: 5 });
    expect(savedEditorView('request:three:tests')).toBeNull();
  });

  it('ignores the empty key', () => {
    saveEditorView('', state(10));
    expect(savedEditorView('')).toBeNull();
  });

  it('forgets the least recently saved editors past the limit', () => {
    for (let index = 0; index < 305; index += 1) saveEditorView(`key-${index}`, state(index));
    expect(savedEditorView('key-0')).toBeNull();
    expect(savedEditorView('key-4')).toBeNull();
    expect(savedEditorView('key-5')).toMatchObject({ anchor: 5 });
    expect(savedEditorView('key-304')).toMatchObject({ anchor: 304 });
  });

  it('clamps a restored selection to a document that got shorter', () => {
    expect(restorableSelection(state(80, 90), 50)).toEqual({ anchor: 50, head: 50 });
    expect(restorableSelection(state(10, 20), 50)).toEqual({ anchor: 10, head: 20 });
    expect(restorableSelection(null, 50)).toEqual({ anchor: 0, head: 0 });
  });
});

describe('restoring focus to an editor', () => {
  it('returns focus after a click on a tab', () => {
    const tab = element({ tab: true });
    notePointer(tab, 1_000);
    expect(editorCanTakeFocus(element({ tab: true }), 1_200)).toBe(true);
  });

  it('keeps focus where the user clicked when it was not a tab', () => {
    const body = element();
    notePointer(element(), 1_000);
    expect(editorCanTakeFocus(body, 1_200)).toBe(false);
  });

  it('never takes focus from another editor or field', () => {
    notePointer(element({ tab: true }), 1_000);
    expect(editorCanTakeFocus(element({ editable: true }), 1_200)).toBe(false);
  });

  it('leaves keyboard focus alone', () => {
    notePointer(element({ tab: true }), 1_000);
    const tab = element({ tab: true });
    tab.setFocusVisible(true);
    expect(editorCanTakeFocus(tab, 1_200)).toBe(false);
  });

  it('takes focus after a keyboard switch only when nothing else holds it', () => {
    const body = element();
    (body as unknown as { ownerDocument: { body: Element } }).ownerDocument.body = body;
    expect(editorCanTakeFocus(body)).toBe(true);
    expect(editorCanTakeFocus(null)).toBe(true);
    expect(editorCanTakeFocus(element({ tab: true }))).toBe(false);
  });
});
