import { describe, expect, it } from 'vitest';
import { assertionCheck, assertionTarget, filterBasePath, jsonPathAtLine, responseExpression, responseFieldAtLine, suggestedVariableName, type JsonPath } from '../lib/responseFields';

const document = {
  data: { id: 'ord_1', items: [{ sku: 'a' }, { sku: 'b', tags: ['x', 'y'] }, [], {}], 'odd "key": [': true },
  matrix: [[1, 2], [3, 4]],
  text: '  } [ {\n',
  last: null,
};
const source = JSON.stringify(document, null, 2);
const lines = source.split('\n');

function read(path: JsonPath) {
  return path.reduce<unknown>((value, part) => (value as Record<string | number, unknown>)[part], document);
}

describe('response fields', () => {
  it('finds the field of every line of a formatted document', () => {
    const seen = new Set<string>();
    for (let line = 0; line < lines.length; line += 1) {
      const field = responseFieldAtLine(source, line);
      expect(field, lines[line]).not.toBeNull();
      expect(field!.value).toEqual(read(field!.path));
      seen.add(JSON.stringify(field!.path));
      expect(new Function('res', `return ${responseExpression(field!.path)}`)({ body: document })).toEqual(field!.value);
    }
    expect(seen).toContain('["data","items",1,"tags",1]');
    expect(seen).toContain('["matrix",1,0]');
    expect(seen).toContain('["data","odd \\"key\\": ["]');
    expect(jsonPathAtLine(lines, 0)).toEqual([]);
    expect(jsonPathAtLine(lines, lines.length - 1)).toEqual([]);
  });

  it('ignores text that is not valid JSON', () => {
    expect(responseFieldAtLine('{\n  "a": \n}', 1)).toBeNull();
    expect(responseFieldAtLine(source, 999)).toBeNull();
  });

  it('writes assertion targets the runner can read', () => {
    expect(assertionTarget([])).toBe('body');
    expect(assertionTarget([0, 'id'])).toBe('body[0].id');
    expect(assertionTarget(['a b', 'c.d', 'e]f'])).toBe('body["a b"]["c.d"].e]f');
    expect(assertionTarget(['a.b]'])).toBeNull();
    expect(assertionTarget(['{{x}}'])).toBeNull();
  });

  it('chooses a check that passes for the current value', () => {
    expect(assertionCheck('paid')).toEqual({ operator: 'eq', value: 'paid' });
    expect(assertionCheck('42')).toEqual({ operator: 'eq', value: '"42"' });
    expect(assertionCheck(' x ')).toEqual({ operator: 'eq', value: '" x "' });
    expect(assertionCheck('')).toEqual({ operator: 'eq', value: '""' });
    expect(assertionCheck(12.5)).toEqual({ operator: 'eq', value: '12.5' });
    expect(assertionCheck(null)).toEqual({ operator: 'eq', value: 'null' });
    expect(assertionCheck([1, 2])).toEqual({ operator: 'length', value: '2' });
    expect(assertionCheck({ a: 1 }).operator).toBe('exists');
    expect(assertionCheck(9007199254740992).operator).toBe('exists');
    expect(assertionCheck('{{token}}').operator).toBe('exists');
  });

  it('resolves filtered documents only when the filter names one value', () => {
    expect(filterBasePath('$.data.items[1]')).toEqual(['data', 'items', 1]);
    expect(filterBasePath('$.items[*].id')).toBeNull();
    expect(filterBasePath('$.items[-1]')).toBeNull();
    expect(filterBasePath('$[')).toBeNull();
  });

  it('suggests a variable name', () => {
    expect(suggestedVariableName(['data', 'items', 0])).toBe('items');
    expect(suggestedVariableName(['access token'])).toBe('access_token');
    expect(suggestedVariableName([0])).toBe('value');
  });
});
