import { writable } from 'svelte/store';

export const CODE_FONT_STORAGE_KEY = 'kurlo.codeFont.v1';
export const CODE_FONT_SIZE_MIN = 10;
export const CODE_FONT_SIZE_MAX = 24;
export const DEFAULT_CODE_FONT_SIZE = 12;
export const CODE_FONT_FAMILY_MAX = 200;

export type CodeFont = { family: string; size: number };

export const DEFAULT_CODE_FONT: CodeFont = { family: '', size: DEFAULT_CODE_FONT_SIZE };

export const codeFont = writable<CodeFont>(DEFAULT_CODE_FONT);

export function normalizeCodeFontSize(value: unknown): number {
  const parsed = typeof value === 'string' ? Number.parseFloat(value) : value;
  if (typeof parsed !== 'number' || !Number.isFinite(parsed)) return DEFAULT_CODE_FONT_SIZE;
  return Math.min(CODE_FONT_SIZE_MAX, Math.max(CODE_FONT_SIZE_MIN, Math.round(parsed)));
}

export function normalizeCodeFontFamily(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\p{Cc}/gu, '').slice(0, CODE_FONT_FAMILY_MAX).trim();
}

export function normalizeCodeFont(value: unknown): CodeFont {
  const source = value && typeof value === 'object' ? value as Partial<CodeFont> : {};
  return { family: normalizeCodeFontFamily(source.family), size: normalizeCodeFontSize(source.size) };
}

export function codeFontFamilyList(family: string): string {
  return normalizeCodeFontFamily(family)
    .split(',')
    .map(name => name.replace(/["'\\;{}<>]/g, '').trim())
    .filter(Boolean)
    .map(name => `"${name}"`)
    .join(', ');
}

export function loadCodeFont(): CodeFont {
  try {
    const raw = localStorage.getItem(CODE_FONT_STORAGE_KEY);
    return raw ? normalizeCodeFont(JSON.parse(raw)) : DEFAULT_CODE_FONT;
  } catch {
    return DEFAULT_CODE_FONT;
  }
}

export function saveCodeFont(font: CodeFont): void {
  try {
    if (!font.family && font.size === DEFAULT_CODE_FONT_SIZE) localStorage.removeItem(CODE_FONT_STORAGE_KEY);
    else localStorage.setItem(CODE_FONT_STORAGE_KEY, JSON.stringify(font));
  } catch {}
}

export function applyCodeFont(font: CodeFont = loadCodeFont()): CodeFont {
  const normalized = normalizeCodeFont(font);
  codeFont.set(normalized);
  if (typeof document !== 'undefined') {
    const style = document.documentElement.style;
    const families = codeFontFamilyList(normalized.family);
    if (families) style.setProperty('--code-editor-font', `${families}, var(--font-mono)`);
    else style.removeProperty('--code-editor-font');
    if (normalized.size === DEFAULT_CODE_FONT_SIZE) style.removeProperty('--code-editor-size');
    else style.setProperty('--code-editor-size', `${normalized.size / 16}rem`);
  }
  return normalized;
}

export function setCodeFont(font: CodeFont): CodeFont {
  const applied = applyCodeFont(font);
  saveCodeFont(applied);
  return applied;
}
