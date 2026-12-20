---
title: "Test scripts"
description: "Write test scripts that check the response with pm.test and pm.expect."
---

A test script runs after the response arrives. Use it to check the response with `pm.test`, and to save values from it for the next requests. For simple checks, [assertions](/docs/guides/scripting/assertions/) need no code.

## Anatomy of a test script

```js
pm.test("status is 200", () => pm.response.to.have.status(200))
pm.test("response under 500ms", () => pm.expect(pm.response.responseTime).to.be.below(500))

const body = pm.response.json()
pm.test("has user id", () => pm.expect(body.user).to.have.property("id"))
pm.test("role is admin", () => pm.expect(body.user.role).to.equal("admin"))

// Persist for downstream requests
pm.environment.set("userId", body.user.id)
pm.log("captured userId:", body.user.id)
```

Each call to `pm.response.json()` parses the body again and returns a new object, as in Postman, so changing one result never affects another test. On large responses, parse once into a variable, as `body` above, instead of calling `pm.response.json()` inside every `pm.test`: a 1 MB body takes tens of milliseconds to parse.

![Passing test result and script output after an HTTP request](../../../../../assets/screenshots/response-viewer-tests.png)

To find a line in a long script, press `Cmd/Ctrl F` in the editor. The search bar has the same **Aa**, **ab** and **.\*** options as the response search, `Enter` and `Shift+Enter` move between matches, and the arrow on its left, or `Ctrl+H` (`Cmd+Option+F` on macOS), opens a row that replaces them. It works the same in pre-request scripts.

Test results appear in the response **Scripts** panel with pass/fail counts. A `pm.test` in a pre-request script is reported too: it appears in the **Pre-request** block and counts in the collection runner, `kurlo run` and `kurlo mcp`.

## Snippets

The **Snippets** row above both the pre-request and test script editors inserts working code at the caret — setting a variable, adding a header, editing or signing the body, asserting a status, or checking a JSON schema. Hovering a snippet shows the code it will insert.

## See also

- [Pre-request scripts](/docs/guides/scripting/pre-request/)
- [Assertions](/docs/guides/scripting/assertions/)
- [Scripting API](/docs/reference/scripting-api/)
