import { applyNetworkSettings, chooseCertificateFile, type CertificateFileInfo } from '../backend';
import { loadCertificatePaths, loadSkipTLSVerification, networkSettingsFor, normalizeCertificatePaths, saveCertificatePaths, saveSkipTLSVerification } from '../network';
import { DEFAULT_PROXY_CONFIG } from '../constants';
import type { ProxyConfig } from '../types/models';

class NetworkStore {
  paths = $state<string[]>([]);
  files = $state<CertificateFileInfo[]>([]);
  skipTLSVerification = $state(false);
  loaded = $state(false);
  private proxy: ProxyConfig = { ...DEFAULT_PROXY_CONFIG, auth: { ...DEFAULT_PROXY_CONFIG.auth } };
  private seq = 0;

  load() {
    this.paths = loadCertificatePaths();
    this.skipTLSVerification = loadSkipTLSVerification();
  }

  async apply(proxy?: ProxyConfig) {
    if (proxy) this.proxy = proxy;
    const seq = ++this.seq;
    const files = await applyNetworkSettings(networkSettingsFor(this.proxy, this.paths, this.skipTLSVerification));
    if (seq !== this.seq) return;
    this.files = files;
    this.loaded = true;
  }

  async setSkipTLSVerification(skip: boolean) {
    this.skipTLSVerification = Boolean(skip);
    saveSkipTLSVerification(this.skipTLSVerification);
    await this.apply();
  }

  async setPaths(paths: string[]) {
    this.paths = normalizeCertificatePaths(paths);
    saveCertificatePaths(this.paths);
    await this.apply();
  }

  async add(): Promise<string> {
    const path = await chooseCertificateFile();
    if (!path) return '';
    await this.setPaths([...this.paths, path]);
    return path;
  }

  async remove(path: string) {
    await this.setPaths(this.paths.filter(item => item !== path));
  }
}

export const networkStore = new NetworkStore();
