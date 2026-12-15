const OPTIONS = {
  indent_size: 2,
  indent_char: ' ',
  preserve_newlines: true,
  max_preserve_newlines: 2,
  space_in_empty_paren: false,
  space_after_anon_function: true,
  brace_style: 'collapse',
  templating: ['handlebars'],
  end_with_newline: false,
  wrap_line_length: 0,
};

let loader: Promise<(source: string, options?: Record<string, unknown>) => string> | null = null;

function beautifier() {
  loader ??= import('js-beautify/js/lib/beautify.js').then(module => {
    const exports = module as unknown as { js_beautify?: typeof module.js_beautify; default?: { js_beautify?: typeof module.js_beautify } };
    const run = exports.js_beautify ?? exports.default?.js_beautify;
    if (!run) throw new Error('JavaScript formatter is unavailable');
    return run;
  });
  return loader;
}

export async function formatJavaScript(source: string): Promise<string | null> {
  if (!source.trim()) return null;
  const run = await beautifier();
  const trailing = source.endsWith('\n') ? '\n' : '';
  return run(source, OPTIONS).replace(/\s+$/, '') + trailing;
}
