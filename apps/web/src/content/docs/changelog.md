---
title: Release notes
description: Notable Kurlo changes and links to the exact notes for each published release.
tableOfContents:
  maxHeadingLevel: 2
head:
  - tag: title
    content: Kurlo changelog and release notes
---

This page lists the notable changes of every Kurlo release, with every fix and links to the guides. The notes shown
in the app and attached to each tag on the [Kurlo releases page](https://github.com/stormhop/kurlo/releases) can be
shorter.

## Unreleased

### Added

- **Icon tooltips.** Hover over an icon button or focus it with the keyboard to see its action and current keyboard shortcut, if assigned. Customize the new shortcuts for the mock server, capture proxy, cookies, Git, themes, GitHub releases and chat details in **Settings → Shortcuts**.

## 3.4.1

### Added

- [Install with Homebrew](/docs/getting-started/installation/macos/#homebrew) on macOS: `brew install --cask kurlo`.
- [Global SSL/TLS certificate verification toggle](/docs/guides/settings/certificates/#turn-off-certificate-verification-globally): turn certificate verification on or off globally in **Settings → Certificates** for API requests, API specs fetched from a URL, and OAuth 2.0 token calls. The global switch does not affect update checks, secret managers (which keep their own settings, such as Vault's skip option), AI provider connections, the CLI, the MCP server, or load tests.
- [Quick workspace switcher in Git view](/docs/guides/git-workspaces/open/): recently opened workspace folders (excluding app storage) are remembered locally and can be switched in one click from the Git toolbar dropdown or the local workspace view, or removed if a folder is no longer available.
- [Image previews in JSON responses](/docs/guides/response-viewer/body/#preview-images): hover a field with a Base64 image or a `data:image/…` value to see the picture and save it to a file. PNG, JPEG, WebP, GIF and SVG are recognized by their content.
- [Highlighted variables](/docs/guides/environments/scopes/#check-a-variable-from-a-field): `{{variables}}` in the URL, parameters, headers and auth fields have a colored background, so they stand out from the rest of the value.
- [Fold the response from the keyboard](/docs/guides/response-viewer/body/#folding): with the response in focus, `Alt ←` folds every block and `Alt →` unfolds them. The command palette has both commands too.
- [Item count in folded arrays](/docs/guides/response-viewer/body/#folding): a folded JSON array in a response shows how many items it holds, such as `[⋯ 24 items]`.

### Fixed

- **Very long strings in JSON responses.** On macOS and Linux they keep their color, and hovering them works.
- **Command palette.** The selected result stays visible when you filter a scrolled list.
- **Large GraphQL schemas.** A schema larger than 4 MB loads completely instead of failing with "Response does not contain a GraphQL schema".
- **Large specs from a URL.** Importing, syncing and opening an API spec larger than 4 MB reads the whole document. Before, a large YAML spec could be cut without a warning, and OpenAPI sync could report the missing requests as removed. A download that breaks off is now an error.
- **Redirects with Follow original HTTP method.** The body keeps its `Content-Type` and `Content-Encoding` after a 301, 302 or 303 redirect.
- **GraphQL schema errors.** Kurlo shows the server's own message, and explains when the address returns a web page or a redirect dropped the query. Importing a schema from the URL of the request itself uses introspection.

## 3.4.0

### Added

- [Insomnia v5 import](/docs/getting-started/migrating/insomnia/): bring over the YAML files current Insomnia versions export, with folders, inherited auth and scripts, and environments, in the app and through the MCP server.
- [Ask for a value on send](/docs/guides/environments/ask-on-send/): write `{{?One-time code}}` in a request and Kurlo asks for it when you press **Send**, or once per collection run.
- [Run a saved request from a script](/docs/reference/scripting-api/context/#pmexecutionrunrequestnameorid-options) with `pm.execution.runRequest("Auth/Login")` in the app, the Collection Runner, `kurlo run` and the MCP server.
- [Timers, promises and `async` / `await` in scripts](/docs/reference/scripting-api/async/): wait, poll, send several `pm.sendRequest` calls at once and write tests that wait. A request script waits for the async work of its collection and folder scripts.
- **Select failed** in the [Collection Runner](/docs/guides/collection-runner/reports/#last-run) selects the requests that failed, and [folder checkboxes](/docs/guides/collection-runner/execution/) select or clear everything in a folder.
- [Ask before sending changes](/docs/guides/environments/secrets/#asking-before-a-request-changes-data) in an environment such as production.
- [Set as variable](/docs/guides/environments/scopes/#turn-a-value-into-a-variable): right-click a selected value in a request to save it as a variable and put `{{name}}` in its place.
- [Variables without a value](/docs/guides/environments/scopes/#variables-without-a-value) are marked in the body, and the response warns when a request was sent with an unset or empty one.
- [Compress request bodies](/docs/guides/request-settings/http-transport/#compress-the-request-body) with gzip, and [connect a host to another address](/docs/guides/request-settings/http-transport/#connect-to-another-address) without changing DNS. Pasted cURL commands keep `--resolve` and `--connect-to`.
- Send `QUERY` and [any method you type](/docs/guides/request-types/http/), such as `PURGE`. OpenAPI and Bruno imports keep them.
- [View a binary response as hex](/docs/guides/response-viewer/preview/#binary-responses), page by page.
- [gRPC and AsyncAPI in Specs](/docs/guides/openapi-sync/proto-asyncapi/): add `.proto` and AsyncAPI files from Git, a folder, a file or a URL next to OpenAPI, read them as a reference and create collections from them. gRPC, Kafka and NATS requests take the schema from the pinned version, also in the MCP server and, for Kafka and NATS, in `kurlo run`, and **Review** shows what a new version changes.
- [NATS requests](/docs/guides/request-types/nats/): call services, publish to a subject or JetStream, and read live subjects or stored streams, with JSON or Protobuf messages. Import the connection from a `nats` CLI context. They work with scripts, the Collection Runner, `kurlo run` and [AsyncAPI import](/docs/guides/import-export/asyncapi/#nats-requests).
- [RabbitMQ requests](/docs/guides/request-types/rabbitmq/): publish and see whether a queue got the message, call RPC services, watch an exchange, and browse or take messages from a queue. They work with scripts, the Collection Runner, `kurlo run` and [AsyncAPI import](/docs/guides/import-export/asyncapi/#rabbitmq-requests).
- Wait for one message in [Kafka](/docs/guides/request-types/kafka/#wait-for-one-record), [NATS](/docs/guides/request-types/nats/#wait-for-one-message) and [RabbitMQ](/docs/guides/request-types/rabbitmq/#wait-for-one-message): stop at the one with a given field value and skip other traffic.
- [Read](/docs/guides/request-types/kafka/#decode-avro-protobuf-and-json-schema) and [produce](/docs/guides/request-types/kafka/#produce-with-a-schema) Avro, Protobuf and JSON Schema records in Kafka as JSON by connecting a Schema Registry in the request or collection settings, or by linking [`.avsc` and `.proto` files](/docs/guides/request-types/kafka/#use-schema-files-without-a-registry). Records that cannot be decoded stay in the list with the reason.
- Use **Duplicate as…** on HTTP requests (`Shift+Cmd/Ctrl+D`, sidebar menu, tab menu, or command palette) to pick a new name and HTTP method in one dialog, while regular **Duplicate** (`Cmd/Ctrl+D`) stays one-click.
- [OAuth 2.0 on a collection or folder](/docs/guides/authentication/oauth2/#share-one-token-between-requests) has every grant type and gets the token right in the settings. All requests set to **Inherit auth** share it.
- [OAuth 2.0 profiles](/docs/guides/authentication/oauth2/#oauth-20-profiles): save OAuth 2.0 settings under a name and switch between users on a request, folder or collection. Every environment keeps its own token.
- [CORS and browser emulation](/docs/guides/browser-security/cors/#samesite-cookies) now checks `SameSite` cookie rules (`Strict`, `Lax`, default-Lax, and `SameSite=None; Secure`) when sending and storing cookies and reports blocked cookies as response warnings.
- The [JSON report](/docs/guides/cli-runner/reports/) of `kurlo run` names the saved request and its `.yml` file for every result.
- [GitHub action](/docs/guides/cli-runner/ci/): run collections in a workflow with a job summary, marks on failed request files and a pull request comment. Moving from Newman? See [which flags to use](/docs/getting-started/migrating/newman/).

### Changed

- [**Specs**](/docs/guides/openapi-sync/api-specs/) follow **Collections** in one scrolling list of the sidebar instead of a separate section with its own scroll. Each group collapses, the **Specs** header stays at the bottom edge while the specs are further down, and one filter finds both requests and specs and marks the match. Sources and specs have their own **•••** menu, and an icon on hover jumps between a collection and its spec. **Starred** scrolls with the collections, and **Recently deleted** and the new **Collapse all** are in the **•••** menu next to **Collections**.
- A [folder](/docs/guides/workspaces/folders/) holds up to 100 requests instead of 50.
- The [request picker](/docs/guides/request-types/choose/) shows HTTP methods in one row and groups the other protocols by purpose. It works with the arrow keys and scrolls in small windows.
- **Save as example**, **Save to file**, **Fold all** and **Wrap lines** are now in the **•••** menu of the response, which leaves room for the status in narrow panes.
- `kurlo run` and `run_collection` in the MCP server [fail a request with a 4xx or 5xx status](/docs/guides/cli-runner/run/#error-statuses) when it has no tests, as the Collection Runner does. A CI job that used to pass may start to fail: add a test for the status you expect.
- Workspace tool tabs (**Git**, **Mock**, **Capture**, **Cookies**, **Runner**, **Agent**, **History**) now fit their labels instead of reserving the minimum width of request tabs.
- Loading, errors and empty screens look the same across the app. A screen that failed to load shows its error in one card, warnings and errors above content share one style, and the loading bird appears only when loading takes longer than a moment.

### Fixed

- A [spec](/docs/guides/openapi-sync/api-specs/) that cannot be read no longer blinks when you switch between **Operations** and **Schemas**, and **Try again** reads it once more.
- A [redirect to another host](/docs/guides/request-settings/http-transport/#redirect-policy) or from HTTPS to HTTP no longer receives the API key or the AWS session token from **Auth**. Turn on **Follow Authorization header** to keep them for hosts you trust.
- Switching workspaces brings back the [environment](/docs/guides/environments/manage/) each one used last, also after a restart. It used to reset to **No environment**.
- `run_collection` in the MCP server, and collection runs of the built-in agent, no longer run out of memory on collections of about 18 requests or more.
- [Response checks from Postman](/docs/reference/scripting-api/assertions/), such as `pm.response.to.be.ok`, now test the response instead of always passing, and a typo in a check fails the test. Expect some tests to start failing.
- `kurlo run` and the MCP server respect a setting that a request returns to its default when its collection sets something else. **Follow Authorization header** and **Remove referer header on redirect** work there too.
- In [Specs](/docs/guides/openapi-sync/api-specs/), the path of a spec appears after a pause, with its full name and any error, instead of covering the list while you scroll. The branch list fits its options, the version list stays above the page and closes with `Esc`, and neither disappears while Kurlo fetches. A spec that could not be read is marked as soon as you add it.
- Files changed on disk, for example by `git pull`, load while an unsaved new request is open. It used to block saving, closing the tab and quitting.
- Large IDs and decimals such as `1.10` keep all their digits in exports, GraphQL variables and JSON data files of the Collection Runner.
- Bruno imports keep form URL-encoded and multipart bodies.
- A `pm.test` with an `async` function no longer passes before its checks run, and a rejected promise that nothing handles fails the script instead of being ignored.
- A new request starts with your [saved default settings](/docs/guides/request-settings/) instead of copying the open tab, so SSL verification turned off by a pasted `curl -k`, a proxy or a client certificate no longer carries over. **Export all data** saves the defaults too.
- `kurlo.log` records the reason when Kurlo crashes, and an unexpected failure while reading NATS or RabbitMQ messages ends the request instead of closing the app.
- A gRPC server that refuses the connection or has an unknown host is reported at once instead of after the request timeout.
- When a [proxy](/docs/guides/proxy/) is down, the error names the proxy instead of the API address.
- On Windows, a refused connection shows `ECONNREFUSED` and the address, as on macOS and Linux.
- [Browser emulation](/docs/guides/browser-security/configure/) sends `Sec-Fetch-Site: same-site` to another port or subdomain of the same site.
- A Kafka message that breaks its JSON Schema gets a short reason without internal schema addresses.
- **Retry** in an agent chat replaces a message that got no answer instead of adding another copy.
- A failed Kafka produce keeps its title after you switch to **Consume**, gRPC errors show the right time, and the MQTT log lists connecting and subscribing in order.
- The last button of the response toolbar shows its whole focus ring in narrow panes.
- The arrow keys, `Page Up`, `Page Down`, `Home` and `End` move through Kafka records instead of switching to another request, and `Backspace` there no longer offers to delete the request.
- `-k`, `-L`, `-m` and `-x` in a pasted cURL command apply even when the collection has its own settings.
- Sending again after a failed send no longer flashes an empty response with status `0`.
- Large integers in Kafka records keep all their digits in the record view.
- Kafka messages no longer disappear when a finished run returns more than 4 MB, and history keeps as many whole messages of such a run as fit.
- Fast Kafka topics and overloaded MQTT brokers no longer slow the window down, and a very large Kafka message no longer freezes the list.
- The agent [asks for approval](/docs/guides/agent/approvals/) before it runs a saved request that produces Kafka records.
- `kurlo run` reports show the name of a Kafka request instead of only the broker address.
- In the [Collection Runner](/docs/guides/collection-runner/reports/), a request that expects a 4xx or 5xx status passes when all its tests pass.
- Small windows and large zoom no longer cut off **Tools** of an AI request, **Save to file** of a binary response, **Browser sync**, the variable matrix toolbar, API reference or the response format menu. Collection and load test tabs that do not fit fade at the edge and scroll with the mouse wheel.
- Code completion in scripts no longer adds hidden space below the window.
- Picking a protocol, operation, MQTT version or MCP transport with the mouse no longer leaves the request bar outlined. Keyboard focus stays visible.
- On macOS, the arrow keys move through a dropdown list opened with the mouse instead of switching to another request in the sidebar.
- [`kurlo run`](/docs/guides/cli-runner/data/#variables) stops a request whose **Auth** secret is not in the workspace and names the field, instead of sending an internal placeholder to the server.
- In `kurlo run`, a pre-request script that changes the bearer token variable affects the same request.

## 3.3.4

### Added

- [Connect RouterAI](/docs/guides/settings/ai/#ai) in your browser, pick a model for the agent or AI requests and see chat costs in rubles. Settings and model pickers now show provider logos.
- The [Windows installer and uninstaller](/docs/getting-started/installation/windows/) follow your system theme. Choose the folder and desktop shortcut or retry a failed WebView2 installation. Uninstalling keeps your workspaces and settings.
- Install the [signed and notarized macOS app](/docs/getting-started/installation/macos/) without a Gatekeeper exception. Automatic updates include the same notarized app.
- The [Postman import report](/docs/guides/import-export/postman/#check-the-import-report) recognizes Vault keys with escaped quotes or backslashes and shows the import time in 24-hour format. Filter skipped items, unsupported script calls and settings without autocorrect. Issue counts and selected issues stay readable in every theme.
- Find [Passwork](/docs/guides/environments/secret-managers/providers/#passwork) items by name or ID and link fields for use in the app and CI. The app shows item names and localized field labels and can renew the token pair automatically.
- Resize columns in the [environment editor](/docs/guides/environments/manage/) by dragging a divider from any row or using the arrow keys. Kurlo remembers the widths per workspace.
- Disable update checks centrally with `KURLO_DISABLE_UPDATES=1` or `policy.json` (`{"disableUpdates": true}`), or serve signed updates from an internal mirror, for [air-gapped and restricted networks](/docs/getting-started/installation/air-gapped/).
- Add [API specs from a local folder](/docs/guides/openapi-sync/api-specs/#specs-from-a-url-a-file-or-a-folder): choose or drop it, and Kurlo lists every OpenAPI and Swagger file inside, subfolders included.
- Trust a corporate CA for internal servers in [Settings → Certificates](/docs/guides/settings/certificates/) or for every user through `policy.json`.
- [Verify downloads](/docs/getting-started/installation/verify/) by checksum and minisign signature with the release key from [kurlo.dev/minisign.pub](/minisign.pub); `SHA256SUMS.txt` is now signed too.

### Changed

- The [agent message box](/docs/guides/agent/chat/) now has **+** for file attachments and compact icons for collection, environment and approvals. Hover to see your choices. Chats no longer connect to project folders. Chat messages use a smaller, softer text.
- The [welcome screen](/docs/getting-started/first-request/) sends a pasted URL or cURL command straight away and hides the sidebar and the empty startup tab until you leave it. **Try an example** and **Let an agent help** sit next to **Import a collection**, which now lists AsyncAPI and WSDL, and `Esc` closes the screen.
- Large workspaces use less memory and save faster during bulk writes, and [large text responses](/docs/guides/response-viewer/large-responses/) over 4 MB page directly from the backend in 512 KiB chunks with bounded response caching and faster search.
- The collection import and export dialogs show a matching icon for each format and the direction of the transfer.
- [Pre-request and test scripts](/docs/guides/scripting/tests/) start about ten times faster and use less memory per run.
- [Parallel collection runs](/docs/guides/collection-runner/execution/#timing-and-parallelism) reuse up to 64 connections per host instead of reconnecting for most requests.
- A proxy set in [Settings → Proxy](/docs/guides/settings/proxy/) now also covers AI connections, secret managers, API specs, MCP sign-in, OAuth 2.0 token calls and update checks. With the proxy **Off** they keep following the proxy environment variables.
- [Settings → AI](/docs/guides/settings/ai/) shows Claude Code, Codex and the Kurlo agent as cards with their status, and each card opens its own page. Connections and MCP servers use compact lists with one **Add** menu, and model lists load ahead, fit the window and close on a second click. The model picker stays in place while you search and stops scrolling at the first and last models. The API key provider menu fits its longest option.
- [Settings → Help & support](/docs/guides/settings/updates/#support-and-about) puts help first: report a bug, ask a question on GitHub Discussions, or copy diagnostics and open the log folder. Starring, Boosty and a one-time tip follow under **Support Kurlo**.

### Fixed

- **Agent chat.** [Codex](/docs/guides/agent/local-agents/) says when the provider is busy and retries on its own instead of stopping the turn. Streamed replies appear sooner in chats and AI requests, prompts and replies use the same text size, and coming back to a [chat](/docs/guides/agent/chat/) with a running turn keeps it scrolled to the newest message. Agent menus list collections and environments with duplicate names separately, and choosing an option with the mouse clears the focus highlight. The agent picker stays clear of Chat details when switching providers, with search and **Manage connections** visible as you scroll. Removing an AI connection no longer flashes the model picker, and a failed removal can be retried in place.
- The [GraphQL editor](/docs/guides/request-types/graphql/) stays usable at higher zoom. Narrow layouts keep the AI provider URL and [Code snippet](/docs/guides/code-generation/) controls clear of Send.
- [Manage environments](/docs/guides/environments/manage/#switching-environments) with no environment in use lists your environments to open or compare instead of offering to create the first one.
- Expanded Git diffs have more space. Git review and Edit YAML keep focus inside. Escape closes the theme, method and Send options menus. The environment switcher has a screen reader label even without a selection.
- Links and protocol labels have better contrast. Empty chat lists, the Capture filter and sign-in results use consistent labels and layouts.
- Exported references support the arrow keys, Home and End in snippet tabs and show clearer HTTP method labels.
- Opening **Capture proxy** no longer highlights two icons in the left toolbar.
- The import and export format lists now scroll at larger interface scales, keeping the action buttons visible.
- **View state isolation and persistence.** Switching response tabs, editor sub-tabs, requests, or workspaces preserves per-request filters, search queries, scroll positions, folds, and unsaved drafts across HTTP, gRPC, Kafka, MCP, WebSocket, Socket.IO, SSE, MQTT, AI, code editors, sidebar lists, and workspace panels, and prevents revealed tokens/secrets, popovers, discovery results, and AI reply drafts from leaking across items.
- **GraphQL requests in [manual-save mode](/docs/guides/settings/saving/).** A GraphQL request imported from Postman, saved by an AI agent or stored as compact JSON no longer looks unsaved, or asks to save when you open its **File** tab or close it, after you only switched tabs.
- **Secret providers.** Refuse HTTP redirects and oversized responses across REST providers, validate Vault OIDC sign-in URLs, GCP `token_uri` values and CLI arguments, serialize concurrent cloud logins (fixing parallel reads with one-time AWS MFA codes), show LDAP and Userpass in Vault summaries, avoid duplicate keys when listing multiple imported secret sources, show linked secret chips (and allow editing links) in the environment Matrix view and inherited rows instead of showing `empty`, keep status banners in place while retesting a connection, link or source, remove the native browser suggestion popup on the link **Field** input, keep large lists of secret fields and imported keys bounded and filterable, and start connection errors with a capital letter.
- **Beautify** and the formatted JSON response keep large numbers exactly, so IDs above 2^53 are no longer rounded.
- Request shortcuts no longer act on the request behind Settings, the command palette or other dialogs, and `Cmd/Ctrl+Enter` on the palette's documentation entry no longer sends the request.
- History keeps the stored response of every request when several finish at once.
- Find and replace treats non-Latin letters as part of a whole word, waits for the results to update before replacing and previews regex replacements accurately.
- [Server-Sent Events](/docs/guides/request-types/sse/) resume from the last complete event after a drop, ignore blocks without data and keep the server's retry interval across reconnects.
- In manual-save mode, Git actions that reload the workspace ask to save or discard unsaved requests first, so Pull, Stash and branch switches no longer drop edits.
- The [Git conflict resolver](/docs/guides/git-workspaces/) keeps your choices and typed text for each file and no longer replaces the whole file on a repeated **Use theirs** click. Commit diffs always match the selected commit.
- The [collection runner](/docs/guides/collection-runner/) sends the requests its list shows, locks the plan while linked secrets are checked and cancels the check when its tab closes.
- A runner data file that fails to load blocks **Run**, and a slow read of an earlier file no longer replaces the latest choice.
- **Stop** ends the delay between runner requests at once.
- Requests skipped by a script no longer mark the run as stopped or hide a failure, and the HTML report keeps the settings of the run it describes.

## 3.3.3

### Added

- **Title bar.** The Kurlo bird sits on a branch above the sidebar when there's room beside the workspace name.
- **Code font and Beautify for scripts.** Pick the [code font and its size](/docs/guides/settings/appearance/#code-font) for code editors and response bodies, and format scripts and bodies with **Beautify** or `Cmd/Ctrl B`.
- **Script editor navigation.** `Cmd/Ctrl` + click or `F12` jumps to a function or variable's declaration and a shortcut jumps back, other occurrences of the selected name are highlighted, and long scripts reopen at the same line after you switch tabs or requests. [Work in long scripts](/docs/guides/scripting/#work-in-long-scripts).
- **Syntax errors in scripts** are [marked on their line as you type](/docs/guides/scripting/#work-in-long-scripts), not only after the request is sent.
- **Completion for script globals.** [`console.`, `JSON.`, `Math.`, `_.`, `CryptoJS.` and other globals](/docs/guides/scripting/#autocomplete) list their members like `pm.` does.
- **[Duplicate collections and folders](/docs/guides/workspaces/collections/#duplicate-a-collection-or-folder)** with all their requests, subfolders and settings, from the collection or folder menu; the copy's name is selected for renaming and `setNextRequest` IDs follow the copied requests.
- **[Pinned request tabs](/docs/guides/workspaces/requests/#pin-request-tabs)** stay on the left across workspaces and restarts. Closing other tabs or all tabs leaves pins open.
- **Collection and folder icons.** Pick an [icon and color for each collection or folder](/docs/guides/workspaces/collections/#collection-menu) on this device without changing shared files.
- **App icons.** Choose from five new icons in [Settings → Appearance](/docs/guides/settings/appearance/) or return to Classic. Your choice stays on this device.
- **API specs and reference.** List the workspace's OpenAPI specs, read only, from a Git repository, a URL or a file path relative to the workspace or with `{{variables}}`; list them by `info.title`, skip files without operations and ignore templates for the team; pin each to a version from `info.version`, a tag or a branch; browse it as an API reference and try any operation. [API specs and reference](/docs/guides/openapi-sync/api-specs/).
- **`setNextRequest` in collection runs.** Scripts choose the request that runs next with `pm.execution.setNextRequest(nameOrId)` or `postman.setNextRequest(...)`, in the Collection Runner, `kurlo run` and `run_collection`, and the editor completes request names. [Choose the next request](/docs/guides/collection-runner/execution/#choose-the-next-request).
- **Local MCP servers.** An MCP request can start a server as a command and talk to it over stdio, with its stderr in **Server log** and a **Restart server** button. [Start a local server](/docs/guides/request-types/mcp/#start-a-local-server).

### Changed

- **`Cmd/Ctrl F` in a response** [opens the response search](/docs/guides/response-viewer/search-and-filter/#searching-the-body) instead of the sidebar search, and `F3` or `Cmd/Ctrl G` moves between matches.
- **Variable card.** [Click the scope name](/docs/guides/environments/scopes/#check-a-variable-from-a-field) to open the environment, Globals or **Vars** tab the value comes from, and copy the value with **Copy**.
- **Dropping an OpenAPI file** onto the window adds it to [API specs](/docs/guides/openapi-sync/api-specs/#specs-from-a-url-or-a-file) with a linked collection; drop it on **API specs** to choose in the dialog.
- **Script snippets** go in at the [cursor](/docs/guides/scripting/#work-in-long-scripts) instead of the end of the script.
- **Folder settings** open when you [click the folder name](/docs/guides/collection-defaults/folders/) in the sidebar.
- **[Find and replace](/docs/guides/scripting/#work-in-long-scripts)** in code editors opens as a compact box in the corner, with the replace row behind an arrow or `Ctrl+H` (`Cmd+Option+F` on macOS).
- **Resize handles** now mark the center of each draggable panel divider and the edges of resizable table columns in the header.
- **Test scripts** of the collection and its folders now run before the request's own test script, as pre-request scripts do and as in Postman, so a request's tests can call a helper defined in the collection's Tests tab. [Precedence](/docs/guides/collection-defaults/precedence/#scripts-and-tests).

### Fixed

- **Variable list in tables** is no longer cut off by the **Params**, **Headers** and other tables and shows long variable names in full.
- **The wheel scrolls** the script completion list, `{{variable}}` completion in bodies and other lists whose rows cut long text short.
- **Line numbers** stay readable when a script or body with long lines is scrolled sideways.
- **Undo across requests.** `Cmd/Ctrl Z` in a script or body no longer brings back the text of the request tab you switched from.
- **[Middle-button scrolling](/docs/guides/response-viewer/body/#scrolling-with-the-middle-button)** works in long responses.
- **Folding during a response search.** A block with the current match can be folded while the query is in the search bar.
- **Long variable values** wrap over several lines in the [variable card](/docs/guides/environments/scopes/#check-a-variable-from-a-field) instead of a one-line field, and a panel under the variable list shows a cut-off value in full without the card covering it. Clicking inside a variable lists names that match the whole name and replaces the whole variable.
- **Variable card in bodies and scripts** stays open while you select or edit a value.
- **Selected request** in the sidebar is highlighted across the whole row, like folders.
- **Renaming a long name** in place shows its beginning instead of its end.
- **Cursor next to brackets** is visible again: the highlighted bracket pair hid it after you moved past a closing bracket.
- **Beautify feedback.** Every **Beautify** button now shows **Beautified** after formatting, including Kafka, MQTT, GraphQL and the **File** tab.
- **The title bar** no longer shifts on macOS and Linux shortly after the code panel opens.
- **Duplicating or pasting a request with examples** no longer stops later saves of the workspace or drops the copy's examples after a reload.
- **Renaming a folder** keeps its branches expanded and updates the destination for drafts, unsaved edits and items restored from Recently deleted.
- **Collection and folder tabs** now fit short names and keep the close button clear of the text.
- **GraphQL subscriptions** report a normal disconnect when you stop a subscription and the server closes the socket immediately.
- **Narrow request panes** keep the gRPC method, **Invoke** button, Kafka broker address and connection controls in view.
- **Responses below the request** stay accessible when you zoom in or open Performance. The editor returns to your preferred height when space allows.
- **Response search** keeps the first result and stream messages in view. Search matches stay readable in all built-in themes.
- **Capture and Agent** keep **Stop capture**, the traffic list and all four model connection options accessible at larger interface sizes.
- **Cookie Sync** shows the browser approval code only while waiting for approval.
- **MCP requests in Postman collections** keep their method, tool and arguments when exported to Postman v2.1.
- **MCP errors** are shown in the response panel instead of an empty result.
- **MCP request bar.** **Send** is the same size as for HTTP and no longer has a **Send and download** arrow that did nothing. The HTTP and stdio switch stops looking selected after you choose one.
- **Agent MCP servers started as a command** find `npx` and similar tools on macOS and Linux when Kurlo is opened from the Dock or a launcher.
- **Git and storage screen.** The **Refresh** button is gone from the screen of a workspace without Git: Kurlo notices a repository created outside the app, such as with `git init` in a terminal, when you switch back to its window. [Open or clone a workspace](/docs/guides/git-workspaces/open/#starting-a-folder-workspace).

## 3.3.2

### Added

- **Open tabs.** Overview, Capture and other workspace screens now show their tab icons in the open tabs menu.
- **Search options.** Response search can match case, whole words or a regular expression, and `Cmd/Ctrl F` in pre-request and test scripts opens a search bar with the same options and replace. [Search and filter a response](/docs/guides/response-viewer/search-and-filter/).
- **Script output.** Filter the response **Scripts** tab, copy what it shows, or select any test name, error or log line. [Test results](/docs/guides/response-viewer/tests/#filter-and-copy-the-output).

### Changed

- **Copy response** turns `\uXXXX` escapes in a JSON response into readable characters, such as Cyrillic text.

### Fixed

- **Response search** no longer shifts the whole window when it jumps to a match in a long response.
- **Script output** scrolls with the mouse wheel.
- **Assertions** show the remove button when you point at a row, the check menu shows every option even with a single row, and the button to clear a gRPC proto file is always visible.

## 3.3.1

### Added

- **Capture proxy** (new radar icon in the activity bar) records traffic from any browser through the system proxy, decrypts HTTPS for the hosts you choose, searches URLs, headers and bodies, keeps saved Map local and Rewrite rules with URL patterns, breaks each exchange's time into DNS, connection, TLS, waiting and download, speaks HTTP/2 to clients on decrypted hosts, lets the agent read captured headers and bodies, works on several selected rows, turns calls into requests and examples, exports HAR from the desktop or CLI, and opens HAR files from Kurlo, browsers, Charles or Proxyman with multipart fields, response sizes, status text and upload timings. The Events view reads gzip, Brotli and zstd streams. Saving a response as an example requires complete text. See [Capture proxy](/docs/guides/capture-proxy/).
- **Split view** shows a second request next to the editor, dimmed and with its open section and response. Drag the line between them to adjust their widths. [Two requests side by side](/docs/guides/settings/start-and-tabs/#two-requests-side-by-side).
- **Response fields.** Right-click a field in a JSON response to extract it to a variable or add an assertion for its current value. [Use a field from the response](/docs/guides/response-viewer/body/#use-a-field-from-the-response).
- **Active request in the sidebar.** Switching tabs opens the collection and folders of the request and scrolls the tree to it. **Show in sidebar** in the command palette does the same at any time. [Find the open request in the sidebar](/docs/guides/settings/start-and-tabs/#find-the-open-request-in-the-sidebar).
- **Save all requests** (`Shift Cmd/Ctrl S`, the tab menu or the command palette) saves every open request with unsaved changes, including edits in the **File** tab. It reports successful and failed writes, including pending autosaves. [Save everything at once](/docs/guides/settings/saving/#save-everything-at-once).
- **Runs** next to the request name lists the last five sends of that request with status, time and duration. [Runs of one request](/docs/guides/history/find/#runs-of-one-request).
- **Decoded values.** Hover a JWT, Base64 text or Unix time in a response body or header to see its content, token lifetime or date. [Decode tokens and dates](/docs/guides/response-viewer/body/#decode-tokens-and-dates).

### Fixed

- **Request tabs** no longer flash a close button after a draft is saved or closed.
- **Record** starts the local proxy for browsers using the configured proxy address. [Connect a browser or device](/docs/guides/capture-proxy/#connect-a-single-browser-or-device).
- **Workspace files.** Replacing a collection, request or environment with one whose name differs only in letter case no longer deletes the new files on macOS and Windows.
- **OpenAPI sync.** Renaming a workspace or moving a collection to another one keeps the saved base specification.
- **Secret providers.** Saved credentials are no longer overwritten when Kurlo could not read them. A damaged file is backed up first.
- **Request bodies.** Text, XML and HTML bodies are sent and exported exactly as written. Lines starting with `#` or `//` and XML or HTML comments used to be removed.
- **Closing tabs.** A request tab stays open when saving it fails, and closing a background tab keeps the latest edits of the active request.
- **YAML editor.** Saving works again right after a damaged `kurlo.yml` is repaired in the built-in editor.
- **HTML preview.** Images, styles and frames in a previewed response can no longer load anything from the network.
- **Basic auth secrets** are masked in sent requests and history, including API keys used as a user name without a password.
- **Sign-in pages.** OAuth 2.0 and Vault sign-in open only `http://` and `https://` addresses.
- **Mock server.** Requests addressed to a public host name are refused, so a website cannot read recorded responses through DNS rebinding.
- **Crashes.** A self-referencing JSON Schema, a malformed Socket.IO or Anthropic response, an MQTT connection lost while subscribing and a Vault OIDC redirect address without a path no longer crash Kurlo.
- **Cookies.** A deleted cookie no longer comes back, `Max-Age` takes priority over `Expires`, and cookies with a relative `Path` are kept.
- **Digest auth** works when the server offers several authentication schemes or algorithms.
- **OAuth 2.0 token requests** use the proxy from the environment.
- **AWS Signature V4.** S3 keys with characters such as `:`, `+` and parentheses, and encoded slashes for other services, are signed correctly.
- **`CryptoJS`.** `enc.Utf8.parse` returns bytes, so Base64 encoding of a string works, and a digest can be used as a key or as the input of another digest.
- **cURL.** Copied `GET` requests with a body stay `GET`, empty credentials are no longer printed as `undefined`, and import encodes `-G --data-urlencode` values and keeps line breaks inside quotes.
- **Basic auth previews and code snippets** encode non-ASCII credentials as UTF-8, as the request does.
- **Import all data** accepts only Kurlo backups. Any JSON file with a list such as `history` used to replace everything. The confirmation compares the number of requests, and the replaced data is copied to the `import-backups` folder first. [Undo an import](/docs/guides/backup-recovery/restore/#undo-an-import).
- **`--var` in the CLI** wins over request variables with the same name in `kurlo run` and load tests, as do `variables` in MCP calls. [Variable priority](/docs/guides/cli-runner/data/#variables).
- **Data files.** Request variables built from a column, such as `{{tenant}}`, use the current row even when the environment has the same name, in the Collection Runner, the CLI and MCP.
- **Stop in the Collection Runner** no longer sends the request that was waiting for an OAuth 2.0 token refresh.
- **gRPC in the Collection Runner.** Scripts get `pm.iterationData`, the iteration number and the iteration count.
- **gRPC scripts** read the request's **Vars** with `pm.variables.get(...)`, in the app and MCP. MCP also masks request variables marked secret.

## 3.3.0

### Added

- **Reorder request tabs.** Drag a request tab along the tab bar to move it. The other tabs slide aside to make room as you drag, and the new order is kept after a restart. [Reorder tabs](/docs/guides/workspaces/requests/#reorder-tabs).
- **Tab scroll arrows.** When the open tabs do not fit, arrows on both sides of the tab row scroll it left and right without a trackpad or a horizontal wheel. An arrow at the end of the row dims and does nothing. The arrows appear only when the row has room for at least one tab beside them, so the workspace switcher next to the tabs on Windows and Linux keeps its place. [Reorder tabs](/docs/guides/workspaces/requests/#reorder-tabs).
- **Interactive gRPC client and bidirectional streaming.** **Invoke** on a client-streaming or bidirectional method opens the stream and sends nothing yet. **Send** in the **Message** tab, or the send shortcut in the editor, sends the editor's JSON as the next message, with `{{variables}}` resolved, and **End stream** half-closes the call so the server can finish. Replies of a bidirectional call appear in the message log as they arrive, between your sends. Invalid JSON stays in the editor with its error marked, a message the method cannot accept is shown as an error in the log and the stream stays open, and **Cancel** ends the call at once. The request timeout in **Settings** limits only connecting, so a stream you keep open is not cut off while you type the next message. The Collection Runner still sends every JSON object in the message and then ends the stream. [Interactive streaming](/docs/guides/request-types/grpc/#interactive-streaming).
- **GraphQL subscriptions.** When the selected operation in a GraphQL request is a `subscription`, the button beside the URL reads **Subscribe**. Kurlo opens a WebSocket to the request URL (`http` becomes `ws`, `https` becomes `wss`) with the request's auth, headers, cookies, proxy and certificates, speaks the `graphql-transport-ws` protocol of the `graphql-ws` library, and falls back to the older `subscriptions-transport-ws` protocol (`graphql-ws` subprotocol) when the server picks it. Put the `connection_init` payload, such as an auth token for Apollo Server or Hasura, in **Query → Connection payload**; it accepts `{{variables}}` and is saved with the request. Sent and received frames appear live in the WebSocket message log, protocol pings are answered for you, and **Unsubscribe** sends `complete` before closing. The request timeout in **Settings** limits the WebSocket handshake, and the tab shows only the settings that apply to a subscription. The subscription ends when the server completes it or returns an error, and a server that does not send `connection_ack` within 30 seconds is reported. The Collection Runner, `kurlo run` and MCP tools skip subscriptions instead of sending them as HTTP requests. [GraphQL subscriptions](/docs/guides/request-types/graphql/#subscriptions).
- **Variable hover card.** Hover over a `{{variable}}` in a request field or the body editor to see where its value comes from: the environment, collection, globals or the request's **Vars**. Edit the value in the card and press **Save**, clear it and press **Remove** to delete the variable from that scope, or give an undefined variable a value with **Add to** the active environment, or to globals when no environment is selected. With several enabled rows of the same name in one scope, the card edits the last, which requests use, and it says **Not saved** when the change cannot be written. Secrets stay masked, and values read from a secret provider are read-only. [Variable scopes](/docs/guides/environments/scopes/#check-a-variable-from-a-field).
- **Manual update checks.** Choose **Manual** in **Settings → About → Update mode** to check only when you press **Check for updates**.
- **MQTT requests.** Connect to an MQTT 3.1, 3.1.1 or 5 broker over TCP, TLS or WebSocket, directly or through an HTTP, HTTPS or SOCKS5 proxy. Subscribe to topics with wildcards and QoS, publish text, JSON, Base64 or hexadecimal messages with the retain flag and MQTT 5 properties, and keep saved messages. Set username and password, connect properties, a last will, the client ID, clean session, keep alive and auto reconnect. Received and sent messages appear live with a colour per topic, filters and search. The Collection Runner and `kurlo run` skip MQTT requests, as they skip WebSocket requests. [MQTT requests](/docs/guides/request-types/mqtt/).
- **Kafka requests.** Produce a record or stream records from selected topics and partitions. The request timeout covers connecting to the brokers and looking up partitions for a consumer, which can then wait for records until its stop condition. In the Collection Runner, `kurlo run` and MCP tools, a consumer that stops after a record count also stops when no record arrives within the request timeout. A rejected SASL sign-in is reported at once. Inspect values, headers and offsets, with the selected record below the list when the response pane is narrow, validate JSON against a local schema, which stops a producer from sending a message that breaks it, choose the compression of produced batches, and run saved Kafka requests in collections or with `kurlo run`.
- **Kafka and MQTT collections from AsyncAPI.** Choose **AsyncAPI** in **Import collection**, or drop an AsyncAPI 2.x or 3.x JSON/YAML file onto the window. MQTT servers give one MQTT session: a subscription for every channel the service writes, with `{parameter}` levels as `+`, a saved message with an example for every channel it reads, the broker as a `{{mqttBroker}}` variable, the MQTT version, client ID, clean session, keep alive and last will from the server, and user name and password variables. Kafka servers give Kafka producers and consumers for its operations, with one folder per channel. Producers carry the message's example, or one built from its payload schema, plus the key and headers. Servers become a `{{brokers}}` variable with the other clusters switched off, and a channel that names its server in a document with several Kafka clusters connects to that server through its own `{{brokers_<server>}}` variable, with that server's TLS and sign-in. Server names that give the same variable, such as `qa-east` and `qa_east`, get numbered variables, so each channel still reaches its own cluster. `kafka-secure` turns on TLS, and SASL schemes set PLAIN, SCRAM or OAUTHBEARER auth that reads collection variables. Channel parameters become variables. An imported file is linked as the message schema, so producers refuse messages that break it. [Import AsyncAPI](/docs/guides/import-export/asyncapi/).
- **SOAP requests from WSDL.** Choose **WSDL / SOAP** in **Import collection**, drop a `.wsdl` file onto the window, or choose **WSDL from URL** and paste a `?wsdl` link. Kurlo reads a WSDL 1.1 document and builds a `POST` request for each operation of each SOAP 1.1 and SOAP 1.2 port, with the `SOAPAction` or `action` header and a sample envelope built from the schema: `soap:Header` parts, `document` and `rpc` styles, qualified namespaces, enumeration and default values, and comments on optional elements and choices. Kurlo follows `wsdl:import`, `xsd:import` and `xsd:include` from the URL, relative to where a redirect ends, or from files next to the WSDL, so WCF `?wsdl` links work, and adds `wsa:Action` and `wsa:To` headers for bindings that use WS-Addressing, such as `wsHttpBinding`. A service with several ports gets a folder for each. [Import WSDL](/docs/guides/import-export/wsdl/).
- **KeePassXC secret provider.** Link a variable to a KeePassXC entry by its URL. Kurlo reads it from the running KeePassXC app through `keepassxc-proxy`, like the browser extension: click **Connect to KeePassXC** once and approve the connection in KeePassXC. **Field** picks the user name, password, TOTP or a `KPH:` attribute, and **Entry** picks one entry when several match. `kurlo run` reads `KEEPASSXC_ASSOCIATION_ID` and `KEEPASSXC_ASSOCIATION_KEY`. [KeePassXC](/docs/guides/environments/secret-managers/#keepassxc).
- **Named body variants.** Use **Body → Saved** to create, rename, load and send up to five payloads of an HTTP request. Variants share the request’s URL, auth, headers and tests. The request YAML stores each payload and the selected name. [Switch between body variants](/docs/guides/request-types/http/#switch-between-body-variants).
- **Rename folders in place.** Double-click a folder name in the sidebar to rename it, as with collections. Enter saves, Escape cancels. [Collections](/docs/guides/workspaces/collections/).
- **Sort requests by name.** Choose **Collections → ⋯ → By name** to list requests alphabetically at each level. **Manual** restores the saved order. Kurlo remembers your choice on this device, and the Collection Runner uses the collection’s saved order in either view. The same menu includes **Import collection…**. [Reordering requests](/docs/guides/workspaces/requests/#reordering-requests).
- **Work on several requests at once.** In the sidebar, Cmd-click (Ctrl-click on Windows and Linux) adds or removes a request, Shift-click selects a range and Cmd/Ctrl+A selects every visible request. Drag the selection onto a folder or a collection header to move it there in one step, including into another collection of the workspace, or onto a request to place it next to that request in its order. With **By name** sorting, dropping onto a request moves the selection into that request's folder. A place that cannot take the selection shows the not-allowed cursor, and a successful move clears the selection. Right-click a selected request to duplicate, star, load test or delete them together. Backspace and the duplicate shortcut act on the selection, a deletion asks once and lands in **Recently deleted** as one entry, and Escape clears the selection. [Working with several requests](/docs/guides/workspaces/requests/#working-with-several-requests).

- **Saved messages for gRPC and Kafka.** The **Saved** menu in the gRPC **Message** tab keeps messages with the request, as in WebSocket requests. Sending one invokes the method with it; on a client-streaming or bidirectional method it opens the stream and sends the message, or sends it on the stream that is already open. In a Kafka producer, **Saved** keeps the topic, the key and the value with their formats, and produces a saved record straight away. The Kafka value also gets **Beautify**. [gRPC](/docs/guides/request-types/grpc/), [Kafka](/docs/guides/request-types/kafka/).
- **Bulk edit in every key-value table.** Request variables, gRPC metadata, Kafka headers, collection headers, collection variables and environment variables get **Bulk edit**, like params and headers. Secret variables and variables linked to a secret manager are left out of the text and stay as they are, and a linked variable keeps its link when its line stays. A line you leave as it is keeps its row exactly, including a key with a colon, a value over several lines and a plain variable that shares its name with a hidden secret. [Bulk edit](/docs/getting-started/first-request/#bulk-edit).
- **GraphQL request settings.** GraphQL requests have a **Settings** tab with the HTTP settings: timeout, HTTP version, TLS verification, client certificate, redirects, proxy and cookie jar. [GraphQL](/docs/guides/request-types/graphql/).

### Changed

- **Workspace switcher above the sidebar on Windows and Linux.** As on macOS, the workspace switcher sits in the title band above the request filter and collections while the sidebar is open, so the tab row starts right after it and has more room. The icons on the left stay where they were, and the switcher returns to the title bar when you hide the sidebar.
- **Smaller window drag space.** The empty space after the tabs that you drag the window by on Windows and Linux is now about the width of the pointer, leaving more room for tabs.
- **Cookies open as a page.** The cookie icon in the activity rail opens cookies in their own **Cookies** tab, like the Collection Runner and the mock server, instead of replacing the sidebar, so the sidebar keeps showing your collections or environments. **Browser sync** and the domains are listed in a column on the page, and the whole list scrolls without a **Show more** button, with the wheel anywhere over it. [Manage cookies](/docs/guides/cookies/manage/).
- **One page header.** The mock server, environments, globals, collections and folders, the workspace overview, history entries, agent activity and cookies share the Collection Runner's header: a large title, a line below it and the actions on the right.
- **Environment variables without pages.** An environment with more than 100 variables shows the first 100 with **Show 100 more** and **Show all** instead of **Prev** and **Next**, and a variable you add after the hundredth stays in view.
- **Consistent wording and selection.** Fields that narrow a list say **Filter**, such as **Filter environments…** and **Filter models…**, and search fields say **Search**. Names in messages are quoted with “ ”, and the open row in the sidebar, history, environments, Git, examples, Settings, secret providers, agent chats and cookies is marked with the same accent tint.
- **Deleting a secret provider** asks in the same dialog as every other deletion.
- **Wider page tabs.** The Runner, Mock, Cookies, Agent, Git, History and load test tabs are as wide as request tabs, so the close button no longer covers their name on hover.
- **One response panel for every protocol.** Before the first send, every response panel shows the bird, what to do and the shortcut, such as **Connect to see messages** or **Invoke a method to see the response**, in the app font instead of the monospaced line of WebSocket, Socket.IO, MQTT and SSE. WebSocket, Socket.IO, SSE, MQTT, gRPC and Kafka share one header: the status, the message count and size, **Messages** with its count, a second tab for headers (Socket.IO now shows the handshake headers, MQTT a **Connection** tab with the broker, client ID, version and subscriptions), and the same filter, search, clear and **Restore** buttons. The filter offers **Received**, **Sent** and **Connection events**, SSE gets a filter, a search with no match offers **Clear filter**, and gRPC and Kafka can clear and restore their list. A cleared gRPC stream shows only the messages that arrive after the clear. A gRPC stream shows 200 messages at a time with **Show 200 older**, and older messages you opened stay shown as new ones arrive. Kafka calls its list **Messages**, its test results **Scripts**, and switches **Value**, **Key**, **Headers** and **Metadata** with the same tabs as the rest of the app. An opened message wraps long lines to the width of the panel instead of scrolling sideways, and at its end the wheel moves on through the log. [The message log](/docs/guides/request-types/websocket/#the-message-log).
- **Narrower gRPC method picker.** The method picker beside the gRPC target is at most 22.5rem wide and its label starts at the left, so the target gets the rest of the row.
- **Protocol of saved requests.** A saved request with a URL, or an AI request that uses a Kurlo AI connection, keeps its protocol again, as before 3.2.0. Switching it dropped settings that belong to the old protocol, such as assertions, the GraphQL body, unsupported auth or the MQTT and Kafka configuration. Drafts and saved requests without a URL can still switch, the picker still changes the method of an HTTP request, and **File** still lets you edit `requestType` in the YAML. [Choose a request type](/docs/guides/request-types/choose/).

- **Load test layout.** **Export k6 script** moved into the arrow beside **Run with k6**, and the environment picker names the active environment, such as **Active · Dev**. The peak load, duration and test data chips sit beside the tabs, which already count steps and pass criteria. In **Flow**, drag a step by its handle or focus the handle and press ↑ or ↓ to reorder it; the wait after a step is shown between it and the next step, and the buttons to open, replace or remove the selected step are at the top of its settings. [Build the flow](/docs/guides/load-testing/flow/).
- **Import dialog in two columns.** **Import collection** lists its eleven sources in two columns, with related sources side by side: Postman and Postman v3, OpenAPI from a file and from a URL, Insomnia and Bruno, WSDL from a file and from a URL. [Import & export](/docs/guides/import-export/).
- **Protocol icons.** Requests other than HTTP show an icon for their protocol instead of a short label such as `SIO` or `GQL`, in the sidebar, request tabs, search, collection docs and the Collection Runner. The protocol picker shows the same icons. HTTP requests keep their coloured method. [Choose a request type](/docs/guides/request-types/choose/).
- **Variables that use a secret provider.** When more than eight variables are linked to a provider, its page groups them by environment with a count for each, and shows the first 20 of an environment until you click **Show all**. Saved credentials are listed by name, such as **Secret access key**, instead of their internal keys.
- **Consistent controls.** Auth type, raw body type, WebSocket and Socket.IO message types, binary encoding, the message filter and the snippet language use the same dropdown as the rest of the app, with the same size, keyboard navigation and closing behaviour. Close buttons, checkmarks and chevrons are drawn with one set of icons, the YAML and `kurlo-agent.md` editors open over the same backdrop as other dialogs, and the Browser sync switch matches the other switches.
- **Editor errors.** The line with a JSON, GraphQL or YAML error has its number marked in red and a wavy underline in the theme's colour. Hovering shows the message with its line in the app font. When the line is scrolled out of view, a note in the corner names it and takes you there. MCP arguments that are not a JSON object are marked in the editor instead of a second message below it, and the File tab and YAML editor show a syntax error once, in the editor.
- **File fields.** A **File** row in **Form data** and the OpenAPI spec source take a dropped file, keep the path relative to the workspace, accept `{{variables}}` and mark a file that is not found, like the binary body and certificate fields. [Send a file as the body](/docs/guides/request-types/http/#send-a-file-as-the-body).
- **MCP tab order.** **Examples** comes before **File** and **Settings**, as in HTTP and GraphQL requests.
- **Empty states look the same everywhere.** Every empty screen has a title in the same size, weight and colour, without a closing period, and its text is easier to read. The bird marks places where nothing has happened yet, such as the response before you send, the history, the environments list, the cookies page and the mock server; a filter that finds nothing shows **Clear filter** instead. The send shortcut under the empty response uses the same keycaps as the rest of the app.
- **One look for settings and switches.** The **Settings** tabs of every protocol, the collection settings and the OpenAPI sync settings use the same rows as the Settings window, and every switch is announced to screen readers as a switch.
- **Longer lists load the same way.** WebSocket, Socket.IO and SSE messages, the cookie table and the cookie domains show **Showing N of M** with a **Show K more** or **Show K older** button.
- **Key-value tables.** Params, headers, request variables, gRPC metadata and Kafka headers share one table: the key placeholder is **Key** (**Name** for variables), and every table has resizable columns.
- **Page headers.** Cookies, Browser sync, the Collection Runner and Secret providers share one page header with the title, a short description and the actions on the right.
- **Saved menus.** The search field in **Saved messages** and **Saved body variants** is now **Filter**, and its text names what it lists.
- **Request tabs in one order.** Every protocol puts its payload tab second, then its own tabs, then Params, Auth, Headers or Metadata, Vars, Scripts, Examples, File and Settings. HTTP and SSE keep the body after Vars, as in Postman. A tab with a count shows the number, so the Socket.IO **Events** tab now counts the events you listen to, and a Kafka message marks its tab like other payloads.
- **Message toolbars.** The format and **Beautify** are on the left, then **Saved**, the protocol's own buttons and **Send** on the right, in WebSocket, Socket.IO, gRPC, MQTT and Kafka.
- **Socket.IO events and MQTT user properties.** Tick an event to listen to it instead of pressing an On/Off button, and MQTT user properties add a row as you type in the empty one, like other tables.
- **Empty editor hints and JSON by default.** New WebSocket, Socket.IO, MQTT, Kafka and gRPC requests, and new Socket.IO arguments, start with the JSON message type, as HTTP bodies do; requests you already saved keep their type. Message editors show the same hint for the same format in every protocol, and a Kafka value now has one. A new gRPC request starts with an empty message instead of `{}`, and once a method is selected the empty editor shows its example message.

### Fixed

- **Fast gRPC streams no longer freeze the app.** A server stream sending hundreds of messages a second, such as 5,000 messages 5 ms apart, made the window stop responding: every message reached the interface on its own. Kurlo now delivers them in small batches, as it already did for WebSocket, Socket.IO, SSE and MQTT.
- **Workspace overview from the switcher.** The last item of the workspace menu is now called **Workspace overview**: it opens the overview of the current workspace, while the menu itself already lists every workspace.
- **Kafka and MQTT forms line up.** An opened topic in **Topics to stream** keeps the rounded corners of the table and the line above the next topic, and the message properties of an MQTT request fill their columns.
- **Message counts on long streams.** WebSocket, Socket.IO and SSE keep the latest 3,000 messages, and the header used to stop at 3,000. It now counts every message that arrived, and hovering the count or reading the line at the end of the log tells you how many are kept. A burst of more than 1,000 messages at once no longer cuts the log down to 1,000.
- **Links in release notes.** Links in **What's new** and in the update notes under **Settings → About**, such as the address of the full changelog, open in the browser instead of showing as plain text.
- **Send button shortcut hint.** The shortcut on the message **Send** button of WebSocket, Socket.IO, gRPC and MQTT requests, and on **Disconnect**, stays in place and dims while the other button owns the shortcut, instead of leaving an empty gap beside the label. [Request editor shortcuts](/docs/reference/keyboard-shortcuts/requests/).
- **`AltGr` and AZERTY keyboards.** On Windows and Linux, a character typed with `AltGr`, such as `\` on a German keyboard or `€` and `ę`, no longer triggers the shortcut bound to `Ctrl Alt` and that key, such as toggling the right sidebar. `Ctrl 1` … `Ctrl 9`, and `Cmd 1` … `Cmd 9` on a Mac, switch tabs on AZERTY keyboards, where the digit row types `&`, `é` and the like, while `Ctrl -` still zooms out. [Request editor shortcuts](/docs/reference/keyboard-shortcuts/requests/).
- **gRPC status names.** The response shows the standard gRPC status names, such as `CANCELLED` and `DEADLINE_EXCEEDED`, in the colour of their kind, and a failed call shows its error message in the log instead of **Operation failed**. Before, cancelled calls read **Canceled** in the colour of a client error.
- **Client certificates for WebSocket and Socket.IO.** A `wss://` connection presents the client certificate set in **Settings**, which now has the certificate fields for WebSocket and Socket.IO requests. Before, the certificate was ignored and servers that require mutual TLS refused the connection. [WebSocket](/docs/guides/request-types/websocket/).
- **SSE settings.** An SSE request follows redirects as set in **Settings**, with the maximum number of redirects, the Authorization header and Referer options, and the request timeout limits how long Kurlo waits for the server to answer, after which the stream runs until it ends. Before, SSE always followed up to 10 redirects and waited for an answer indefinitely. Settings that do not apply to SSE, such as the script timeout, are no longer shown. [SSE](/docs/guides/request-types/sse/).
- **Linked variables after agent and MCP calls.** After an AI agent or MCP call, Kurlo no longer writes the internal reference of a variable linked to a secret manager into the environment as its value. Before, every later HTTP, gRPC or Kafka request in that environment tried to read all linked secrets, including ones it does not use, and failed with **linked variables could not be resolved** when one of them was unavailable. Environments that already hold such a value are repaired when the workspace opens. [Secret managers](/docs/guides/environments/secret-managers/).
- **Cancelling a gRPC call while it connects.** **Cancel** pressed before the connection to the server is up now reports the call as cancelled, with the `CANCELLED` status, instead of a connection error.
- **Readable switches and disabled buttons in every theme.** The knob of a switch that is off now takes the window background, so it stands out from the grey track in dark themes such as Nord and High contrast dark, where the white knob almost disappeared. A disabled primary button, such as **Run** in the Collection Runner with nothing selected, keeps a faint accent fill and a readable label instead of fading the whole button.
- **Switching away from GraphQL.** A GraphQL request whose example query was never edited no longer brings that query along when you switch it to WebSocket, Socket.IO or HTTP; the message or body starts empty. A query you wrote is still carried over as a JSON message or body.
- **Connecting while switching tabs.** A WebSocket or Socket.IO request connects to its own URL with its own headers when you switch to another tab right after pressing **Connect**. Before, it could take the URL and settings of the tab you switched to.
- **Disconnect while connecting.** Pressing **Disconnect** on a Socket.IO request that is still getting ready stops it. Before, the connection opened anyway once it was ready.
- **Encoded parameter names.** Editing only the value of a parameter such as `filter%5Bstatus%5D` in **Params** keeps its name as written. Before, the name was encoded a second time and sent as `filter%255Bstatus%255D`.
- **Saved menu next to a short editor.** The **Saved** menu of HTTP body variants and WebSocket, Socket.IO and MQTT messages opens above or below its button, wherever there is more room in the window, and stays on top of the response panel. Before, when the response panel was dragged up, the menu was cut off by the editor and its list could not be reached.
- **Startup colours.** Kurlo starts in the colours of your theme with every current theme, including GitHub, JetBrains, Flexoki, One Dark, Tokyo Night, Everforest and High Contrast. Before, these themes showed the default light or dark startup screen and then changed colour when the app opened.
- **Cookie table header.** When you scroll a long list of cookies, the column header stays at the top edge of the page. Before, it stopped a little below the edge and rows scrolled into the gap above it.
- **Accent buttons in light themes.** Hovering a primary button, or opening its menu, uses the theme's own darker accent. Before, light themes showed a violet shade on hover.
- **Response status in a narrow pane.** When the response pane is too narrow for the whole status, Kurlo drops the reason phrase, then the code, and keeps the coloured dot. Before, the status was cut in the middle.
- **Renaming with manual save.** Renaming a request in the sidebar, by double-clicking its name or with **Rename**, saves the new name at once. Before, the request stayed unsaved until you opened it and saved it. Other unsaved edits of that request still wait for **Save**.
- **Folder limit when copying.** Duplicating requests or pasting a copied request into a folder that already holds 50 requests is refused with a message, as moving and creating requests already were. Before, copies could push a folder past the limit.
- **Folder names that already exist.** Renaming a folder to the name of another folder at the same level is refused with a message instead of merging the two folders.
- **Sidebar menus on macOS.** A second click on the `⋯` button next to **Collections** or on **Recently deleted** closes the menu instead of opening it again.
- **Sidebar cursor.** Folder names and the request counts of folders and collections show the regular pointer instead of a text cursor, like collection names.
- **Query parameters.** Desktop, Collection Runner, CLI and MCP send saved query parameters once per occurrence. Sending a pasted URL keeps encoded values and flags such as `?preview`. After importing a Postman collection or an HTTP file, editing the path or one parameter keeps the other parameters.
- **Collection Runner accessibility.** The collection picker exposes the selected collection and each option by name on macOS.
- **Editor caret.** In request bodies, messages, arguments and other code editors the caret moves back with a deleted character at once instead of a moment later, as it already did in scripts and the File tab.
- **Folding.** Folding a block keeps the editor focused and puts the caret after the folded block on its line instead of drawing it above the line.
- **Collection Runner title.** The runner page shows the name of the selected collection. Before, its heading was empty.
- **Empty Collection Runner.** A collection without requests says **No requests in this collection**. Before, the runner said that no requests matched the filters even when no tag filter was set.
- **Clear all cookies** asks before deleting every cookie of the workspace. [Manage cookies](/docs/guides/cookies/manage/).
- **Confirmation buttons.** Git confirmations name their action: **Abort**, **Discard**, **Pull and push** and **Force push**. Before, they read **Delete**. Clearing, discarding, resetting, replacing, overwriting and other actions that cannot be undone show a red button, not only deletions.

## 3.2.0

### Added

- **Secret managers.** Link environment variables to Vault, 1Password, AWS Secrets Manager or Parameter Store, Google Secret Manager, Azure Key Vault, Bitwarden, Doppler, Infisical or a command such as `pass`, and browse a provider to pick a secret. Only the reference goes into Git; values are fetched on send and stay in memory. An environment can import every key of a secret as variables. `kurlo run`, load tests and AI agents use linked values too, masked in reports and results. The Collection Runner checks the selected requests before sending any of them and stops on missing or empty secrets. The provider form checks each field and credential before saving. Vault signs in with LDAP or userpass too, AWS providers can assume a role with MFA, and pasting an ARN, `op://` URI, Azure or Vault URL fills in the link. **Export for CI…** saves the provider's credentials as a `.env` file for `kurlo run`. Cache time can be any duration up to 24 hours, and scripts can use `await pm.vault.get()`. Postman-style `{{vault:name}}` works in every field, with suggestions after `{{vault:`. [Secret managers guide](/docs/guides/environments/secret-managers/).

- **File tab.** Edit a request’s YAML with wrapped lines, collapsible sections and protected metadata. Change the name, URL, method or protocol from the address bar and see it update in the YAML. Changing the URL back restores its original YAML. Choose suggested fields and values as you type, preview the save format with Beautify, hover over underlined fields to read validation errors, and review changes made on disk. Editor sections are remembered locally. Generated YAML keeps disabled rows and omits default row fields. [Request file guide](/docs/reference/kurlo-yaml-format/request/).

- **File bodies.** Drop a file onto **Body → Binary** or choose one, and see its size and type, a **File not found** warning and a one-click `Content-Type` header. Files inside the workspace folder are saved with relative paths, so binary and form-data requests work after a Git clone and in `kurlo run`. [HTTP guide](/docs/guides/request-types/http/#send-a-file-as-the-body).

- **Response viewer.** JSON, XML and HTML sent as plain text or without a `Content-Type` are formatted, with a format menu to choose **JSON**, **XML**, **HTML** or **Text**. Fold blocks from the line numbers or with **Fold all**, turn off line wrapping, hover the status and size for details, and see the cookies a response sets in a **Cookies** tab. [Response body guide](/docs/guides/response-viewer/body/).

- **Tab and text menus.** Right-click a request tab to close tabs to the right, other tabs or all tabs, duplicate the request or copy its URL or cURL. Right-click selected text to encode or decode it as a URI component or Base64. [Requests guide](/docs/guides/workspaces/requests/#tab-menu).

### Changed

- **Collection documentation.** The HTML reference keeps the request address pinned, shows cURL, JavaScript and Python snippets with authorization placeholders, and lists saved examples with colored status codes and side-by-side responses. The **Generate documentation** dialog is more compact. [Collection documentation guide](/docs/guides/cli-runner/docs/).
- **Request protocol.** Saved requests with a URL can switch protocol from the address bar.

### Fixed

- **Response time.** The timing breakdown shows on hover again.
- **Authentication.** Credential fields show when a secret is unavailable on this device. You can replace it or clear its reference.
- **Secret masking.** Secrets echoed back in Basic authorization or escaped JSON show as `[secret]`.
- **Undefined variables** are underlined in red even before any environment exists.
- **Request tabs** keep titles readable, number untitled drafts, mark a draft as unsaved only after you change it, and no longer flash empty the first time you open them.
- **Narrow windows** keep the Collection Runner, History and empty response actions readable and reachable.
- **Themes** keep text readable on badges, selected rows, accent buttons on hover and in code, with clearer Catppuccin Latte syntax colours.
- **Field errors** no longer move the field they belong to.
- **Agent chats** no longer flash overlapping lines when you switch chats quickly.
- **Smaller fixes** in the workspace README, command palette, activity bar, Settings, Environments and sidebar.

## 3.1.5

### Added

- **GraphQL query builder.** Choose fields, set arguments and edit typed variables alongside the query. [GraphQL guide](/docs/guides/request-types/graphql/).
- **Script autocomplete.** Look up `pm.*` methods, variable keys and saved request names as you type. [Scripting guide](/docs/guides/scripting/).
- **Offline collection documentation.** Export searchable HTML with variable previews, cURL templates and saved examples. [Build collection documentation](/docs/guides/cli-runner/docs/).
- **Request auth in scripts.** Read the active or inherited auth settings with `pm.request.auth`.
- **Postman v3 export.** Open exported HTTP, GraphQL and gRPC requests as local files in Postman Desktop. [Export to Postman v3](/docs/guides/import-export/postman/#export-to-postman-v3).

### Fixed

- **Request editing.** Send shortcuts respect the focused editor and open dialogs. macOS buttons show the active shortcut. Socket.IO message controls fit at larger scales, and HTTP body fonts match across request and response.
- **GraphQL introspection.** Clearing the schema during a refresh keeps it cleared.
- **k6 load testing.** Runs preserve request settings, encoded URLs, repeated form fields and large IDs. Failed saves can be retried, and results stay with the correct collection.
- **Script saving.** The save shortcut applies to the active folder or collection script.
- **Imports and Git workspaces.** OpenAPI imports stop after a workspace switch. OpenAPI and Postman imports keep requests available after a failed save. Autosaving preserves secret variable IDs.

## 3.1.4

### Added

- **Postman v3 collections**: import the Git folder of `.request.yaml` files Postman v12 writes, or drop it into the
  window; collections, requests, auth, scripts, examples, environments and globals come across. See
  [Import and export](/docs/guides/import-export/postman/#postman-v3-folders).
- **Move requests between folders** by dragging them onto a folder or back onto the collection header. See
  [Workspaces](/docs/guides/workspaces/).
- **PFX/P12 client certificates** for mTLS over HTTP and gRPC, with a password and certificate chain. See
  [Request settings](/docs/guides/request-settings/).
- **Performance dock**: CPU, memory and Kurlo's processes from the status bar gauge or Cmd/Ctrl Alt P. See
  [Performance dock](/docs/reference/performance/).

### Fixed

- **cURL paste keeps what the command sends**: uploads, Bearer, Digest, NTLM and AWS auth, `--url-query` and combined
  flags like `-sSLo out.json` come across; options Kurlo cannot import stop the paste with a message.
- **YAML imports read multi-line `[...]` and `{...}`**, and several `---` documents in one file are rejected instead of
  merged.
- **No false unsaved changes** after renaming a collection in manual-save mode.
- **Safer Git actions**: no stale autosave after a checkout or pull, and Git waits while an agent writes the workspace.
- **Responses and chats stay on their request**, and restored AI requests keep their chat.
- **Requests and connections always end**: unconfirmed cancels, unanswered WebSocket closes and deleted workspaces.
- **Lower memory use** for long gRPC streams, interrupted downloads and large signed file bodies.
- **Fewer places secrets show** in MCP `get_request` and `kurlo run` output.
- **Scripts behave the same everywhere**: runaway regexes time out, MCP logs appear once, `$isoTimestamp` has
  milliseconds in the CLI.
- **Faster with large workspaces**: big Git diffs, the JSON filter, the sidebar filter and typing in long requests.
- **Steady scrolling in long lists**, script editors that fill the panel, and update notes cut on a complete line.

## 3.1.3

### Added

- **Client certificates for gRPC**: the gRPC **Settings** tab has **Client certificate (mTLS)**, like HTTP, used for the
  call and for reflection whenever TLS is on. See [Request types](/docs/guides/request-types/grpc/).
- **Script output you cannot miss**: a failing script puts a red banner above the response body and a count on the
  **Scripts** tab, the output stays visible under "Could not send request", `console.warn` / `console.error` are
  coloured, every `pm.sendRequest` call is logged, and long or dropped log lines are marked. See
  [Logging](/docs/reference/scripting-api/logging/#logging).
- **`{{variables}}` in every auth field**: auth fields suggest variables after `{{` and flag undefined ones; a secret
  field holding only `{{token}}` shows it as text. See [Authentication](/docs/guides/authentication/bearer/).
- **Preview tabs**: enable **Settings → General → Preview tabs** to reuse one temporary request tab while browsing.
  Double-clicking, editing or running the request keeps its tab open. Off by default; the preference and preview survive
  a restart. See [App settings](/docs/guides/settings/start-and-tabs/#preview-tabs).

### Changed

- **Less JavaScript on the first load**: the code editor is not loaded at start-up, which removes about 350 KB of
  JavaScript before the window is ready. Kurlo warms it in the background right after the first paint, so the first
  visit to the Body or Scripts tab does not wait.

### Fixed

- **`pm.sendRequest` works like Postman**: string headers, disabled headers, `urlencoded`, `formdata` and `graphql`
  bodies and `Content-Type` from the body are handled, so servers no longer answer 415, and the script timeout cancels a
  running call. See [`pm.sendRequest`](/docs/reference/scripting-api/send-request/).
- **Scripts behave as written**: pre-request `pm.test` results show and count everywhere, GraphQL body updates, form
  edits and `pm.globals.unset` keep what they should, and secret values in test names are masked.
- **gRPC requests inherit collection auth**: **Inherit auth** now uses the collection's or nearest folder's credentials
  and is offered in the gRPC Auth tab.
- **Saves no longer lose or undo edits**: collection settings are written when you leave early, Reset defaults clears
  JavaScript scripts too, and an older queued save cannot overwrite a newer one.
- **Environment pages behave**: editing on page 2 or later stays on that page, and the page count is right.
- **Idle windows stop burning CPU**: the perched bird and the status indicators settle after a few moves instead of
  redrawing the window every frame.
- **Imported names keep their slashes**: `Billing / Invoices` stays one request instead of becoming a folder.
- **`kurlo run` fixes**: flags around the workspace folder, environments scoped to their workspace, `--export-globals`
  with script values, UTF-8 BOM in data files, `--verbose` script output and masked secrets in reports. See
  [CLI runner](/docs/guides/cli-runner/).
- **`kurlo mcp` fixes**: combined curl flags import, echoed secret headers are masked, and `kurlo mcp install` rejects
  an unknown `--env`. See [MCP server](/docs/guides/mcp-server/).

## 3.1.2

### Fixed

- **No Documents permission prompt on macOS**: 3.1.1 watched every folder above the workspace, so macOS asked again for
  access to Documents at start-up. Kurlo now watches only the workspace folder.

## 3.1.1

### Added

- **Drop files to import**: drop a `.http`, `.rest`, Postman, Insomnia, OpenAPI or HAR file anywhere in the window to
  import it, instead of the window showing the file's text.
- **JetBrains HTTP Client scripts run**: the sandbox understands `client`, `request` and `response`, so scripts imported
  from `.http` files work as written.
  See [JetBrains HTTP Client globals](/docs/reference/scripting-api/compatibility/#jetbrains-http-client-globals).

### Changed

- **One loader everywhere**: every wait in the app — responses, gRPC and MCP calls, diffs, history, cookies, examples,
  the mock server, model lists, settings checks and the Cancel button — shows the flying Kurlo bird instead of spinners
  and *Loading…* captions.
- **Claude Code models stay current**: models, the default and effort levels come from your installed CLI. Kurlo keeps
  the last successful list for temporary failures and preserves the model in existing chats.
- **Saving an edit writes only what changed**: from the first edit after opening, Kurlo sends and rewrites just the
  edited requests, so an autosave in a workspace with 1,300 requests takes about 20 ms instead of 280 ms. Structural
  changes and files edited outside Kurlo still use the full save.
- **Large workspaces open and save faster**: examples are read in the background after a workspace opens, so a
  1,300-request workspace opens in about 190 ms instead of 430 ms; the full save takes about 170 ms instead of 290 ms,
  and typing no longer rebuilds the sidebar.
- **Git status after a save checks only the saved files**, without refreshing the branch list on every edit.
- **File changes are noticed through the system**: FSEvents, `ReadDirectoryChangesW` and inotify replace the scan every
  second, which remains only as a fallback.

### Fixed

- **Edits save on the first launch**: on a new installation Kurlo refused every save with *changes could not be saved*,
  so nothing reached the disk. An empty profile now counts as a fresh start.
- **`.http` import keeps scripts out of requests**: pre-request scripts no longer make a request disappear, response
  handlers no longer land in the body, and XML bodies starting with `<` are kept.
- **Import dialog shows `.http` and `.rest` files on Linux**: import opens the system dialog filtered to the chosen
  format.
- **Compact release notes in About**: long update notes show about ten lines and a link to the full changelog on the
  website.
- **Mock server with thousands of examples**: the route list reads only methods, paths and statuses and the server reads
  responses from disk, so it opens quickly, scrolls without blank gaps and keeps the sidebar animation smooth; hiding
  the sidebar no longer moves the list away from the route you were looking at.
- **The sidebar hides and shows at once**: toggling it no longer restyles the whole window, so the slide starts without
  a pause in large workspaces.
- **Large workspaces stay responsive**: saving no longer re-encodes or resends examples already on disk, so typing,
  saving and switching requests do not stall with hundreds of requests.
- **Long lists scroll the same way everywhere**: the collection runner has no page buttons any more, and agent activity
  loads older calls as you scroll; its search and summary cover the whole log.
- **Chats and Git history load more as you scroll**: a long agent chat loads earlier messages as you scroll up instead
  of through a button, and Git history loads 100 older commits at a time.
- **Links without underlines**: links change colour on hover instead of being underlined.
- **Saving a response as an example stays on its request**, even if you open another request while examples are loading.
- **Editing a request with large examples stays light**: unchanged examples are no longer resent on every save.
- **Less memory after deleting requests**: previous responses of deleted requests are freed.
- **Git paths with spaces**: such files show without quotes in the Git panel and their diffs open.
- **No macOS suggestions in text fields**: filters and search boxes no longer show autocorrect or autocomplete pop-ups.
- **Settings open at once**: settings and search are prepared in the background after start-up.
- **Straight selection edge in editors**: a multi-line selection starts at the text column on every line instead of
  stepping out into the indent.

## 3.1.0

### Added

- **OpenAPI sync**: keep a collection linked to its spec URL or file, with no sync limit. Kurlo checks it in the
  background, shows new, changed, conflicting and removed endpoints for review, and merges three ways so your edits,
  scripts and tests stay. See [OpenAPI sync](/docs/guides/openapi-sync/).
- **`kurlo openapi check`**: flag spec drift in CI with exit code `1`, or ask an agent through the `check_openapi_sync`
  MCP tool. See [Contract drift](/docs/guides/cli-runner/openapi/#contract-drift-with-kurlo-openapi-check).
- **Request variables**: a **Vars** tab on every request with Pre Request variables that override the environment and
  Post Response variables taken from the response with expressions such as `res.body.token`. Imported from Bruno and
  Insomnia folders. See [Request variables](/docs/guides/environments/request-variables/).
- **JWT Bearer auth**: Kurlo signs a fresh JWT on every send from a secret or a private key, with claims, an optional
  lifetime and a token preview. See [JWT Bearer](/docs/guides/authentication/jwt/).
- **Assertions**: check the status, time, size, a header or a JSON field of a response without code, in **Scripts →
  Assertions**. Results show with the tests and count in the runner, `kurlo run` and `kurlo mcp`.
  See [Assertions](/docs/guides/scripting/assertions/).
- **Undo deletes**: a deleted request, folder, collection or environment can be brought back with **Undo** or from *
  *Recently deleted** until you quit Kurlo.
  See [Restoring deleted items](/docs/guides/workspaces/starred/#restoring-deleted-items).
- **Environment colors**: mark an environment red, amber, green, blue or gray, and the title bar switcher, environment
  lists and pickers show it. See [Coloring an environment](/docs/guides/environments/secrets/#coloring-an-environment).
- **Reorder requests by dragging** above or below another request in the same collection or folder.
  See [Reordering requests](/docs/guides/workspaces/requests/#reordering-requests).
- **Autosave delay**: choose how long Kurlo waits after an edit before saving.
  See [Saving](/docs/guides/settings/saving/).
- **Skip TLS check on URL import** for specs served with a self-signed or internal certificate.
  See [From a URL](/docs/guides/import-export/openapi/#from-a-url).
- **Show in Finder / Explorer**: open the YAML file of a request or the folder of a collection from its menu.
  See [The request ⋯ menu](/docs/guides/workspaces/requests/#the-request--menu).
- **Edit menu in text fields**: right-click a field or a code editor for Cut, Copy, Paste and Select all.
  See [Keyboard shortcuts](/docs/reference/keyboard-shortcuts/).
- **Kurlo docs in search**: the search palette offers the documentation first, and with a query it searches the docs in
  your browser. See [Command palette](/docs/guides/workspaces/command-palette/).

### Performance

Large workspaces, such as an OpenAPI import of 500 requests with 3,400 examples, are faster at every step:

- **Opening**: the workspace is read once, while the window is still loading, and examples load only when needed. The
  sidebar is filled about 0.5 s after launch.
- **Saving**: a save sends about a tenth of the data and opens about a fifth as many files.
- **Quitting and closing tabs**: nothing is written when nothing changed, and a closed tab disappears at once. Quitting
  a 1,300-request workspace takes about 0.3 s on macOS instead of 1–7 s.
- **Scrolling**: the sidebar and the Git panel no longer show blank patches on a fast fling, draw the visible rows
  first, and keep native trackpad momentum. Git history loads older commits as you scroll.
- **Idle**: a minimised window stops checking the workspace folder until you come back.

### Changed

- **Portable app for Windows**: the standalone `.exe` is now named `kurlo-<version>-windows-<arch>-portable.exe` and is
  on the download page. See [Installation](/docs/getting-started/installation/windows/).
- **OpenAPI servers import like Bruno**: requests use `{{baseUrl}}`; document servers become a collection variable, path
  and operation servers go into the request's **Vars** tab, and alternatives such as Sandbox are switched-off rows you
  can tick instead. See [From OpenAPI / Swagger](/docs/guides/import-export/openapi/#from-openapi--swagger).
- **Imported collections start collapsed**, and remember your later expand and collapse choices.
- **New requests start as drafts with manual saving**: **Add request** opens a draft that already uses the collection's
  and folder's settings, and **Save** puts it there. Untouched drafts close without asking.
  See [Creating a request](/docs/guides/workspaces/requests/#creating-a-request).
- **Starred requests are personal**: stars stay on your machine instead of in request files and Git, and the group
  scrolls within ten rows. See [Starred (favourites)](/docs/guides/workspaces/starred/#starred-favourites).
- **Search moved to the status bar**: open it from **Search** at the bottom right or with `Cmd/Ctrl K`.
  See [Command palette](/docs/guides/workspaces/command-palette/).
- **More room in the tab row**: close buttons appear on hover or keyboard focus without moving the tabs, and on Windows
  and Linux there is always a free spot to drag the window by.
  See [Window title bar](/docs/guides/settings/appearance/).
- **Code snippet is next to Send** in the URL row.
- **Panels fold in and out**: the sidebar, Agent mode's **Chat details** and **Code snippet** open and close smoothly;
  reduced motion disables the animation.
- **Sidebar context menus open right under their row**, and above it near the bottom of the window.

### Fixed

- **Protection against wiping a workspace**: Kurlo will not save over a workspace it could not read, or save a state
  that drops every workspace in the folder.
- **Locked workspaces explain themselves**: a missing workspace or collection file locks only its own workspace, and the
  overview shows which file needs fixing.
- **Imported requests that would not load**: a request whose description began with a line break, for example from an
  OpenAPI import, loads again after a restart.
- **OpenAPI import reads generator-written YAML** from Jackson, springdoc and similar tools.
  See [OpenAPI / Swagger](/docs/guides/import-export/openapi/#from-openapi--swagger).
- **No false unsaved dot** when opening a request with path variables.
- **Send errors** such as a TLS certificate error show at once.
- **Long URLs stay on one line**: the URL bar scrolls the text sideways instead of growing downwards.
  See [Your first request](/docs/getting-started/first-request/).
- **Concurrent saves** no longer mistake a file being replaced for a missing one.
- Sidebar rows no longer keep their hover look after dragging, the load test environment selector keeps a fixed width, *
  *Open log folder** works on Windows again, **All open tabs** shows its list again, and the macOS workspace switcher
  icons no longer shift by a pixel.

## 3.0.4

### Added

- **Filter JSON responses** with JSONPath or a jq-style path.
  See [Filtering a JSON response](/docs/guides/response-viewer/search-and-filter/#filtering-a-json-response).
- **Saved WebSocket and Socket.IO messages**, kept with the request: up to 100 per request, with search.
  See [Saved messages](/docs/guides/request-types/websocket/#saved-messages).
- **Import a .env file** into an environment.
  See [Importing a .env file](/docs/guides/environments/manage/#importing-a-env-file).
- **Fable 5.2** in the Claude Code model menu. See [Agent](/docs/guides/agent/).
- Ten new themes: GitHub Light, GitHub Dark Dimmed, JetBrains Light, JetBrains Dark, One Dark, Tokyo Night, Everforest,
  Flexoki Paper, High Contrast Light and High Contrast Dark.

### Removed

- Light Monochrome, Light Pastel, Dark Monochrome, Dark Pastel, Catppuccin Frappé and Catppuccin Macchiato. A saved
  choice moves to Light, Flexoki Paper, Dark, Everforest or Catppuccin Mocha.

### Changed

- **Supported macOS is now 15 Sequoia or later.** Kurlo still starts on macOS 12–14, but those versions are no longer
  tested. Windows and Linux are unchanged.
- Environments open one at a time; the **Matrix** is one click away, lets you pick its columns and stays smooth with
  hundreds of variables. See [Comparing environments](/docs/guides/environments/manage/#comparing-environments).
- Cookies open as a sidebar section with a page per domain and Kurlo's own date and time picker for **Expires**.
- Workspace **Notes** became a **README**, kept as `README.md` in the workspace folder.
- Clearer workspace and collection overviews with rename in place and a **•••** menu.
- Environments, global variables, collection and folder settings and the README use the same **Revert** and **Save**
  buttons as a request. See [Settings](/docs/guides/settings/).
- Theme contrast and highlight colours are more consistent, and dialogs dim the window without blurring it.
- On macOS, the title area is one band across the whole window.
- Markdown previews over 256 KB show a note instead of freezing the screen.

### Fixed

- **Manual save covers environments, global variables and the workspace README.**
  See [Saving](/docs/guides/settings/saving/).
- **The Collection Runner no longer sends unchecked requests** when opened from the activity rail.
- **Network errors mask environment secrets** before they reach history or script results.
- In the **Matrix**, **×** no longer deletes a variable set in only one environment, and typing into a **Not set** cell
  keeps every character.
- A long name no longer pushes the top bar and editor off screen.
- A Claude Code CLI that signed out shows **Signed out** and a **Sign in** button in Settings → AI.
- A Socket.IO event sent with an empty message carries no arguments.
- Long names in the GraphQL field list and on the AI connection button are cut with an ellipsis.
- Background MCP, gRPC, HTTP and SSE results stay with their own request tab.
- Redirect limits, timeouts, proxy DNS errors, `pm.response.body` and NTLM traces behave correctly.
- Saving examples and failed metadata reads no longer change unrelated workspace files.
- The cookie editor, agent chat scrolling, Git diff file headers and list scrolling over row labels work as expected.

## 3.0.3

### Changed

- **Pinning environments.** The collection Overview shows only pinned environments and adds others from a search picker
  instead of a checkbox for every environment.
  See [Pinning environments to a collection](/docs/guides/environments/pin/#pinning-environments-to-a-collection).

- **Environment switcher.** Scrolls with many environments and adds a search field above eight; environment dropdowns
  get search too. See [Switching environments](/docs/guides/environments/manage/#switching-environments).
- **Steady scrolling.** Dropdown lists and panels no longer bounce past their edges.

### Fixed

- **Unsaved mark on new requests.** Undoing an edit in a request created from a collection's settings no longer leaves
  it marked as changed.

## 3.0.2

### Fixed

- **Exports without secrets.** Remove custom API keys, client-key passwords, proxy credentials and secrets in saved
  example requests; detect secrets in settings and examples before exporting.
- **Agent host approvals.** Check the actual destination after applying request and session variable overrides.
- **CLI and MCP collection variables.** Keep each collection's variables separate when running requests.
- **Environment changes during sends and runs.** Collection runs keep their original environment, and gRPC script
  updates stay with the environment that started the request.
- **gRPC scripts.** Honor `pm.execution.skipRequest()` and pass pre-request collection-variable changes to test scripts.
- **Compressed SSE responses.** Read events when an explicit `Accept-Encoding` header requests compression.
- **Duplicate request.** Keep pending edits in the source request when duplicating before autosave finishes.
- **k6 export.** Resolve templates in header names, API-key header names and URL-encoded field names without generating
  invalid JavaScript.
- **Long environment lists.** Keep rows at full height and let the sidebar list scroll, also after resizing the window
  or switching tabs.
- **Selecting a response.** Cmd/Ctrl+A in the response panel selects only the body, and a selection dragged from the
  body leaves warnings above it out.
- **Creating environments through the agent.** Create many environments with their variables in one batch; `values` or
  `variables` can be a list of rows or a `key: value` object. See [Batch edits](/docs/guides/mcp-server/edit/#batch-edits).

## 3.0.1

### Added

- **Environments pinned to a collection.** Pin a collection's environments so the switcher shows only them while you
  work in it, select its default environment when you open it, and go back to your previous environment when you leave
  it. See [Pinning environments to a collection](/docs/guides/environments/pin/#pinning-environments-to-a-collection).

## 3.0.0

### Added

- **Agent mode.** Ask the Kurlo agent on your own model, Claude Code or Codex in plain words to run requests, explain
  failures, write tests and import specs. It asks before every change, can follow an approved plan, work on its own Git
  branch and use your MCP servers, and keeps chats on this computer. See [Agent](/docs/guides/agent/).

- **Kurlo tools in AI requests.** Give an AI request's model Kurlo's read and run tools for the workspace, and pick
  which AI connection a **Kurlo connection** request uses. See [Kurlo tools](/docs/guides/request-types/ai/#kurlo-tools).

- **Create PR from the Git screen.** Open a pull or merge request page for a pushed branch.
  See [Daily Git flow](/docs/guides/git-workspaces/workflow/).

- **AI connections.** Settings → AI connects OpenRouter by signing in, an Anthropic, OpenAI or compatible key, or a
  local Ollama or LM Studio model. Keys are encrypted and stay out of workspace files, and AI requests can use the
  default connection. See [AI](/docs/guides/settings/ai/#ai).

- **Environment inheritance.** An environment takes the variables it does not set from a parent environment; the matrix
  shows where each value comes from.
  See [Inheriting from another environment](/docs/guides/environments/manage/#inheriting-from-another-environment).

- **Folder defaults.** Folders set headers, auth, scripts and tests for the requests inside them, and Postman and Bruno
  folder auth and scripts import onto the folder.
  See [Folder defaults](/docs/guides/collection-defaults/folders/).

- **NTLM sign-in.** HTTP requests can use NTLMv2 auth. See [Authentication](/docs/guides/authentication/).

- **Suggestions while you type.** The URL field completes URLs from history and saved requests, and finds a request by
  name; a JSON body offers the next key from the request's examples. `Tab` accepts.
  See [Suggestions while you type](/docs/guides/request-types/http/#suggestions-while-you-type).

- **Rename environments from their names.** Edit the environment name directly in the editor, or double-click it in the
  sidebar. **Rename** focuses the name field; Enter or leaving the field saves, and Escape cancels.

- **Zoom in Settings.** **Settings → Appearance** has a **Zoom** row with −, + and **Reset**.
  See [Appearance](/docs/guides/settings/appearance/).

### Changed

- **Settings layout.** Every Settings page now shares one layout: a title, then grouped rows with the control on the
  right. General shows all settings at once, Proxy shows its server fields only when on, and the AI page shows Codex
  with its model and plan limits first. See [App settings](/docs/guides/settings/).

- **Cookie jar redesign.** Domains on the left, cookies in a table with expiry and flags, and an editor with **Fields**
  and **Raw** modes. The **Sync** tab uses Settings-style cards.
  See [Managing cookies](/docs/guides/cookies/manage/#managing-cookies).

- **Linux window without the system title bar.** Kurlo draws its own title bar on Linux, like on Windows, and drops the
  GTK menu bar. `Ctrl Q` quits and zoom is in **Settings → Appearance**.

### Fixed

- **No scroll bars on a short AI prompt.** The **Prompt** field of an AI request fits a short request panel and scrolls
  only when its text does not fit. See [AI](/docs/guides/request-types/ai/#ai).

- **A clear message when an AI request's saved key is missing.** Kurlo says the key from the Auth tab is not on this
  computer instead of showing an internal reference. See [AI](/docs/guides/request-types/ai/#ai).

- **Open Settings → AI goes to the connections and models.** The model box and the request bar of an AI request open
  Settings → AI on **Kurlo agent**. See [AI](/docs/guides/request-types/ai/#ai).

- **Close tab closes the Mock tab.** `Cmd+W` closes the Mock server tab like the other tabs.
  See [Mock server](/docs/guides/mock-server/start/#starting-it).

- **URL-encoded bodies keep the order of their fields.** Fields are sent in the order of the form instead of sorted by
  name.

- **Sending a request.** Fixed a rare crash to the error screen right after the first request was sent.

- **Inherited secrets.** Script changes in a child environment keep inherited variables secret, masked and outside
  workspace YAML.

- **OAuth and tab switching.** Tokens stay with the original request, Send keeps its original request and variables, and
  the runner uses refreshed tokens for HTTP and gRPC.

- **Digest redirects.** Authentication follows the forwarding setting and is blocked on HTTPS-to-HTTP redirects.

- **Workspace cookies.** Pending cookie updates cannot overwrite another workspace's jar after switching.

- **Cookies without their secret.** A workspace cookie whose secret value is missing on this computer is no longer sent
  as `{{kurloSecret:…}}` text; the Cookies window marks it *no value*.

- **Saved runner results.** Totals and verdicts cover the full run; the 500 retained details prioritize failures, and
  limited details are labelled in the runner and HTML report.

- **Mock server headers and `HEAD`.** Repeated headers such as several `Set-Cookie` lines are all replayed, and `HEAD`
  is answered from the `GET` example.

- **Variables in MCP tools and runner gRPC.** An AI request's MCP tools resolve their own collection variables and
  globals, and gRPC requests in the runner see globals set earlier in the run.

- **cURL `--data-raw '@…'`.** The body is imported as text instead of a file.

- **AI requests in Git workspaces.** Workspace YAML accepts provider strings, so requests using the default Kurlo
  connection or a custom provider can load.

- **Owner-only variable exports.** `kurlo run --export-environment` and `--export-globals` write owner-only files on
  Unix, including when replacing an earlier export.

- **What's new dialog and update flow.** The dialog closes with Escape, and blocked browser storage no longer breaks the
  update check or the automatic install.

- **Manual request names.** The collection tree and starred list keep the saved name until you save a rename.

- **Environment actions dismiss normally.** Click outside the menu or press Escape to close it. The editor no longer
  duplicates environment switching with an **In use** or **Use environment** button; use the top bar or sidebar.

- **Selectable chat text on macOS and Linux.** AI request messages can be selected and copied again.

- **Primary icon buttons.** The icon on buttons such as **Send** in an AI request is no longer faint grey.

- **Dropdowns near the window edge** open towards the left instead of running off-screen.

- **No browser tooltips.** The grey hover tooltips are gone throughout the app.

- **No browser tooltips on folding arrows in code editors.** The arrows that fold and unfold lines no longer show a
  native "Fold line" tooltip.

- **Desktop scrollbars.** Transparent tracks and inset handles keep scrollbars from ending in a visible strip at panel
  edges.

- **Consistent add and close icons.** Plus and close icons have the same size and stroke across tabs, dialogs, panels,
  and the sidebar.

- **Collection test hint.** The Tests tab now says the collection script runs after each request's own tests.

- **Status bar alignment.** The branch name and the change count of the Git status sit on one baseline.

- **Globals Secret button.** Its highlight covers the whole word.

- **Storage indicator.** The local storage label and badge are centred and fit inside the status bar.

## Older releases

Notes for 2.0.0 through 2.6.1 are in [Release notes 2.x](/changelog/v2/), and notes for 1.0.0 through 1.8.1 are in
[Release notes 1.x](/changelog/v1/).
