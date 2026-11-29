---
title: "Cookies and URL encoding"
description: "Turn the cookie jar on or off for a request, and control how URLs are encoded."
---

Two settings decide what Kurlo adds to a request on its way out: cookies from the jar, and percent-encoding of the URL. Both are on by default.

## Cookie jar

The toggle **Use the cookie jar** controls whether `Set-Cookie` responses are stored and replayed:

- **On** (default) — cookies sent in responses are added to the per-workspace cookie jar. On subsequent requests to the same domain, matching cookies are attached automatically.
- **Off** — Kurlo neither stores nor sends jar cookies for this request. You can still set cookies manually via the `Cookie` header.

The jar is shared across all requests in a workspace. View / edit it via the cookie icon at the bottom of the activity rail.

See [Cookies](/docs/guides/cookies/) for manual cookie editing, matching rules, and backup behavior.

## URL encoding

**Encode URL automatically** (on by default) percent-encodes characters in path segments and query values when Kurlo sends the request. Examples:

- A space typed in a query value (`q=hello world`) becomes `q=hello+world`. An existing escape such as `%20` or `%2B` keeps its spelling.
- Cyrillic / emoji / other non-ASCII characters are encoded per RFC 3986.

Turn it off when a server expects non-standard encoding, or to test how it handles a raw URL: Kurlo then sends the URL byte for byte as you typed it.
