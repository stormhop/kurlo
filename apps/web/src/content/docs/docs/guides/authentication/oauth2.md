---
title: "OAuth 2.0"
description: "Choose a grant type, fetch a token, and configure refresh."
---

Use OAuth 2.0 when the API takes access tokens from an authorization server, such as Auth0, Okta, Keycloak, Azure AD or Google. Kurlo gets the token, sends it as `Authorization: Bearer …`, and refreshes it when it expires.

## Get an access token

1. In **Authorization**, choose **OAuth 2.0**.
2. Pick the **Grant type** your provider uses (see below) and fill in its URLs, the client ID and, if you have one, the client secret and scope. Use `{{variables}}` for secrets.
3. Click the button for the grant: **Get access token**, **Authorize in browser** or **Start device sign-in**.
4. Send the request. Kurlo adds the token to it.

![OAuth 2.0 Client Credentials form with token controls](../../../../../assets/screenshots/auth-oauth2-token-fetch.png)

If the provider returns a refresh token, Kurlo shows **Refresh token** and refreshes an expired access token by itself before sending a request.

## Grant types

- **Client credentials**: a service talks to an API as itself. Enter the token URL, client ID, client secret and optional scope, then click **Get access token**.
- **Authorization code**: you sign in as a user in the browser. Enter the authorization URL, token URL, client ID, optional client secret and scope, then click **Authorize in browser**. Kurlo opens the system browser and receives the callback through a temporary listener on `127.0.0.1`. **Use PKCE** is on by default, as recommended for public clients; with PKCE a client secret is optional.
- **Device code** (RFC 8628): for machines where a browser redirect cannot work, such as a headless machine or a remote session. Enter the device authorization URL, token URL and client ID, then click **Start device sign-in**. Kurlo shows the user code, opens the verification page and waits until you approve.
- **Password**: the legacy resource-owner grant of RFC 6749, with the token URL, username and password. Use it only where an internal token endpoint still requires it.

## Client authentication

**Client authentication** selects how the client identifies itself at the token endpoint. If token requests fail with `invalid_client`, this is usually the setting to change:

- **Send as Basic auth header**: HTTP Basic, the RFC 6749 default when a secret is set.
- **Send client credentials in body**: `client_id` and `client_secret` as form fields (`client_secret_post`), which some providers require instead.
- **Client secret JWT**: an RFC 7523 assertion signed with the client secret (HS256).
- **Private key JWT**: an RFC 7523 assertion signed with an RSA or ECDSA private key. Paste the key in PEM form (PKCS#1, PKCS#8 or SEC1); the algorithm is taken from the key unless you set it. The key field accepts a `{{variable}}`, so the key can live in workspace secrets rather than in the YAML.

**Audience** sends an `audience` parameter with the token request. It is not part of RFC 6749, but Auth0 requires it and several other providers accept it.

In CI, `kurlo run` gets its own token; see [OAuth 2.0 in CI](/docs/guides/cli-runner/oauth/).

## Limits and details

- **PKCE** uses the S256 method.
- **Device code polling** honours the server's `interval` and backs off on `slow_down`.
- **JWT assertions.** For both assertion methods the audience defaults to the token URL, which is what providers expect; override it if yours differs. Assertions are made fresh for each token request, with a random `jti` and a five-minute lifetime.
