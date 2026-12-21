import { apps } from './receipts';

export const MEASURED_ON = '22 December 2026';

const measured = [
  { name: 'Kurlo', version: '3.3.4', start: 0.66, memory: 185, disk: 89 },
  { name: 'Bruno', version: '4.4.0', start: 1.34, memory: 456, disk: 541 },
  { name: 'Postman', version: '12.42.1', start: 1.69, memory: 497, disk: 479 },
  { name: 'Insomnia', version: '13.5.0', start: 2.39, memory: 704, disk: 1162 },
];

export const bench = measured.map(app => ({ ...app, bytes: apps.find(item => item.name === app.name)!.downloads.macos.bytes }));

type Key = 'start' | 'memory' | 'disk' | 'bytes';

export const times = (key: Key) => {
  const value = Math.floor((Math.min(...bench.slice(1).map(app => app[key])) / bench[0][key]) * 10) / 10;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
};
