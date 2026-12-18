import { applyNetworkSettings, chooseCertificateFile, type CertificateFileInfo } from '../backend';
import { loadCertificatePaths, networkSettingsFor, normalizeCertificatePaths, saveCertificatePaths } from '../network';
import { DEFAULT_PROXY_CONFIG } from '../constants';
import type { ProxyConfig } from '../types/models';

class NetworkStore {
  paths = $state<string[]>([]);
  files = $state<CertificateFileInfo[]>([]);
  loaded = $state(false);
  private proxy: ProxyConfig = { ...DEFAULT_PROXY_CONFIG, auth: { ...DEFAULT_PROXY_CONFIG.auth } };
  private seq = 0;

  load() {
    this.paths = loadCertificatePaths();
  }

  async apply(proxy?: ProxyConfig) {
    if (proxy) this.proxy = proxy;
    const seq = ++this.seq;
    const files = await applyNetworkSettings(networkSettingsFor(this.proxy, this.paths));
    if (seq !== this.seq) return;
    this.files = files;
    this.loaded = true;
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
