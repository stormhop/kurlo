---
title: "Import a cURL command"
description: "Paste a cURL command into the URL bar to turn it into a request with its headers, body and auth."
---

The quickest way to turn a call from the terminal, the browser's DevTools or an API's documentation into a request: paste the cURL command into the URL bar.

## From curl

Paste a curl command directly into the URL bar of a new request. Kurlo parses:

- Method (`-X`)
- Headers (`-H`)
- Body (`-d`, `--data-raw`, `--data-binary`)
- File uploads (`-T`), sent as a binary body with `PUT`
- Query parameters (`--url-query`)
- Auth: Basic (`-u`), Digest (`--digest -u`), NTLM (`--ntlm -u`), Bearer (`--oauth2-bearer`) and AWS Signature v4 (`--aws-sigv4`)
- Multipart fields (`-F`)
- Another address for a host (`--resolve`, `--connect-to`), saved as [host overrides](/docs/guides/request-settings/http-transport/#connect-to-another-address)

Combined short flags such as `-sSL` or `-sSLo out.json` are read the way curl reads them. URL-only curl commands work too — `curl https://api.example.com/users` becomes a GET request.

When a command uses an option Kurlo cannot carry over, such as headers read from a file (`-H @headers.txt`) or `--negotiate`, the paste stops with a message naming the option instead of importing a request that would send something different.

## See also

- [HTTP](/docs/guides/request-types/http/)
- [Code snippets](/docs/guides/code-generation/)
- [Import .http or .rest files](/docs/guides/import-export/http-files/)
