import { describe, expect, it } from 'vitest';
import { decodeImage } from '../lib/decodedImage';
import { decodeValue } from '../lib/decodedValue';

const base64 = (bytes: number[] | string) => Buffer.from(bytes as string).toString('base64');
const filler = Array.from({ length: 60 }, (_, index) => (index * 37) % 256);
const text = (value: string) => [...Buffer.from(value)];
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...filler];
const jpeg = [0xff, 0xd8, 0xff, 0xe0, ...filler];
const gif = [...text('GIF89a'), ...filler];
const webp = [...text('RIFF'), 1, 2, 3, 4, ...text('WEBP'), ...filler];
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><text>é</text></svg>';

describe('decoded images', () => {
  it('recognizes images in plain Base64 by their content', () => {
    for (const [label, extension, bytes] of [['PNG', 'png', png], ['JPEG', 'jpg', jpeg], ['GIF', 'gif', gif], ['WebP', 'webp', webp]] as const) {
      expect(decodeImage(base64([...bytes])), label).toMatchObject({ kind: 'image', label, extension, bytes: bytes.length, base64: base64([...bytes]) });
    }
    for (const source of [svg, `<?xml version="1.0"?>\n<!-- logo -->\n${svg}`, `\n  ${svg}`, `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">${svg}`, `\uFEFF${svg}`]) {
      expect(decodeImage(base64(source)), source).toMatchObject({ label: 'SVG', extension: 'svg', src: `data:image/svg+xml;base64,${base64(source)}` });
    }
  });

  it('accepts URL-safe, unpadded and wrapped Base64', () => {
    const expected = base64(jpeg);
    expect(decodeImage(Buffer.from(jpeg).toString('base64url'))?.base64).toBe(expected);
    expect(decodeImage(expected.replace(/(.{20})/g, '$1\r\n'))?.base64).toBe(expected);
  });

  it('reads data URIs, with the content deciding over the declared type', () => {
    expect(decodeImage(`data:image/png;base64,${base64(png)}`)).toMatchObject({ label: 'PNG', bytes: png.length });
    expect(decodeImage(`data:image/png;base64,${base64(jpeg)}`)).toMatchObject({ label: 'JPEG' });
    expect(decodeImage(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`)).toMatchObject({ label: 'SVG', base64: base64(svg) });
    expect(decodeImage(`data:image/svg+xml;charset=utf-8;base64,${base64(svg)}`)).toMatchObject({ label: 'SVG' });
    expect(decodeImage(`data:image/avif;base64,${base64(filler)}`)).toMatchObject({ label: 'AVIF', extension: 'avif' });
    for (const uri of ['data:image/png;base64,***', 'data:image/png;base64,', 'data:text/plain;base64,aGVsbG8=', 'data:image/unknown;base64,aGVsbG8=', 'data:image/svg+xml,%E0%A4%A']) expect(decodeImage(uri), uri).toBeNull();
  });

  it('leaves other values to the text decoder', () => {
    for (const value of ['/9j/api/v1', 'iVBORw0KGgo', base64('<html><body>hello, this is a page</body></html>'), base64('<p>About <svg> in a long enough paragraph</p>'), base64([...text('RIFF'), 1, 2, 3, 4, ...text('WAVE'), ...filler])]) expect(decodeImage(value), value).toBeNull();
    expect(decodeValue(JSON.stringify(base64(png)))).toMatchObject({ kind: 'image', label: 'PNG' });
    expect(decodeValue(base64('<html><body>hello</body></html>'))).toMatchObject({ kind: 'base64' });
  });

  it('skips comments, instructions and a DOCTYPE with a subset before the svg element', () => {
    const prolog = '<?xml version="1.0"?><?xml-stylesheet href="a.css"?><!-- a > b --><!---->\n<!DOCTYPE svg [ <!ENTITY a "b>c"> ]>\n';
    expect(decodeImage(base64(prolog + svg))).toMatchObject({ label: 'SVG' });
    for (const source of ['<!-- <svg> never closed, padded to be long enough', '<!DOCTYPE svg [ <!ENTITY a "b"> never closed <svg>', '<?xml never closed, padded to be long <svg>', '<svgx>not an svg element, padded</svgx>', '<!DOCTYPE html><html>a page with <svg></svg></html>']) expect(decodeImage(base64(source)), source).toBeNull();
  });

  it('rejects crafted markup without hanging', () => {
    const started = performance.now();
    for (const unit of ['--><!--', '<!---->', '<?', '<!DOCTYPE [', '<!DOCTYPE>', ' ', '<!--']) {
      expect(decodeImage(base64('<!--' + unit.repeat(20_000))), unit).toBeNull();
      expect(decodeImage(base64(' <' + unit.repeat(20_000))), unit).toBeNull();
      expect(decodeImage(`data:image/png;base64,${';'.repeat(20_000)}`), unit).toBeNull();
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('reads images larger than the text limit, up to its own limit', () => {
    const large = base64([...png, ...new Array<number>(1_500_000).fill(7)]);
    expect(decodeValue(JSON.stringify(large))).toMatchObject({ kind: 'image', bytes: png.length + 1_500_000 });
    expect(decodeImage(`data:image/png;base64,${'A'.repeat(6 * 1024 * 1024)}`)).toBeNull();
  });
});
