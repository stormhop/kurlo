export const SHOW_ALL_LIMIT = 1000;

export function showMoreLabel(shown: number, total: number, step: number, older = false): string {
  const next = Math.max(0, Math.min(step, total - shown));
  return `Show ${next.toLocaleString('en-US')} ${older ? 'older' : 'more'}`;
}

export function showAllOffered(shown: number, total: number, step: number, limit = SHOW_ALL_LIMIT): boolean {
  return total - shown > step && total <= limit;
}
