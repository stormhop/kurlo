---
title: Your first request
description: Send and save a request, set a base URL through an environment, and check the response with a test.
---

This walkthrough takes about five minutes. By the end you'll have:

1. A workspace with one collection.
2. A saved `GET` request against a public API.
3. An environment with a base URL variable.
4. A test script asserting the response.

On a new profile, the **Welcome to Kurlo** screen opens with the sidebar hidden. Paste a URL or a cURL command into its field and press `Enter`: Kurlo sends it and opens the editor with the response. Submit the field empty to open a blank request instead. Below the field, **Import a collection** accepts Postman, Insomnia, Bruno, OpenAPI, AsyncAPI, WSDL, HAR and `.http` files, and you can also drop a file into the window. **Try an example** opens a `GET https://httpbin.org/get` draft without sending it, and **Let an agent help** opens the agent settings. **Open a folder** opens an existing workspace folder. Press `Esc` or choose **Skip for now** to dismiss the screen, and reopen it later with `Cmd/Ctrl K` → **Welcome screen**.

![Welcome screen with a URL and cURL field, import, example and agent options](../../../../assets/screenshots/welcome.png)

## 1. Open your workspace

On first launch, Kurlo creates **My Workspace** with a collection called **Requests**. Use it for this walkthrough. You can rename the workspace or create another one from the workspace switcher in the top-left.

## 2. Send an ad-hoc request

- Press `Cmd/Ctrl N` or click `+` in the tab bar — a new HTTP request opens right away. Other protocols live in the picker at the start of the address bar.
- Paste `https://httpbin.org/get?lang=go&runtime=wails` into the URL bar.
- Hit `Cmd/Ctrl Enter` (or click **Send**).

![Method and protocol picker in the address bar](../../../../assets/screenshots/request-protocol-picker.png)

The response panel shows the JSON body with syntax highlighting, response headers, timing, and size.

![Filled request editor with a successful JSON response](../../../../assets/screenshots/request-editor.png)

![Response status bar](../../../../assets/screenshots/status-bar.png)

The URL bar is always one line high. A URL longer than the bar scrolls sideways as you type or move the cursor with the arrow keys, `Home`, and `End`.

> <span id="bulk-edit"></span>Tip: you can paste a `curl ...` command into the URL field — Kurlo parses the method, headers, params, and body automatically. To edit many params or headers at once as `key:value` text, use [Bulk edit](/docs/guides/workspaces/search/#bulk-edit-key-value-tables).

## 3. Save it to a collection

- Name the request `Get with query`.
- Click **Save** (or press `Cmd/Ctrl S`). In **Save request**, choose **Requests** and click **Save**.

The request now lives in the sidebar tree. Drag it to reorder it or [move it to another folder in the same collection](/docs/guides/workspaces/requests/#reordering-requests).

## 4. Parameterize with an environment

Hard-coded URLs don't survive across staging and prod. Replace the host with a variable:

- Open **Environments** in the activity rail and click **New environment** (`+`) to create `Local`.
- Add `baseUrl = https://httpbin.org`. In manual-save mode, click **Save** in the environment editor.
- Select `Local` from the environment switcher if it is not already active.
- Edit the request URL to `{{baseUrl}}/get?lang=go&runtime=wails`.
- Send again — same result, but now portable.

See the [environments guide](/docs/guides/environments/) for active environments, collection variables, and script-created values.

Use the **Headers** tab for API-specific metadata such as trace IDs, content negotiation, or custom client headers:

![Headers tab with a custom trace header](../../../../assets/screenshots/headers-tab.png)

## 5. Check the response

For quick checks without writing code, open **Scripts → Assertions** and add `status equals 200` and `body.args.lang equals go`. See [Assertions](/docs/guides/scripting/assertions/).

For programmatic checks, open **Scripts → Tests** on the request and paste:

```js
pm.test("status is 200", () => pm.response.to.have.status(200))

const body = pm.response.json()
pm.test("query is echoed back", () => {
  pm.expect(body.args.lang).to.equal("go")
})
```

Send the request again. Both assertions and test scripts show green in the response **Scripts** panel.

## Next steps

- [Follow a tutorial](/docs/getting-started/tutorials/) — test in CI, link secret managers, use Agent mode or MCP, capture traffic, mock an API, or share a workspace through Git.
- [Configure auth](/docs/guides/authentication/) — Bearer, OAuth2, AWS SigV4, etc.
- [Import an existing collection](/docs/guides/import-export/).
- [Full scripting API](/docs/reference/scripting-api/).
