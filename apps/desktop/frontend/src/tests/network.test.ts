import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  CA_CERTIFICATES_STORAGE_KEY,
  GLOBAL_SSL_OFF_NOTE,
  SKIP_TLS_VERIFICATION_STORAGE_KEY,
  certificateFileName,
  loadCertificatePaths,
  loadSkipTLSVerification,
  networkSettingsFor,
  normalizeCertificatePaths,
  saveCertificatePaths,
  saveSkipTLSVerification,
  sslVerificationNote,
} from '../lib/network';
import { DEFAULT_PROXY_CONFIG } from '../lib/constants';

const memory = new Map<string, string>();
(globalThis as { localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'clear'> }).localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => { memory.set(key, String(value)); },
  removeItem: key => { memory.delete(key); },
  clear: () => memory.clear(),
};

const proxy = (patch: Partial<typeof DEFAULT_PROXY_CONFIG>) => ({ ...DEFAULT_PROXY_CONFIG, auth: { ...DEFAULT_PROXY_CONFIG.auth }, ...patch });

describe('network settings', () => {
  beforeEach(() => localStorage.clear());

  it('turns the proxy settings into what the backend applies', () => {
    expect(networkSettingsFor(proxy({ mode: 'system' }), [])).toEqual({ proxyMode: 'system', proxyUrl: '', proxyBypass: '', caCertificates: [], skipTLSVerification: false });
    expect(networkSettingsFor(proxy({ mode: 'off' }), ['/a.pem'], true)).toEqual({ proxyMode: 'off', proxyUrl: '', proxyBypass: '', caCertificates: ['/a.pem'], skipTLSVerification: true });
    expect(networkSettingsFor(proxy({
      mode: 'on', protocol: 'socks5', hostname: 'proxy.corp', port: 0, bypass: ' .internal ',
      auth: { enabled: true, username: 'me@corp', password: 'p:w' },
    }), [])).toEqual({ proxyMode: 'on', proxyUrl: 'socks5://me%40corp:p%3Aw@proxy.corp:1080', proxyBypass: '.internal', caCertificates: [], skipTLSVerification: false });
  });

  it('keeps a clean, unique list of certificate paths', () => {
    expect(normalizeCertificatePaths(['/a.pem', ' /a.pem ', '', 7, '/b.pem'])).toEqual(['/a.pem', '/b.pem']);
    expect(normalizeCertificatePaths('nope')).toEqual([]);
    saveCertificatePaths(['/a.pem', '/a.pem', 'C:\\certs\\root.cer']);
    expect(JSON.parse(localStorage.getItem(CA_CERTIFICATES_STORAGE_KEY) ?? '')).toEqual(['/a.pem', 'C:\\certs\\root.cer']);
    expect(loadCertificatePaths()).toEqual(['/a.pem', 'C:\\certs\\root.cer']);
    localStorage.setItem(CA_CERTIFICATES_STORAGE_KEY, '{broken');
    expect(loadCertificatePaths()).toEqual([]);
  });

  it('persists the global TLS verification toggle defaulting to verified', () => {
    expect(loadSkipTLSVerification()).toBe(false);
    saveSkipTLSVerification(true);
    expect(localStorage.getItem(SKIP_TLS_VERIFICATION_STORAGE_KEY)).toBe('true');
    expect(loadSkipTLSVerification()).toBe(true);
    expect(saveSkipTLSVerification(false)).toBe(true);
    expect(localStorage.getItem(SKIP_TLS_VERIFICATION_STORAGE_KEY)).toBeNull();
    expect(loadSkipTLSVerification()).toBe(false);
    localStorage.setItem(SKIP_TLS_VERIFICATION_STORAGE_KEY, 'not-a-bool');
    expect(loadSkipTLSVerification()).toBe(false);
  });

  it('restores verification when storage is full and reports a failed save', () => {
    saveSkipTLSVerification(true);
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(saveSkipTLSVerification(false)).toBe(true);
    expect(loadSkipTLSVerification()).toBe(false);
    expect(saveSkipTLSVerification(true)).toBe(false);
    setItem.mockRestore();
  });

  it('names a certificate by its file', () => {
    expect(certificateFileName('/etc/ssl/corp-root.pem')).toBe('corp-root.pem');
    expect(certificateFileName('C:\\certs\\root.cer')).toBe('root.cer');
  });

  it('shows the global-off note when SSL verification is disabled globally', () => {
    expect(sslVerificationNote(true)).toBe(GLOBAL_SSL_OFF_NOTE);
    expect(sslVerificationNote(true, 'Collection default: Off')).toBe(GLOBAL_SSL_OFF_NOTE);
    expect(sslVerificationNote(false, 'Collection default: Off')).toBe('Collection default: Off');
    expect(sslVerificationNote(false)).toBe('');
  });
});
