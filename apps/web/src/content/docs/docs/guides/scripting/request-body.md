---
title: "Build a request body"
description: "Read and rewrite the request body in a pre-request script, for example to sign it."
---

Some APIs want a signature or a nonce computed over the exact body you send. A pre-request script can read the body and rewrite it before it goes out.

## Building the request body

For example, add a nonce to a JSON body and sign the result:

```js
const payload = pm.request.body.json()
payload.nonce = pm.crypto.randomHex(8)
pm.request.body.update(JSON.stringify(payload))
pm.request.headers.set("X-Signature", pm.crypto.hmacSha256(pm.request.body.raw, pm.environment.get("secret")))
```

See [`pm.request.body`](/docs/reference/scripting-api/request/) for the details, including how binary file bodies behave.
