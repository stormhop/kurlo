---
title: "OAuth 1.0"
description: "Sign OAuth 1.0 requests with consumer and token credentials."
---

Use OAuth 1.0a ([RFC 5849](https://www.rfc-editor.org/rfc/rfc5849)) for older APIs that sign every request, such as Twitter/X v1.1, Trello, Flickr or Jira Server.

1. In **Authorization**, choose **OAuth 1.0**.
2. Enter the **consumer key** and **consumer secret**. To act for a user, also enter the **access token** and **token secret**. Use `{{variables}}` for the secrets.
3. Pick the **Signature method**: `HMAC-SHA1` (the default), `HMAC-SHA256`, `HMAC-SHA512`, `RSA-SHA1`, `RSA-SHA256`, `RSA-SHA512` or `PLAINTEXT`. The RSA methods take a PEM private key instead of the two secrets.
4. Choose where the parameters go in **Add parameters to**: the `Authorization: OAuth …` header (the default), the query string, or the body.

Kurlo generates a fresh **timestamp** and **nonce** on every send and signs the method, the URL and its query, and the fields of a form-urlencoded body.

**Advanced** holds the realm, the callback URL and the verifier of the three-legged flow, the version, **Include body hash** (`oauth_body_hash` for bodies that are not form-urlencoded) and **Sign empty parameters**. To debug a signature against another implementation, set a fixed timestamp and nonce there.

## Limits and details

- **Parameters in the body** work only with a form-urlencoded body, or with no body, which then becomes one.
- **Body size.** OAuth 1.0 reads the body into memory to sign it, so it refuses a body larger than 32 MB.

## See also

- [OAuth 2.0](/docs/guides/authentication/oauth2/)
- [Build a request body](/docs/guides/scripting/request-body/)
- [Inheriting auth](/docs/guides/authentication/inheritance/)
