import type { RequestType } from './types/models';

export const PROTOCOL_GROUPS: { label: string; types: RequestType[] }[] = [
  { label: 'API', types: ['graphql', 'grpc'] },
  { label: 'Realtime', types: ['ws', 'socketio'] },
  { label: 'Messaging', types: ['kafka', 'mqtt', 'nats', 'amqp'] },
  { label: 'AI & tools', types: ['mcp', 'ai'] },
];

export type OptionBox = { left: number; top: number; width: number; height: number };

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function nextOptionIndex(boxes: OptionBox[], current: number, key: string): number {
  if (!boxes.length) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return boxes.length - 1;
  const [dx, dy] = ARROWS[key] ?? [0, 0];
  if (!dx && !dy) return current;
  if (current < 0) return 0;
  const from = boxes[current];
  const middle = (box: OptionBox) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  const start = middle(from);
  let best = current;
  let bestAlong = Infinity;
  let bestAcross = Infinity;
  boxes.forEach((box, index) => {
    if (index === current) return;
    const at = middle(box);
    const along = dx ? (at.x - start.x) * dx : (at.y - start.y) * dy;
    const across = Math.abs(dx ? at.y - start.y : at.x - start.x);
    if (along < 1 || (dx && across >= from.height / 2)) return;
    if (along < bestAlong - 1 || (Math.abs(along - bestAlong) <= 1 && across < bestAcross)) {
      best = index;
      bestAlong = along;
      bestAcross = across;
    }
  });
  return best;
}

export function pickerMenu(node: HTMLElement) {
  const options = () => Array.from(node.querySelectorAll<HTMLElement>('[role="option"]:not(:disabled)'));

  function fit() {
    const margin = parseFloat(getComputedStyle(document.documentElement).fontSize) / 2;
    let bottom = window.innerHeight;
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowY !== 'visible') bottom = Math.min(bottom, parent.getBoundingClientRect().bottom);
    }
    node.style.maxHeight = `${Math.max(0, bottom - node.getBoundingClientRect().top - margin)}px`;
  }

  function onKeydown(event: KeyboardEvent) {
    if (!(event.key in ARROWS) && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    event.stopPropagation();
    const items = options();
    const index = nextOptionIndex(items.map(item => item.getBoundingClientRect()), items.indexOf(document.activeElement as HTMLElement), event.key);
    items[index]?.focus();
  }

  fit();
  window.addEventListener('resize', fit);
  node.addEventListener('keydown', onKeydown);
  const items = options();
  (items.find(item => item.getAttribute('aria-selected') === 'true') ?? items[0])?.focus({ preventScroll: true });

  return {
    destroy() {
      window.removeEventListener('resize', fit);
      node.removeEventListener('keydown', onKeydown);
    },
  };
}
