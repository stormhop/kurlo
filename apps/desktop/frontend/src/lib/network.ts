import { resolveProxy } from './proxy';
import type { ProxyConfig } from './types/models';
import type { NetworkSettings } from './wire';

export const CA_CERTIFICATES_STORAGE_KEY = 'kurlo.caCertificates.v1';
export const SKIP_TLS_VERIFICATION_STORAGE_KEY = 'kurlo.skipTLSVerification.v1';
export const GLOBAL_SSL_OFF_NOTE = 'Turned off in Settings → Certificates';

export function sslVerificationNote(skipGlobally: boolean, fallback = ''): string {
  return skipGlobally ? GLOBAL_SSL_OFF_NOTE : fallback;
}

export function normalizeCertificatePaths(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const path = item.trim();
    if (path && !out.includes(path)) out.push(path);
  }
  return out;
}

export function loadCertificatePaths(): string[] {
  try {
    const raw = localStorage.getItem(CA_CERTIFICATES_STORAGE_KEY);
    return normalizeCertificatePaths(raw ? JSON.parse(raw) : []);
  } catch {
    return [];
  }
}

export function saveCertificatePaths(paths: string[]): void {
  try {
    localStorage.setItem(CA_CERTIFICATES_STORAGE_KEY, JSON.stringify(normalizeCertificatePaths(paths)));
  } catch {}
}

export function loadSkipTLSVerification(): boolean {
  try {
    return localStorage.getItem(SKIP_TLS_VERIFICATION_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveSkipTLSVerification(skip: boolean): boolean {
  try {
    if (skip) localStorage.setItem(SKIP_TLS_VERIFICATION_STORAGE_KEY, 'true');
    else localStorage.removeItem(SKIP_TLS_VERIFICATION_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function networkSettingsFor(config: ProxyConfig, caCertificates: string[], skipTLSVerification = false): NetworkSettings {
  const proxy = resolveProxy(config);
  return {
    proxyMode: proxy.proxyMode || 'system',
    proxyUrl: proxy.proxyUrl,
    proxyBypass: proxy.proxyBypass,
    caCertificates: normalizeCertificatePaths(caCertificates),
    skipTLSVerification: Boolean(skipTLSVerification),
  };
}

export function certificateFileName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}
