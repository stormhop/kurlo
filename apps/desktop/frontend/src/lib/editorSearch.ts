import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  search,
  searchKeymap,
  setSearchQuery,
} from '@codemirror/search';
import type { EditorState } from '@codemirror/state';
import { keymap, type EditorView, type Panel, type ViewUpdate } from '@codemirror/view';

type ToggleKey = 'caseSensitive' | 'wholeWord' | 'regexp';

const MATCH_COUNT_LIMIT = 9_999;

const toggles: Array<{ key: ToggleKey; label: string; text: string; code: string }> = [
  { key: 'caseSensitive', label: 'Match case', text: 'Aa', code: 'KeyC' },
  { key: 'wholeWord', label: 'Match whole word', text: 'ab', code: 'KeyW' },
  { key: 'regexp', label: 'Use regular expression', text: '.*', code: 'KeyR' },
];

export function editorSearchCount(state: EditorState, query: SearchQuery): { current: number; total: number } {
  if (!query.valid) return { current: 0, total: 0 };
  const selection = state.selection.main;
  const cursor = query.getCursor(state);
  let total = 0;
  let current = 0;
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    total += 1;
    if (!current && next.value.from === selection.from && next.value.to === selection.to) current = total;
    if (total >= MATCH_COUNT_LIMIT) break;
  }
  return { current, total };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, attrs: Record<string, string> = {}) {
  const node = document.createElement(tag);
  node.className = className;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function searchIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0.8125rem');
  svg.setAttribute('height', '0.8125rem');
  svg.setAttribute('viewBox', '0 0 13 13');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const circle = document.createElementNS(ns, 'circle');
  circle.setAttribute('cx', '5.8');
  circle.setAttribute('cy', '5.8');
  circle.setAttribute('r', '3.8');
  circle.setAttribute('stroke', 'currentColor');
  circle.setAttribute('stroke-width', '1.3');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M8.7 8.7l2.7 2.7');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.3');
  path.setAttribute('stroke-linecap', 'round');
  svg.append(circle, path);
  return svg;
}

function createSearchPanel(view: EditorView): Panel {
  let query = getSearchQuery(view.state);
  const dom = element('div', 'editor-search', { role: 'search', 'aria-label': 'Find in editor' });
  const findRow = element('div', 'editor-search-row');
  const findField = element('div', 'field field-sm field-wrap editor-search-field');
  const input = element('input', '', { 'main-field': 'true', placeholder: 'Find', 'aria-label': 'Find', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false' });
  input.value = query.search;
  const toggleButtons = toggles.map(toggle => {
    const button = element('button', `btn btn-ghost btn-xs editor-search-toggle editor-search-toggle-${toggle.key}`, { type: 'button', 'aria-label': toggle.label, 'aria-pressed': String(query[toggle.key]) });
    const glyph = element('span', 'search-toggle-glyph');
    glyph.textContent = toggle.text;
    button.append(glyph);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => commit({ [toggle.key]: !query[toggle.key] }));
    return button;
  });
  const count = element('span', 'editor-search-count', { 'aria-live': 'polite' });
  findField.append(searchIcon(), input, ...toggleButtons, count);
  const prev = element('button', 'btn btn-ghost btn-icon btn-xs editor-search-nav', { type: 'button', 'aria-label': 'Previous match' });
  prev.textContent = '↑';
  prev.addEventListener('click', () => findPrevious(view));
  const next = element('button', 'btn btn-ghost btn-icon btn-xs editor-search-nav', { type: 'button', 'aria-label': 'Next match' });
  next.textContent = '↓';
  next.addEventListener('click', () => findNext(view));
  const close = element('button', 'btn btn-ghost btn-icon btn-xs editor-search-close', { type: 'button', 'aria-label': 'Close search' });
  close.textContent = '×';
  close.addEventListener('click', () => { closeSearchPanel(view); view.focus(); });
  findRow.append(findField, prev, next, close);
  dom.append(findRow);

  let replaceInput: HTMLInputElement | null = null;
  if (!view.state.readOnly) {
    const replaceRow = element('div', 'editor-search-row');
    const replaceField = element('div', 'field field-sm field-wrap editor-search-field');
    replaceInput = element('input', '', { placeholder: 'Replace', 'aria-label': 'Replace', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false' });
    replaceInput.value = query.replace;
    replaceField.append(replaceInput);
    const one = element('button', 'btn btn-ghost btn-xs editor-search-replace', { type: 'button' });
    one.textContent = 'Replace';
    one.addEventListener('click', () => replaceNext(view));
    const all = element('button', 'btn btn-ghost btn-xs editor-search-replace', { type: 'button' });
    all.textContent = 'Replace all';
    all.addEventListener('click', () => replaceAll(view));
    replaceRow.append(replaceField, one, all);
    dom.append(replaceRow);
    replaceInput.addEventListener('input', () => commit({}));
    replaceInput.addEventListener('keydown', event => onKeydown(event, true));
  }

  function commit(change: Partial<Record<ToggleKey, boolean>>) {
    const nextQuery = new SearchQuery({
      search: input.value,
      caseSensitive: change.caseSensitive ?? query.caseSensitive,
      wholeWord: change.wholeWord ?? query.wholeWord,
      regexp: change.regexp ?? query.regexp,
      replace: replaceInput?.value ?? query.replace,
      literal: query.literal,
    });
    if (!nextQuery.eq(query)) view.dispatch({ effects: setSearchQuery.of(nextQuery) });
  }

  function refresh() {
    query = getSearchQuery(view.state);
    if (document.activeElement !== input && input.value !== query.search) input.value = query.search;
    if (replaceInput && document.activeElement !== replaceInput && replaceInput.value !== query.replace) replaceInput.value = query.replace;
    toggleButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(query[toggles[index].key])));
    const invalid = Boolean(query.search) && !query.valid;
    findField.classList.toggle('invalid', invalid);
    input.setAttribute('aria-invalid', String(invalid));
    if (!query.search) {
      count.textContent = '';
    } else {
      const result = editorSearchCount(view.state, query);
      const total = result.total >= MATCH_COUNT_LIMIT ? `${MATCH_COUNT_LIMIT}+` : String(result.total);
      count.textContent = result.current ? `${result.current}/${total}` : `${total} found`;
    }
    prev.disabled = next.disabled = !query.valid;
  }

  function onKeydown(event: KeyboardEvent, replacing = false) {
    const toggle = event.altKey && !event.ctrlKey && !event.metaKey ? toggles.find(item => item.code === event.code) : undefined;
    if (toggle) {
      event.preventDefault();
      commit({ [toggle.key]: !query[toggle.key] });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (replacing) replaceNext(view);
      else if (event.shiftKey) findPrevious(view);
      else findNext(view);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeSearchPanel(view);
      view.focus();
    }
  }

  input.addEventListener('input', () => commit({}));
  input.addEventListener('keydown', event => onKeydown(event));
  refresh();

  return {
    dom,
    top: true,
    mount() {
      input.select();
    },
    update(update: ViewUpdate) {
      const queryChanged = update.transactions.some(tr => tr.effects.some(effect => effect.is(setSearchQuery)));
      if (queryChanged || update.docChanged || update.selectionSet) refresh();
    },
  };
}

export const editorSearch = [search({ top: true, createPanel: createSearchPanel }), keymap.of(searchKeymap)];
