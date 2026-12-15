function pinnedTabsKey(root: string) {
  return 'kurlo.pinned-tabs.v1.' + JSON.stringify([root]);
}

export function readPinnedTabIds(root: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(pinnedTabsKey(root)) ?? '[]');
    return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0))] : [];
  } catch {
    return [];
  }
}

export function writePinnedTabIds(root: string, ids: string[]) {
  try {
    const key = pinnedTabsKey(root);
    if (ids.length) localStorage.setItem(key, JSON.stringify([...new Set(ids)]));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function orderOpenTabIds(openIds: string[], pinnedIds: string[]) {
  return [...new Set([...pinnedIds, ...openIds])];
}

export function moveOpenTab(openIds: string[], pinnedIds: string[], id: string, targetId: string, placement: 'before' | 'after') {
  if (id === targetId || !openIds.includes(id) || !openIds.includes(targetId)) return openIds;
  const pinned = new Set(pinnedIds);
  if (pinned.has(id) !== pinned.has(targetId)) return openIds;
  const next = openIds.filter(openId => openId !== id);
  const targetIndex = next.indexOf(targetId);
  next.splice(placement === 'after' ? targetIndex + 1 : targetIndex, 0, id);
  return next;
}

export function pinnedTabLayout(availableRem: number, count: number) {
  const budget = availableRem * 0.45;
  const minTab = 6.5;
  const moreButton = 2.5;
  const fits = count * minTab <= budget;
  const room = fits ? budget : Math.max(0, budget - moreButton);
  const visible = fits ? count : Math.floor(room / minTab);
  return { visible, width: visible ? Math.min(7.5, room / visible) : 0 };
}
