import { describe, expect, it } from 'vitest';
import { formatJsonDocument, formatJsonText, stripJsonComments, validateJsonDocument } from '../lib/jsonEditing';

describe('jsonEditing', () => {
  it('formats JSON while preserving comments outside the active value', () => {
    const source = '{"b":2,"a":1}\n// disabled payload\n// {"x": true}';

    expect(formatJsonDocument(source)).toBe(`{
  "b": 2,
  "a": 1
}
// disabled payload
// {"x": true}`);
  });

  it('formats JSON while preserving comments inside the active value', () => {
    const source = '{\n  "a": 1,\n  // "b": 2,\n  "c": 3\n}';

    expect(formatJsonDocument(source)).toBe(`{
  "a": 1,
  // "b": 2,
  "c": 3
}`);
  });

  it('formats the request body shape with an inner disabled field and trailing disabled object', () => {
    const source = `{
  "email": "user@example.com",
        "login": "user@example.com",
  "userName": "example-user",
  "verifyTokenHash": "0123456789abcdef0123456789abcdef",
  "password": "old-secret",
  "newPassword": "new-secret",
  "deleteSession": true,
  // "firstName": "Ada",
  "lastName": "Lovelace"
}
// {
  // "dd": "ddd",
  // "ddd": "aaaa",
  // "ssss": "aaaa"
// } `;

    expect(formatJsonDocument(source)).toBe(`{
  "email": "user@example.com",
  "login": "user@example.com",
  "userName": "example-user",
  "verifyTokenHash": "0123456789abcdef0123456789abcdef",
  "password": "old-secret",
  "newPassword": "new-secret",
  "deleteSession": true,
  // "firstName": "Ada",
  "lastName": "Lovelace"
}
// {
  // "dd": "ddd",
  // "ddd": "aaaa",
  // "ssss": "aaaa"
// } `);
  });

  it('strips inline and block JSON comments without shifting positions', () => {
    const source = '{ "a": 1 // keep local note\n, "b": /* hidden */ 2 }';
    const stripped = stripJsonComments(source);

    expect(stripped).toHaveLength(source.length);
    expect(JSON.parse(stripped)).toEqual({ a: 1, b: 2 });
  });

  it('reports missing commas at the next property instead of at comments or EOF', () => {
    const source = '{\n  "a": 1\n  "b": 2\n}\n// trailing comment';
    const error = validateJsonDocument(source);

    expect(error?.position).toBe(source.indexOf('"b"'));
    expect(error?.message).toContain('Expected comma');
  });

  it('keeps every number and string exactly as written when formatting', () => {
    const source = '{"id":12345678901234567890,"ratio":1.10,"big":1e400,"neg":-0,"name":"caf\\u00e9 \\/ \\"q\\"","list":[ ],"map":{ }}';
    expect(formatJsonDocument(source)).toBe(`{
  "id": 12345678901234567890,
  "ratio": 1.10,
  "big": 1e400,
  "neg": -0,
  "name": "caf\\u00e9 \\/ \\"q\\"",
  "list": [],
  "map": {}
}`);
    expect(formatJsonDocument('// note\n{"id":9007199254740993}')).toBe('// note\n{\n  "id": 9007199254740993\n}');
  });

  it('formats ordinary JSON the same way JSON.stringify does', () => {
    const samples = [
      '{"a":1,"b":[1,2,{"c":null,"d":[]}],"e":{"f":true,"g":"x, y: z"}}',
      '[]',
      '"text"',
      '  42 ',
      '[{"nested":[[{}],[]]}, false]',
      '{"unicode":"ключ ✓","escape":"line\\nbreak"}',
    ];
    for (const sample of samples) {
      expect(formatJsonText(sample)).toBe(JSON.stringify(JSON.parse(sample), null, 2));
    }
  });

  it('refuses to format text that is not JSON', () => {
    expect(formatJsonText('{"id": {{id}}}')).toBeNull();
    expect(formatJsonText('{"a":1,}')).toBeNull();
    expect(formatJsonDocument('{"id": {{id}}}')).toBeNull();
  });
});
