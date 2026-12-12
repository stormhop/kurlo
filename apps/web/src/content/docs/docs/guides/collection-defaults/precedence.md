---
title: "Precedence"
description: "How request, folder and collection values combine when the same header, auth or setting is set in several places."
---

When the same header, variable, auth or setting is set on the collection, a folder and the request, this page says which one is sent.

## Headers

Collection headers are added unless the request contains a row with the same key. Matching is case-insensitive. A request row therefore overrides, or can intentionally suppress, the collection row. Folder headers sit in between: a folder row overrides the collection and the folders above it, and a request row overrides them all.

## Variables

Collection variables are available as `{{name}}`. Active environment values override collection values with the same key:

```text
active environment > collection variable
```

Values marked **Secret** are masked in the UI and participate in Kurlo's local secret handling for Git-backed workspaces.

## Authentication

A request uses inherited auth only when its Auth type is **Inherit auth**. It then takes the auth of the nearest enclosing folder that sets one, or the collection's when no folder does. Selecting **No auth** or another explicit request auth type overrides both.

See [Authentication](/docs/guides/authentication/) for each supported scheme.

## Scripts and tests

**Unreleased.** The new test script order will be available in a future Kurlo release. In 3.3.2, tests run from the request through its folders, innermost first, to the collection.

Pre-request scripts and tests each run from the collection down to the request.

1. Collection pre-request script.
2. Folder pre-request scripts, outermost folder first.
3. Request pre-request script.
4. The network request.
5. Collection test script.
6. Folder test scripts, outermost folder first.
7. Request test script.

Scripts in the same phase share a scope. For example, define a helper in the collection's **Tests** tab.

```js
var helpers = { expectOk: () => pm.test("status is 200", () => pm.response.to.have.status(200)) }
```

Call it in the request's **Tests** tab.

```js
helpers.expectOk()
```

The pre-request phase and the test phase have separate scopes. If you need a helper in both, define it in both. Within one phase, declaring the same top-level `const`, `let` or `class` at two levels fails the request. Give each declaration a distinct name.

## Transport settings

Transport settings inherit per field. Editing a field in the request Settings tab marks only that field as overridden. Other fields can continue to inherit from the collection.

The request editor shows the applied collection defaults and labels individual values as inherited or overridden. Clicking **Reset** in the request Settings tab clears all request setting override markers, allowing collection values to apply again when the request is sent.

For proxy precedence beyond the collection, see [Proxy configuration](/docs/guides/proxy/).
