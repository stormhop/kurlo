import { decodeImage, MAX_IMAGE_TEXT, type DecodedImage } from './decodedImage';
import { decodeJwt, type JwtObject } from './jwt';
import { transformText } from './textEditing';

export type DecodedValue =
  | { kind: 'jwt'; header: JwtObject; payload: JwtObject }
  | { kind: 'time'; timestamp: number; unit: 'seconds' | 'milliseconds' }
  | { kind: 'base64'; text: string }
  | DecodedImage;

const JWT_RE = /(?:^|[^\w-])(eyJ[\w-]+\.[\w-]+\.[\w-]*)/;
const BASE64_RE = /^[A-Za-z0-9+/_-]+={0,2}$/;
const HEX_OR_UUID_RE = /^[0-9a-f-]+$/i;
const MIN_TIME = Date.UTC(2001, 8, 9, 1, 46, 40);
const MAX_TIME = Date.UTC(2100, 0, 1);
const MAX_INPUT = 256 * 1024;
const SHORT_BASE64 = 16;
const MIN_UNPADDED = 12;

function unquoted(text: string) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('"')) return trimmed;
  try {
    const value: unknown = JSON.parse(trimmed);
    return typeof value === 'string' ? value.trim() : trimmed;
  } catch {
    return trimmed;
  }
}

function decodeTime(text: string): DecodedValue | null {
  if (!/^(\d{10}(\.\d+)?|\d{13})$/.test(text)) return null;
  const unit = /^\d{13}$/.test(text) ? 'milliseconds' : 'seconds';
  const timestamp = unit === 'seconds' ? Math.round(Number(text) * 1000) : Number(text);
  return timestamp >= MIN_TIME && timestamp < MAX_TIME ? { kind: 'time', timestamp, unit } : null;
}

function decodeBase64(text: string): DecodedValue | null {
  const padded = text.endsWith('=');
  if (text.length < 8 || !BASE64_RE.test(text) || HEX_OR_UUID_RE.test(text)) return null;
  if (padded ? text.length % 4 !== 0 : text.length < MIN_UNPADDED || text.length % 4 === 1 || (text.length < SHORT_BASE64 && text.length % 4 !== 0)) return null;
  const decoded = transformText(text, 'decodeBase64');
  if (!decoded || /[^\P{C}\n\r\t\p{Cf}]/u.test(decoded)) return null;
  if (text.length < SHORT_BASE64 && /[^\t\n\r -~]/.test(decoded)) return null;
  try {
    const json: unknown = JSON.parse(decoded);
    if (json && typeof json === 'object') return { kind: 'base64', text: JSON.stringify(json, null, 2) };
  } catch {}
  return { kind: 'base64', text: decoded };
}

export function decodeValue(source: string): DecodedValue | null {
  if (source.length > MAX_IMAGE_TEXT) return null;
  const text = unquoted(source);
  const image = decodeImage(text);
  if (image) return image;
  if (source.length > MAX_INPUT) return null;
  const token = JWT_RE.exec(text)?.[1];
  if (token) {
    const decoded = decodeJwt(token);
    if (decoded.ok) return { kind: 'jwt', header: decoded.header, payload: decoded.payload };
  }
  return decodeTime(text) ?? decodeBase64(text.replace(/^Basic\s+/i, ''));
}

export function shortDuration(ms: number) {
  const seconds = Math.floor(Math.abs(ms) / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  const days = Math.floor(seconds / 86_400);
  return days < 365 ? `${days}d` : `${Math.floor(days / 365)}y`;
}

export function relativeTime(timestamp: number, now: number) {
  return timestamp <= now ? `${shortDuration(now - timestamp)} ago` : `in ${shortDuration(timestamp - now)}`;
}

export function jwtLifetime(payload: JwtObject, now: number): { state: 'valid' | 'invalid' | 'none'; label: string } {
  const exp = typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  const nbf = typeof payload.nbf === 'number' ? payload.nbf * 1000 : null;
  if (exp !== null && exp <= now) return { state: 'invalid', label: `Expired ${relativeTime(exp, now)}` };
  if (nbf !== null && nbf > now) return { state: 'invalid', label: `Valid ${relativeTime(nbf, now)}` };
  return exp === null ? { state: 'none', label: 'No expiry' } : { state: 'valid', label: `Valid for ${shortDuration(exp - now)}` };
}
