import { resolveProxy } from './proxy';
import type { ProxyConfig } from './types/models';
import type { NetworkSettings } from './wire';

export const CA_CERTIFICATES_STORAGE_KEY = 'kurlo.caCertificates.v1';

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

export function networkSettingsFor(config: ProxyConfig, caCertificates: string[]): NetworkSettings {
  const proxy = resolveProxy(config);
  return {
    proxyMode: proxy.proxyMode || 'system',
    proxyUrl: proxy.proxyUrl,
    proxyBypass: proxy.proxyBypass,
    caCertificates: normalizeCertificatePaths(caCertificates),
  };
}

export function certificateFileName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}
