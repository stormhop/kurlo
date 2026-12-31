---
title: "Variable scopes"
description: "Which scope a variable's value comes from, how to check and edit it in place, and how nested variables resolve."
---

Every `{{variable}}` in Kurlo resolves through a fixed scope order, so you can share defaults across a workspace and override them per environment, request, or data row.

## Scopes

A name is looked up in five scopes; when the same name exists in several, the later one in this list wins:

1. **Globals** — **Environments → Globals**, plus values scripts write with `pm.globals.set(...)` or `pm.variables.set(...)`.
2. **Collection variables** — defaults saved with the collection.
3. **Active environment variables** — the selected environment for the workspace.
4. **Request variables** — the request's [**Vars**](/docs/guides/environments/request-variables/) tab.
5. **Data row** — the current row of a data file in the [Collection Runner](/docs/guides/collection-runner/) or [`kurlo run --data`](/docs/guides/cli-runner/data/#data-driven-runs).

In the CLI, [`--var`](/docs/guides/cli-runner/data/#variables) wins over request variables, and only the data row wins over `--var`.

If nothing matches, the literal `{{name}}` is left untouched so the unresolved template is visible.

### Check a variable from a field

Variables in the URL, parameters, headers and auth fields have a colored background, so you can tell them from plain text. A red one is not defined in any scope.

Hover over a `{{variable}}` in the URL, a header, a parameter, the body (including the Raw editor) or an auth field to see its value and the scope it comes from, such as **Environment · Staging** or **Collection · Shop**. A variable an environment inherits shows the environment that sets it.

![Hover card for the host variable with its value from the Staging environment](../../../../../assets/screenshots/variable-hover.png)

- Change the value in the card and press **Save** or Enter. Long values wrap over several lines, and the field grows up to about ten lines before it scrolls. Shift+Enter starts a new line in the value. The new value is saved in that scope. When a scope has several enabled rows with the same name, the card edits the last one, which is the one a request uses. If the change cannot be written, the card says **Not saved**.
- Clear the value and press **Remove** to delete the variable from that scope. If another scope has the same name, the card switches to it.
- A variable no scope defines is underlined in red. Its card has **Add to** with the active environment, or **Globals** when no environment is selected, for any name without spaces.
- Click the scope name, such as **Environment · Staging**, to open that environment, **Globals**, the collection's **Vars** tab or the request's **Vars** tab.
- **Copy** puts the value on the clipboard, a secret's real value included.
- Secret values stay masked. Values linked to a [secret manager](/docs/guides/environments/secret-managers/) are read-only in the card.
- [Dynamic variables](/docs/guides/environments/dynamic-variables/) such as `{{$randomUUID}}` show what they generate and an example.

Press Escape or move the pointer away to close the card. Clicking inside a variable, or selecting its name, opens the list of variable names that match the whole name instead, with that variable highlighted; choosing another name replaces the whole variable. When the highlighted value is cut off, a panel under the list shows all of it. Move through the list with the arrow keys or the pointer.

A name may contain any character except `{` and `}` — letters from any alphabet, spaces and colons included — and spaces around it are ignored, so `{{токен}}`, `{{api key}}` and `{{ token }}` all work.

### Turn a value into a variable

Select a value in the URL, params, headers, auth or body, right-click it and choose **Set as variable…**. Enter a name and pick where to save it: the active environment, the collection or Globals. Kurlo puts the value there and replaces the selection with `{{name}}`. The variable works at once. Without autosave, save the environment or Globals to keep it. If the name already has another value there, Kurlo asks before replacing it.

### Variables without a value

A variable that no scope defines is underlined in red in fields and in the body. If you send the request anyway, the response shows a warning that names it, because `{{name}}` was sent as text. A variable that exists but is empty, such as a secret that is not filled in on this computer, gets a warning too. Values that a pre-request script sets count.

### Values written by a pre-request script

A pre-request script runs before the templates are filled in for good. When it stores a value — `pm.environment.set("token", ...)`, `pm.collectionVariables.set(...)`, `pm.globals.set(...)` — every `{{token}}` in the same request already uses the new value. The script itself still sees the request as it was resolved before it ran, and edits it makes through `pm.request` are kept.

### Variables built from other variables

A value may itself contain `{{...}}`, and Kurlo keeps resolving until nothing changes:

```
scheme  = https
host    = api.example.com
baseUrl = {{scheme}}://{{host}}
```

A request pointed at `{{baseUrl}}/users` goes to `https://api.example.com/users`. This is the usual way to keep one place to edit when a whole collection moves to staging.

Resolution stops after 20 rounds. A chain that refers back to itself — `a = {{b}}`, `b = {{a}}` — keeps its braces rather than looping, so the send fails with an unresolved-variable message pointing at the real culprit.
