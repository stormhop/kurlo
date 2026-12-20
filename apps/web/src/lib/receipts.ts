export const RECEIPTS_CHECKED_ON = '20 December 2026';

export type Platform = 'macos' | 'windows' | 'linux';
export type Download = { file: string; bytes: number };
export type App = { name: string; version: string; source: string; downloads: Record<Platform, Download> };

export const platforms: { id: Platform; label: string }[] = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
];

export const apps: App[] = [
  {
    name: 'Kurlo',
    version: '3.3.3',
    source: 'https://github.com/stormhop/kurlo/releases/tag/v3.3.3',
    downloads: {
      macos: { file: 'Universal DMG', bytes: 33680401 },
      windows: { file: 'x64 installer', bytes: 19399243 },
      linux: { file: 'x64 AppImage', bytes: 17618112 },
    },
  },
  {
    name: 'Bruno',
    version: '4.4.0',
    source: 'https://github.com/usebruno/bruno/releases/tag/v4.4.0',
    downloads: {
      macos: { file: 'Apple Silicon DMG', bytes: 183254552 },
      windows: { file: 'x64 installer', bytes: 149932640 },
      linux: { file: 'x64 AppImage', bytes: 174813608 },
    },
  },
  {
    name: 'Postman',
    version: 'latest',
    source: 'https://www.postman.com/downloads/',
    downloads: {
      macos: { file: 'Apple Silicon ZIP', bytes: 206941463 },
      windows: { file: 'x64 installer', bytes: 214087136 },
      linux: { file: 'x64 tar.gz', bytes: 208168431 },
    },
  },
  {
    name: 'Insomnia',
    version: '13.5.0',
    source: 'https://github.com/Kong/insomnia/releases/tag/core%4013.5.0',
    downloads: {
      macos: { file: 'DMG', bytes: 405713650 },
      windows: { file: 'x64 NSIS installer', bytes: 575459512 },
      linux: { file: 'x64 AppImage', bytes: 677456481 },
    },
  },
];

export const mb = (bytes: number) => bytes / 1024 / 1024;

export const formatMb = (bytes: number) => `${mb(bytes) < 100 ? mb(bytes).toFixed(1) : Math.round(mb(bytes))} MB`;

export function smallestRival(platform: Platform) {
  return apps
    .filter(app => app.name !== 'Kurlo')
    .reduce((best, app) => (app.downloads[platform].bytes < best.downloads[platform].bytes ? app : best));
}

export function timesSmaller(platform: Platform, rival = smallestRival(platform)) {
  const kurlo = apps[0].downloads[platform].bytes;
  return Math.floor((rival.downloads[platform].bytes / kurlo) * 10) / 10;
}
