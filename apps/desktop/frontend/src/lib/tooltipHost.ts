export function tooltipHost(): HTMLElement {
  const existing = document.querySelector<HTMLElement>('body > .editor-tooltip-host');
  if (existing) return existing;
  const host = document.createElement('div');
  host.className = 'editor-tooltip-host';
  document.body.append(host);
  return host;
}
