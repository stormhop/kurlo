import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  searchKeymap,
  setSearchQuery,
} from '@codemirror/search';
import { StateEffect, StateField, type EditorState } from '@codemirror/state';
import { keymap, runScopeHandlers, type EditorView, type Panel, type ViewUpdate } from '@codemirror/view';
import { fixedPopover } from './fixedPopover';
import { shortcutComboLabel } from './stores/features/preferences';

type ToggleKey = 'caseSensitive' | 'wholeWord' | 'regexp';

const MATCH_COUNT_LIMIT = 9_999;

const setReplaceOpen = StateEffect.define<boolean>();

const replaceOpenField = StateField.define<boolean>({
  create: () => false,
  update(open, tr) {
    for (const effect of tr.effects) if (effect.is(setReplaceOpen)) open = effect.value;
    return open;
  },
});

function openReplace(view: EditorView) {
  if (view.state.readOnly) return false;
  view.dispatch({ effects: setReplaceOpen.of(true) });
  openSearchPanel(view);
  const field = view.dom.querySelector<HTMLInputElement>('.editor-search-replace-input');
  field?.focus();
  field?.select();
  return true;
}

const toggles: Array<{ key: ToggleKey; label: string; text: string; code: string; shortcut: string }> = [
  { key: 'caseSensitive', label: 'Match case', text: 'Aa', code: 'KeyC', shortcut: 'Alt+C' },
  { key: 'wholeWord', label: 'Match whole word', text: 'ab', code: 'KeyW', shortcut: 'Alt+W' },
  { key: 'regexp', label: 'Use regular expression', text: '.*', code: 'KeyR', shortcut: 'Alt+R' },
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

function withTip(button: HTMLElement, label: string, shortcut?: string) {
  const tip = element('span', 'resp-info-popover editor-search-tip', { role: 'tooltip', 'aria-hidden': 'true' });
  tip.append(label);
  if (shortcut) {
    const keys = element('kbd', 'editor-search-tip-keys');
    keys.textContent = shortcutComboLabel(shortcut);
    tip.append(keys);
  }
  button.classList.add('editor-search-tip-host');
  button.append(tip);
  return fixedPopover(button);
}

function replaceIcon(all: boolean) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0.9375rem');
  svg.setAttribute('height', '0.9375rem');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.4');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const shapes = all
    ? ['M2.5 3h4', 'M2.5 6h4', 'M4.5 6v3.5a2 2 0 0 0 2 2h3.5', 'M8.5 9.5l2 2-2 2', 'M12.5 3.5h1v10h-1']
    : ['M2.5 4h5', 'M4.5 4v5.5a2 2 0 0 0 2 2h4', 'M9 9.5l2 2-2 2', 'M13.5 9v5'];
  for (const d of shapes) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function chevronIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0.75rem');
  svg.setAttribute('height', '0.75rem');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M4.5 2.5L8 6l-3.5 3.5');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.4');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function createSearchPanel(view: EditorView): Panel {
  let query = getSearchQuery(view.state);
  const dom = element('div', 'editor-search', { role: 'search', 'aria-label': 'Find in editor' });
  const rows = element('div', 'editor-search-rows');
  const findRow = element('div', 'editor-search-row');
  const findField = element('div', 'field field-sm field-wrap editor-search-field');
  const input = element('input', '', { 'main-field': 'true', placeholder: 'Find', 'aria-label': 'Find', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false' });
  input.value = query.search;
  const tips: Array<{ destroy(): void }> = [];
  const toggleButtons = toggles.map(toggle => {
    const button = element('button', `btn btn-ghost btn-xs editor-search-toggle editor-search-toggle-${toggle.key}`, { type: 'button', 'aria-label': toggle.label, 'aria-pressed': String(query[toggle.key]) });
    const glyph = element('span', 'search-toggle-glyph');
    glyph.textContent = toggle.text;
    button.append(glyph);
    tips.push(withTip(button, toggle.label, toggle.shortcut));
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
  tips.push(withTip(prev, 'Previous match', 'Shift+Enter'), withTip(next, 'Next match', 'Enter'), withTip(close, 'Close', 'Escape'));
  findRow.append(findField, prev, next, close);
  rows.append(findRow);

  let replaceInput: HTMLInputElement | null = null;
  let replaceRow: HTMLElement | null = null;
  let expander: HTMLButtonElement | null = null;
  if (!view.state.readOnly) {
    expander = element('button', 'btn btn-ghost btn-icon btn-xs editor-search-expander', { type: 'button', 'aria-label': 'Toggle replace', 'aria-expanded': 'false' });
    expander.append(chevronIcon());
    tips.push(withTip(expander, 'Toggle replace', navigator.platform.toLowerCase().includes('mac') ? 'Meta+Alt+F' : 'Ctrl+H'));
    expander.addEventListener('mousedown', event => event.preventDefault());
    expander.addEventListener('click', () => {
      const open = !view.state.field(replaceOpenField, false);
      view.dispatch({ effects: setReplaceOpen.of(open) });
      (open ? replaceInput : input)?.focus();
    });
    dom.append(expander);
    replaceRow = element('div', 'editor-search-row editor-search-replace-row');
    const replaceField = element('div', 'field field-sm field-wrap editor-search-field');
    replaceInput = element('input', 'editor-search-replace-input', { placeholder: 'Replace', 'aria-label': 'Replace', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false' });
    replaceInput.value = query.replace;
    replaceField.append(replaceInput);
    const one = element('button', 'btn btn-ghost btn-icon btn-xs editor-search-replace', { type: 'button', 'aria-label': 'Replace' });
    one.append(replaceIcon(false));
    one.addEventListener('click', () => replaceNext(view));
    const all = element('button', 'btn btn-ghost btn-icon btn-xs editor-search-replace', { type: 'button', 'aria-label': 'Replace all' });
    all.append(replaceIcon(true));
    tips.push(withTip(one, 'Replace', 'Enter'), withTip(all, 'Replace all'));
    all.addEventListener('click', () => replaceAll(view));
    const spacer = element('span', 'btn btn-ghost btn-icon btn-xs editor-search-spacer', { 'aria-hidden': 'true' });
    replaceRow.append(replaceField, one, all, spacer);
    rows.append(replaceRow);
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

  function showReplace() {
    if (!replaceRow || !expander) return;
    const open = view.state.field(replaceOpenField, false) ?? false;
    replaceRow.hidden = !open;
    expander.setAttribute('aria-expanded', String(open));
    dom.classList.toggle('replacing', open);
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
    if (runScopeHandlers(view, event, 'search-panel')) {
      event.preventDefault();
      return;
    }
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
  dom.append(rows);
  showReplace();
  refresh();

  return {
    dom,
    top: true,
    mount() {
      input.select();
    },
    destroy() {
      for (const tip of tips) tip.destroy();
    },
    update(update: ViewUpdate) {
      if (update.transactions.some(tr => tr.effects.some(effect => effect.is(setReplaceOpen)))) showReplace();
      const queryChanged = update.transactions.some(tr => tr.effects.some(effect => effect.is(setSearchQuery)));
      if (queryChanged || update.docChanged || update.selectionSet) refresh();
    },
  };
}

export const editorSearch = [
  replaceOpenField,
  search({ top: true, createPanel: createSearchPanel }),
  keymap.of([{ key: 'Mod-h', mac: 'Mod-Alt-f', run: openReplace, preventDefault: true, scope: 'editor search-panel' }, ...searchKeymap]),
];
