import { describe, expect, it } from 'vitest';
import { bodyPlaceholder, messagePlaceholder, type BodyEditorContext, type BodyEditorLang } from '../lib/bodyTemplates';

describe('body placeholders', () => {
  it('keeps editor placeholders on a single line', () => {
    const languages: BodyEditorLang[] = ['json', 'text', 'xml', 'html', 'javascript', 'graphql'];
    const contexts: BodyEditorContext[] = ['body', 'message', 'variables', 'binary'];

    for (const language of languages) {
      for (const context of contexts) {
        expect(bodyPlaceholder(language, context)).not.toMatch(/\r|\n/);
      }
    }
  });
});

describe('message placeholders', () => {
  it('gives every message editor the same hint for the same format', () => {
    expect(['json', 'text', 'xml', 'base64', 'hex', 'binary', 'tombstone'].map(messagePlaceholder)).toEqual([
      '{ "key": "value" }',
      'Enter a message to send',
      '<request><key>value</key></request>',
      'Base64 data, for example SGVsbG8=',
      'Hex bytes, for example 48 65 6c 6c 6f',
      'Provide binary data as Base64 or Hex',
      'Enter a message to send',
    ]);
  });
});
