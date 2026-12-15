import { describe, expect, it } from 'vitest';
import { formatJavaScript } from '../lib/scriptFormat';

describe('script formatting', () => {
  it('formats a one-line script with two-space indentation', async () => {
    const source = 'pm.test("ok",function(){const a={x:1};if(a.x){pm.expect(a.x).to.eql(1)}else{console.log("no")}});';
    expect(await formatJavaScript(source)).toBe([
      'pm.test("ok", function () {',
      '  const a = {',
      '    x: 1',
      '  };',
      '  if (a.x) {',
      '    pm.expect(a.x).to.eql(1)',
      '  } else {',
      '    console.log("no")',
      '  }',
      '});',
    ].join('\n'));
  });

  it('keeps {{variables}}, template strings, comments and at most one blank line', async () => {
    const source = 'const t = {{token}};\n\n\n\nlet s=`a${t}b`;// note\nconst ids=pm.response.json().items.map(x=>x.id)\n';
    expect(await formatJavaScript(source)).toBe('const t = {{token}};\n\nlet s = `a${t}b`; // note\nconst ids = pm.response.json().items.map(x => x.id)\n');
  });

  it('leaves an empty script alone', async () => {
    expect(await formatJavaScript('  \n')).toBeNull();
  });
});
