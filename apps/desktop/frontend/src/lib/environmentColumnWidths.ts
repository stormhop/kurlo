import { rem } from './uiScale';

const minimum = [104, 78, 120, 104];
const storageKey = (workspaceId: string) => `kurlo.environmentColumnWidths.v1:${workspaceId}`;

export function resizeEnvironmentColumns(widths: number[], boundary: number, delta: number) {
  const result = [...widths];
  const direction = delta > 0 ? 1 : -1;
  const grow = delta > 0 ? boundary : boundary + 1;
  let left = Math.abs(delta);
  for (let i = grow + direction; i >= 0 && i < result.length && left > 0; i += direction) {
    const taken = Math.min(left, Math.max(0, widths[i] - minimum[i]));
    result[i] -= taken;
    result[grow] += taken;
    left -= taken;
  }
  return result;
}

export function environmentColumnTemplate(widths: number[] | null) {
  return widths?.map((width, i) => `minmax(${rem(minimum[i])}, ${width}fr)`).join(' ');
}

export function readEnvironmentWidths(workspaceId: string): number[] | null {
  try {
    const widths = JSON.parse(localStorage.getItem(storageKey(workspaceId)) ?? 'null');
    if (Array.isArray(widths) && widths.length === minimum.length &&
        widths.every((n, i) => Number.isFinite(n) && n >= minimum[i] - 1 && n <= 32768)) return widths;
  } catch {}
  return null;
}

export function writeEnvironmentWidths(workspaceId: string, widths: number[] | null) {
  try {
    if (widths) localStorage.setItem(storageKey(workspaceId), JSON.stringify(widths));
    else localStorage.removeItem(storageKey(workspaceId));
  } catch {}
}
