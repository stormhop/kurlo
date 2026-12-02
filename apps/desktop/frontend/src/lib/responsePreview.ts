import type { HttpResponse } from './backend';

export type ResponsePreview =
  | { kind: 'none' }
  | { kind: 'image'; src: string; mediaType: string }
  | { kind: 'html'; html: string };

function headerValue(response: HttpResponse, name: string): string {
  const wanted = name.toLowerCase();
  for (const header of response.headers ?? []) {
    if (header.key.toLowerCase() === wanted) return header.value;
  }
  return '';
}

export function responseMediaType(response: HttpResponse): string {
  return headerValue(response, 'Content-Type').split(';')[0].trim().toLowerCase();
}

const PREVIEW_POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'">`;

const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml']);

export function responsePreviewFor(response: HttpResponse | null): ResponsePreview {
  if (!response) return { kind: 'none' };

  if (response.previewImageBase64 && response.previewMediaType) {
    return {
      kind: 'image',
      src: `data:${response.previewMediaType};base64,${response.previewImageBase64}`,
      mediaType: response.previewMediaType,
    };
  }

  if (!response.bodyIsBinary && HTML_TYPES.has(responseMediaType(response)) && (response.body ?? '').trim() !== '') {
    return { kind: 'html', html: PREVIEW_POLICY + response.body };
  }

  return { kind: 'none' };
}

export function responseHasPreview(response: HttpResponse | null): boolean {
  return responsePreviewFor(response).kind !== 'none';
}
