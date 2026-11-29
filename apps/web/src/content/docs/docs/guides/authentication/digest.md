---
title: "Digest Auth"
description: "Authenticate against a server's Digest challenge."
---

Use Digest auth for servers that challenge with `WWW-Authenticate: Digest`. Choose **Digest auth** in **Authorization** and enter the username and password; nothing else needs configuring.

Kurlo sends the first request without credentials, reads the server's challenge, and sends the request again with the digest.

## Limits and details

- **Algorithms** (RFC 7616): `MD5`, `SHA-256`, `SHA-512-256`, and their `-sess` session variants. Kurlo echoes the algorithm token back exactly as the server named it.
- **Quality of protection.** Both `qop=auth` and `qop=auth-int` work. When a server offers both, plain `auth` is used so the body never has to be buffered. A challenge with no `qop` falls back to the legacy RFC 2069 form.
- **Hashed usernames.** Servers that advertise `userhash=true` get a hashed username.
- **Body size with `auth-int`.** It signs the body, so the whole body has to be hashed before the request goes out. A body over 32 MB, or one that cannot be read again, fails with a clear message.

## See also

- [Basic Auth](/docs/guides/authentication/basic/)
- [NTLM](/docs/guides/authentication/ntlm/)
- [Inheriting auth](/docs/guides/authentication/inheritance/)
