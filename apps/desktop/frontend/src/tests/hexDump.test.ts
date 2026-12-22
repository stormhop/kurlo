import { describe, expect, it } from 'vitest';
import { bytesFromBase64, hexDumpText, hexRows } from '../lib/hexDump';

describe('hex dump', () => {
  it('lines up offsets, bytes and text', () => {
    const bytes = bytesFromBase64(btoa('PK\x03\x04 hello\x00world!\xff'));
    const rows = hexRows(bytes, 4096, 16);
    expect(rows[0]).toEqual({ offset: '00001000', hex: '50 4b 03 04 20 68 65 6c  6c 6f 00 77 6f 72 6c 64', text: 'PK.. hello.world' });
    expect(rows[1].offset).toBe('00001010');
    expect(rows[1].hex).toHaveLength(rows[0].hex.length);
    expect(rows[1].text).toBe('!.');
    expect(hexDumpText(rows).split('\n')).toHaveLength(2);
    expect(hexRows(bytes, 0, 8)[0].hex).toBe('50 4b 03 04 20 68 65 6c');
  });
});
