---
title: "Variables from scripts"
description: "Set and clear variables from pre-request and test scripts, such as a token from a login response."
---

Scripts can store values for later requests, such as a token from a login response or an ID from a created record.

## Setting variables from scripts

```js
// Use in a test script after parsing a login response:
const body = pm.response.json()
pm.environment.set("authToken", body.access_token)
pm.environment.unset("authToken")

// Runtime-scoped:
pm.variables.set("traceId", "kurlo-" + Date.now())
```

A common pattern: a "login" request fetches a token and stores it under `authToken`. Every other request uses `Authorization: Bearer {{authToken}}` and inherits the value.

For the whole flow, see the tutorial [Log in once, reuse the token](/docs/getting-started/tutorials/login-token/). Every scope and method is listed in the [Scripting API](/docs/reference/scripting-api/variables/).
