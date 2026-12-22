export const HEX_PAGE_BYTES = 4096;

export type HexRow = { offset: string; hex: string; text: string };

export function bytesFromBase64(data: string): Uint8Array {
  return Uint8Array.from(atob(data), char => char.charCodeAt(0));
}

export function hexRows(bytes: Uint8Array, start: number, perRow: number): HexRow[] {
  const rows: HexRow[] = [];
  const width = perRow * 3 + Math.floor((perRow - 1) / 8) - 1;
  for (let at = 0; at < bytes.length; at += perRow) {
    const slice = Array.from(bytes.subarray(at, at + perRow));
    const hex = slice.map((byte, index) => `${index && index % 8 === 0 ? ' ' : ''}${byte.toString(16).padStart(2, '0')}`).join(' ');
    rows.push({
      offset: (start + at).toString(16).padStart(8, '0'),
      hex: hex.padEnd(width),
      text: slice.map(byte => (byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '.')).join(''),
    });
  }
  return rows;
}

export function hexDumpText(rows: HexRow[]): string {
  return rows.map(row => `${row.offset}  ${row.hex}  ${row.text}`).join('\n');
}
