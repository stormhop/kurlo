---
title: "Binary responses and previews"
description: "How Kurlo recognizes images, PDFs and other binary responses, previews them, and saves them to a file."
---

Images, PDFs, archives and other binary responses are not shown as text. Kurlo tells you what the bytes are and lets you preview or save them.

## Binary responses

A body that is not text — an image, a PDF, an archive, a font — is not rendered as text. Kurlo inspects the actual bytes rather than trusting `Content-Type`, so a payload mislabelled as `text/html` is still recognised, and shows what it found (the sniffed type and the size) with buttons to open the [preview](/docs/guides/response-viewer/preview/#preview) or save the body to a file.

**View hex** shows the bytes themselves: the offset, the values and the readable characters, 4,096 bytes at a time. Use it to check a file signature or a binary protocol. **Copy** copies the page you see.

## Preview

A **Preview** tab appears next to Body when the response is something worth rendering:

- **Images** (PNG, JPEG, GIF, WebP, BMP, AVIF, SVG, ICO) render on a checkerboard with their dimensions and size. An image response opens on this tab automatically, since the raw bytes are meaningless in the text view. An image served as `application/octet-stream` is still detected by sniffing its contents.
- **HTML** renders in a fully sandboxed frame. Scripts do not run and the page cannot load anything from the network or reach the app around it, so images and styles from other addresses stay out and the preview is safe for a response from any server. It is a rendering aid, not a browser.

Images over 16 MB, and any [truncated](/docs/guides/response-viewer/large-responses/#truncation) response, are not previewed.

## Related

- [Per-request settings](/docs/guides/request-settings/) — `httpVersion`, redirect policy, timeout, cookie jar
- [Request types](/docs/guides/request-types/) — GraphQL, SSE, WebSocket, Socket.IO, and gRPC response surfaces
- [Request history](/docs/guides/history/) — find recent requests and responses, with [retention and body limits](/docs/guides/history/retention/)
- [Code snippets](/docs/guides/code-generation/) — copy the request that produced this response in any supported language
- [Response examples](/docs/guides/examples/) — keep a response as a reviewable file, and diff against it later
- [Mock server](/docs/guides/mock-server/) — serve those examples over HTTP
