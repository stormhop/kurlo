---
title: "JWT Bearer"
description: "Sign a new token at send time with a secret or private key."
---

Choose **JWT Bearer** when an API expects a JSON Web Token that you sign yourself, for example a service-to-service call or a gateway that checks a shared secret. Kurlo signs a fresh token on every send, so you never paste a token that has expired.

## Sign a token

1. In **Authorization**, choose **JWT Bearer**.
2. Pick the **Algorithm** and enter the key:
   - `HS256`, `HS384` or `HS512` with a shared **Secret**. Tick **Secret is base64-encoded** when the secret you were given is base64.
   - `RS256`–`RS512`, `PS256`–`PS512` or `ES256`–`ES512` with a **Private key** in PEM form (PKCS#1, PKCS#8 or SEC1).

   Both fields accept a `{{variable}}`, so the key can stay in a secret environment variable.
3. Write the **Payload**: the claims as a JSON object, such as `{ "sub": "{{userId}}", "role": "admin" }`. `{{variables}}` and [dynamic variables](/docs/guides/environments/dynamic-variables/) are resolved on send.
4. Set **Expires in, seconds**, such as `300`. Kurlo adds `iat` (now) and `exp` (now plus the lifetime) unless the payload already sets them. Leave it empty to send the payload as written.
5. Send the request.

![JWT Bearer auth with an HS256 secret, header prefix and a five-minute lifetime](../../../../../assets/screenshots/auth-jwt.png)

**Add token to** chooses where the token goes: the `Authorization` header with a **Header prefix** (`Bearer` by default), or a **Query string** parameter (`token` by default). **Advanced → Extra header fields** adds JSON fields to the token header, such as `{ "kid": "key-1" }`.

## Preview the token

**Preview token** signs a token the way the next send would, with the active environment's variables, dynamic variables, `iat` and `exp` filled in. It shows the encoded token, which **Copy token** puts on the clipboard for use in another tool, and below it the header and the claims that ended up in it. A token without `exp` is marked **No expiry**.

## Limits and details

- **Errors.** A payload that is not valid JSON, or a key that does not match the algorithm, stops the send with the reason in the response panel.
- **Header fields.** `alg` always follows the chosen algorithm, whatever the extra header fields say.
- **gRPC** requests send the token as `authorization` metadata.
- **CLI and MCP.** The same signing runs in `kurlo run` and `kurlo mcp`.
- **Code snippets.** Generated code and **Copy as cURL** cannot sign, so they write a `{{jwtToken}}` placeholder; replace it with a token from **Preview token**.
- **Postman.** JWT Bearer auth imports and exports with every setting except **Expires in**, which Postman does not have.
- **Load tests.** A k6 load test sends these requests without auth and says so in the export warnings.
