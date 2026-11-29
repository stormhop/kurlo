---
title: "NTLM"
description: "Authenticate to a server using Windows domain credentials."
---

Use NTLM for Windows services and intranet sites that sign you in with a domain account.

1. In **Authorization** of an HTTP, GraphQL or SSE request, choose **NTLM**.
2. Enter a username such as `DOMAIN\user` or `user@example.com`.
3. Enter the password, or a variable such as `{{ntlmPassword}}`.

![An HTTP request configured for NTLM with a password variable](../../../../../assets/screenshots/auth-ntlm.png)

Kurlo negotiates NTLMv2 over one HTTP/1.1 connection and keeps the credentials scoped to the request's origin.

## See also

- [Digest Auth](/docs/guides/authentication/digest/)
- [Global proxy settings](/docs/guides/proxy/global/)
- [Inheriting auth](/docs/guides/authentication/inheritance/)
