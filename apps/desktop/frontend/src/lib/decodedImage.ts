import { transformText } from './textEditing';

export type DecodedImage = {
  kind: 'image';
  label: string;
  extension: string;
  base64: string;
  src: string;
  bytes: number;
};

const FORMATS: Record<string, { label: string; extension: string }> = {
  'image/png': { label: 'PNG', extension: 'png' },
  'image/jpeg': { label: 'JPEG', extension: 'jpg' },
  'image/webp': { label: 'WebP', extension: 'webp' },
  'image/gif': { label: 'GIF', extension: 'gif' },
  'image/svg+xml': { label: 'SVG', extension: 'svg' },
  'image/avif': { label: 'AVIF', extension: 'avif' },
  'image/bmp': { label: 'BMP', extension: 'bmp' },
  'image/x-icon': { label: 'ICO', extension: 'ico' },
};
const ALIASES: Record<string, string> = { 'image/jpg': 'image/jpeg', 'image/vnd.microsoft.icon': 'image/x-icon' };
const DATA_URI_RE = /^data:(image\/[\w.+-]+)((?:;[^;,]*)*),/i;
const BASE64_RE = /^[A-Za-z0-9+/]+$/;
const SVG_BASE64_RE = /^(?:P[A-P]|C[Q-Za-v]|D[Q-Za-f]|I[A-P]|77u)/;
const SVG_HEAD_CHARS = 16 * 1024;
const MIN_BASE64 = 32;
export const MAX_IMAGE_TEXT = 6 * 1024 * 1024;

function normalizeBase64(text: string) {
  const compact = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/={1,2}$/, '');
  if (!compact || compact.length % 4 === 1 || !BASE64_RE.test(compact)) return null;
  return compact.padEnd(Math.ceil(compact.length / 4) * 4, '=');
}

function startsWithSvg(source: string) {
  const text = source.replace(/^\u00EF\u00BB\u00BF/, '');
  let position = 0;
  while (position < text.length) {
    if (/\s/.test(text[position])) {
      position += 1;
      continue;
    }
    let end: number;
    if (text.startsWith('<!--', position)) end = text.indexOf('-->', position + 4) + 3;
    else if (text.startsWith('<?', position)) end = text.indexOf('?>', position + 2) + 2;
    else if (/^<!doctype/i.test(text.slice(position, position + 9))) {
      const close = text.indexOf('>', position);
      const subset = text.indexOf('[', position);
      end = subset !== -1 && subset < close ? text.indexOf('>', text.indexOf(']', subset) + 1) + 1 : close + 1;
    } else return /^<svg[\s>/]/i.test(text.slice(position, position + 5));
    if (end <= position + 2) return false;
    position = end;
  }
  return false;
}

function isSvg(base64: string) {
  if (!SVG_BASE64_RE.test(base64)) return false;
  try {
    return startsWithSvg(atob(base64.slice(0, SVG_HEAD_CHARS)));
  } catch {
    return false;
  }
}

function sniff(base64: string) {
  if (base64.startsWith('iVBORw0KGg')) return 'image/png';
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (/^R0lGOD[dl]h/.test(base64)) return 'image/gif';
  if (base64.startsWith('UklGR') && atob(base64.slice(0, 16)).slice(8) === 'WEBP') return 'image/webp';
  return isSvg(base64) ? 'image/svg+xml' : '';
}

function image(mediaType: string, base64: string): DecodedImage | null {
  const format = FORMATS[mediaType];
  if (!format) return null;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return { kind: 'image', ...format, base64, src: `data:${mediaType};base64,${base64}`, bytes: (base64.length / 4) * 3 - padding };
}

export function decodeImage(source: string): DecodedImage | null {
  if (source.length > MAX_IMAGE_TEXT) return null;
  const text = source.trim();
  const uri = DATA_URI_RE.exec(text);
  if (!uri) {
    if (text.length < MIN_BASE64) return null;
    const head = text.slice(0, 64).replace(/\s+/g, '');
    if (!/^(?:iVBORw0KGg|\/9j\/|_9j_|R0lGOD|UklGR)/.test(head) && !SVG_BASE64_RE.test(head)) return null;
    const base64 = normalizeBase64(text);
    return base64 ? image(sniff(base64), base64) : null;
  }
  const declared = uri[1].toLowerCase();
  const data = text.slice(uri[0].length);
  let base64: string | null;
  try {
    base64 = /;\s*base64\s*$/i.test(uri[2])
      ? normalizeBase64(data.includes('%') ? decodeURIComponent(data) : data)
      : transformText(decodeURIComponent(data), 'encodeBase64');
  } catch {
    return null;
  }
  return base64 ? image(sniff(base64) || (ALIASES[declared] ?? declared), base64) : null;
}
