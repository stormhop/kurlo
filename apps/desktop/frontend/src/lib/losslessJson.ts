export class JsonNumber {
  constructor(readonly source: string) {}

  toJSON() {
    return Number(this.source);
  }

  toString() {
    return this.source;
  }
}

const TOKEN_RE = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

function unusedMarker(text: string) {
  let marker = '\uE000';
  while (text.includes(marker)) marker += '\uE000';
  return marker;
}

export function parseLosslessJson(text: string): unknown {
  const plain = JSON.parse(text) as unknown;
  const marker = unusedMarker(text);
  let changed = false;
  const marked = text.replace(TOKEN_RE, token => {
    if (token[0] === '"' || String(Number(token)) === token) return token;
    changed = true;
    return `"${marker}${token}"`;
  });
  if (!changed) return plain;
  return JSON.parse(marked, (_key, value: unknown) =>
    typeof value === 'string' && value.startsWith(marker) ? new JsonNumber(value.slice(marker.length)) : value);
}

export function stringifyLosslessJson(value: unknown, space?: number): string {
  const numbers: string[] = [];
  const write = (marker: string) => {
    numbers.length = 0;
    return JSON.stringify(value, function (this: Record<string, unknown>, key: string, item: unknown) {
      const original = this[key];
      if (!(original instanceof JsonNumber)) return item;
      numbers.push(original.source);
      return marker;
    }, space);
  };
  const plain = write('');
  if (!numbers.length) return plain;
  const marker = unusedMarker(plain);
  let index = 0;
  return write(marker).replaceAll(`"${marker}"`, () => numbers[index++]);
}
