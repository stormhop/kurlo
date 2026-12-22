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

## Share one token between requests

Set OAuth 2.0 on a collection or folder instead of filling it in on every request:

1. Open **Settings** from the **⋯** menu of the collection or folder and go to **Auth**.
2. Choose **OAuth 2.0**, fill in the same fields as on a request and get the token there.
3. With manual saving, click **Save**.
4. Set **Authorization** of the requests to **Inherit auth**.

All these requests send the same token. When it expires, Kurlo refreshes it with the refresh token and saves the new one to the collection or folder. To switch between tokens, for example of an admin and a customer, use [profiles](#oauth-20-profiles).

## OAuth 2.0 profiles

A profile is a named set of OAuth 2.0 settings, such as *Admin* or *Customer*. Requests, folders and collections of the workspace select it instead of repeating the settings.

1. Fill in the OAuth 2.0 form on a request, folder or collection and click **Save as profile…**.
2. Elsewhere, choose **OAuth 2.0** and pick the profile in **Profile**.
3. For authorization code and device code, sign in once in each environment. For client credentials and password, Kurlo gets the token on the first send.

To send one request as another user, pick another profile on it. **Edit settings**, **Rename** and **Delete** are in the **•••** menu next to the profile. A change applies everywhere the profile is selected.

Each environment has its own token, so switching from *dev* to *prod* never sends a *dev* token. The settings are saved in `workspace.yml` and shared through Git; tokens and literal secrets stay on your device. `kurlo run` gets its own token for a profile, see [OAuth 2.0 in CI](/docs/guides/cli-runner/oauth/).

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

- **No refresh token.** Providers usually do not return one for client credentials. A profile gets a new token on the next send. Without a profile, get a new one with the same button.
- **Profiles without a token.** If Kurlo cannot get a token for a profile, or the profile was deleted, the request is not sent and the error says why.
- **SSE, WebSocket, Socket.IO, MCP and AI requests** use the saved token of a profile but do not get or refresh it by themselves. Use the button in **Auth** first.
- **Exports** to Postman, OpenCollection, Insomnia and OpenAPI contain the settings of the profile instead of a link to it.
- **PKCE** uses the S256 method.
- **Device code polling** honours the server's `interval` and backs off on `slow_down`.
- **JWT assertions.** For both assertion methods the audience defaults to the token URL, which is what providers expect; override it if yours differs. Assertions are made fresh for each token request, with a random `jti` and a five-minute lifetime.
