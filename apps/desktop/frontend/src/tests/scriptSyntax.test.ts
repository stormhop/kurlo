import { describe, expect, it } from 'vitest';
import { scriptSyntaxIssue } from '../lib/scriptSyntax';
import { preRequestSnippets, testSnippets } from '../lib/scriptSnippets';

describe('script syntax issues', () => {
  it('accepts valid scripts, snippets and template variables', () => {
    for (const snippet of [...preRequestSnippets, ...testSnippets]) expect(scriptSyntaxIssue(snippet.code)).toBeNull();
    expect(scriptSyntaxIssue('pm.test("ok", () => pm.expect(body.id).to.eql({{id}}))')).toBeNull();
    expect(scriptSyntaxIssue('const re = /[(}]/g;\nconst s = "{(";\nconst t = `${ {a: 1}.a } )`;\n// }\n')).toBeNull();
    expect(scriptSyntaxIssue('if (!pm.response) return;\nconst data = await pm.sendRequest("x");')).toBeNull();
    expect(scriptSyntaxIssue('   \n')).toBeNull();
  });

  it('points at the bracket that is never closed', () => {
    const source = 'const a = [1, 2;\nfoo();';
    expect(scriptSyntaxIssue(source)).toEqual({ position: 10, message: "'[' is never closed" });
  });

  it('reports a closer that does not match the open bracket', () => {
    const source = 'pm.test("a", () => {\n  if (x) {\n    y("}")\n\n});';
    const issue = scriptSyntaxIssue(source)!;
    expect(issue.position).toBe(source.lastIndexOf(')'));
    expect(issue.message).toBe("Unexpected ')': '{' from line 1 is not closed");
    expect(scriptSyntaxIssue('foo());')!.message).toBe("Unexpected ')': nothing to close");
  });

  it('falls back to the first parse error', () => {
    expect(scriptSyntaxIssue('let = 5;')).toEqual({ position: 4, message: "Syntax error: unexpected '='" });
  });
});
