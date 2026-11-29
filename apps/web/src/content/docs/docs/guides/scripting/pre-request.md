---
title: "Pre-request scripts"
description: "Change headers, URL and variables in a script that runs before the request is sent."
---

A pre-request script runs just before a request is sent. Use it to add a header that has to be computed, sign the request, change the URL for a region, or skip the request when it does not apply.

1. Open **Scripts → Pre-request** on the request.
2. Write the script with the [`pm.*` API](/docs/reference/scripting-api/). Type `pm.` for suggestions.
3. Send the request. The response's **Scripts** tab shows what the script logged and whether it failed.

A script on a folder or the collection runs before every request in it, in the [order shown in Precedence](/docs/guides/collection-defaults/precedence/#scripts-and-tests).

## Anatomy of a pre-request script

```js
// Set a trace header for every request
pm.request.headers.set("X-Trace", "kurlo-" + pm.variables.get("runId"))

// Override the URL conditionally
if (pm.environment.get("region") === "eu") {
  pm.request.set_url("https://eu.api.example.com" + pm.request.url)
}
```

If the pre-request script throws an error, the request is not sent.

![Pre-request JavaScript in the request Scripts tab](../../../../../assets/screenshots/scripting-pre-request.png)
