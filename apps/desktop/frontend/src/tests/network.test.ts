import { describe, expect, it, beforeEach } from 'vitest';
import { CA_CERTIFICATES_STORAGE_KEY, certificateFileName, loadCertificatePaths, networkSettingsFor, normalizeCertificatePaths, saveCertificatePaths } from '../lib/network';
import { DEFAULT_PROXY_CONFIG } from '../lib/constants';

const memory = new Map<string, string>();
(globalThis as { localStorage?: Pick<Storage, 'getItem' | 'setItem' | 'clear'> }).localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => { memory.set(key, String(value)); },
  clear: () => memory.clear(),
};

const proxy = (patch: Partial<typeof DEFAULT_PROXY_CONFIG>) => ({ ...DEFAULT_PROXY_CONFIG, auth: { ...DEFAULT_PROXY_CONFIG.auth }, ...patch });

describe('network settings', () => {
  beforeEach(() => localStorage.clear());

  it('turns the proxy settings into what the backend applies', () => {
    expect(networkSettingsFor(proxy({ mode: 'system' }), [])).toEqual({ proxyMode: 'system', proxyUrl: '', proxyBypass: '', caCertificates: [] });
    expect(networkSettingsFor(proxy({ mode: 'off' }), ['/a.pem'])).toEqual({ proxyMode: 'off', proxyUrl: '', proxyBypass: '', caCertificates: ['/a.pem'] });
    expect(networkSettingsFor(proxy({
      mode: 'on', protocol: 'socks5', hostname: 'proxy.corp', port: 0, bypass: ' .internal ',
      auth: { enabled: true, username: 'me@corp', password: 'p:w' },
    }), [])).toEqual({ proxyMode: 'on', proxyUrl: 'socks5://me%40corp:p%3Aw@proxy.corp:1080', proxyBypass: '.internal', caCertificates: [] });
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

  it('names a certificate by its file', () => {
    expect(certificateFileName('/etc/ssl/corp-root.pem')).toBe('corp-root.pem');
    expect(certificateFileName('C:\\certs\\root.cer')).toBe('root.cer');
  });
});
