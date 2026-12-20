---
title: "OAuth 2.0"
description: "Fix invalid_client errors, loopback redirect_uri mismatches, missing token refreshes, and OAuth in CI."
---

Resolve common OAuth 2.0 authorization, token exchange, and CI refresh issues.

## Token endpoint returns `invalid_client`

Most `invalid_client` errors come from a mismatch in how the token endpoint expects client credentials:

1. In the request's **Authorization → OAuth 2.0** tab, switch **Client authentication** between **Send as Basic auth header** (`client_secret_basic`) and **Send client credentials in body** (`client_secret_post`).
2. If your provider uses RFC 7523 JWT assertions, verify the **Audience** matches what the provider expects (by default Kurlo uses the token URL) and that the key ID (`kid`) matches your registered public key.
3. For Auth0 and similar providers, make sure the **Audience** field is set when requesting an API access token.

## Authorization Code fails with `redirect_uri` mismatch

Kurlo opens a temporary loopback listener on `127.0.0.1` with an ephemeral port and registers `/callback`.

- Make sure your OAuth application is configured as a **Native / Desktop** client that permits loopback redirects (`http://127.0.0.1:<port>/callback`, per RFC 8252).
- If your identity provider does not allow dynamic loopback ports, use **Device code** or **Client credentials** instead where supported.

## Access token does not refresh automatically

Kurlo refreshes an expired access token automatically before sending only when the authorization server issued a **refresh token**.

- Check that your requested **Scope** includes `offline_access` (or your provider's equivalent refresh scope).
- Confirm the **Refresh token** button appears in the OAuth 2.0 panel after signing in.

## Interactive OAuth 2.0 grants fail in `kurlo run`

`kurlo run` is headless and cannot open a browser for Authorization Code or Device Code sign-in. Either:

- Use **Client credentials** in CI with client ID and secret supplied via environment variables or a secret manager, or
- Reuse a saved refresh token from an earlier sign-in; see [OAuth 2.0 in CI](/docs/guides/cli-runner/oauth/).

## See also

- [OAuth 2.0](/docs/guides/authentication/oauth2/)
- [OAuth 2.0 in CI](/docs/guides/cli-runner/oauth/)
- [Connectivity](/docs/troubleshooting/connectivity/)
