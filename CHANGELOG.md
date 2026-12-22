# Changelog

All notable changes to Kurlo are documented here. This project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added

- **Insomnia v5 import.** Import the YAML files current Insomnia versions export, with folders and their headers, auth and scripts, environments with inheritance, and gRPC, WebSocket and Socket.IO requests. `{{ _.name }}` references and the `{% uuid %}`, `{% now %}` and `{% prompt %}` tags are converted. The MCP server imports them too.
- **Ask for a value on send.** Write `{{?One-time code}}` anywhere in a request and Kurlo asks for it when you press **Send**. Add a suggestion with `{{?Page size=20}}`. The Collection Runner asks once per run, and `kurlo run` takes the value from `--var`.
- **Run a saved request from a script.** `pm.execution.runRequest("Auth/Login")` runs another request with its own auth and scripts and returns the response. The token it saves is ready for the request that called it. It works in the app, the Collection Runner, `kurlo run` and the MCP server, and needs **Allow pm.sendRequest**.
- **Timers and `async` / `await` in scripts.** `setTimeout`, `setInterval`, promises and top-level `await` work as in Postman, so scripts can wait and poll. `await pm.sendRequest(…)` and `Promise.all` send several calls at once, and `pm.test` accepts async functions and `done`. A request script waits for the async work of its collection and folder scripts. It works in the app, the Collection Runner, `kurlo run` and the MCP server.
- **Rerun only what failed.** **Select failed** in the Collection Runner selects the requests that failed, and a checkbox on each folder selects or clears everything in it.
- **Ask before sending changes.** Turn it on for an environment, such as production, and Kurlo asks before it sends a request that can change data. A collection run asks once.
- **Set as variable.** Select a value in a request, right-click it and save it as an environment, collection or global variable. `{{name}}` takes its place.
- **Variables without a value.** The body marks variables nothing defines, and the response warns when a request was sent with an unset or empty variable.
- **Compressed request bodies.** Turn on **Compress request body** in **Settings** to send any body, including files, with gzip.
- **Host overrides.** Connect to another address for a host, like `curl --resolve`, while the URL, the `Host` header and the certificate check stay the same. Set it for a request or a whole collection. Pasted cURL commands keep `--resolve` and `--connect-to`.
- **QUERY and your own methods.** `QUERY` joins the method list, and the field below it takes any other method, such as `PURGE` or `PROPFIND`. OpenAPI and Bruno imports keep them.
- **Hex view.** Open **View hex** on a binary response to see its bytes page by page.
- **gRPC and AsyncAPI in Specs.** Add `.proto` and AsyncAPI files from your contracts repository, a folder, a file or a URL next to OpenAPI, and read them as a reference. Kurlo builds gRPC, Kafka, NATS, RabbitMQ and MQTT collections from them, finds `.proto` imports by itself, and pins each spec to a version. gRPC, Kafka and NATS requests take the schema straight from the pinned spec, so there are no `.proto` files to copy. The MCP server reads the same specs, and so does `kurlo run` for Kafka and NATS; it still skips gRPC requests. **Review** shows what a new version removes, changes and adds, and which requests it touches.
- **NATS requests.** Call a service and see its reply like an HTTP response, publish to a subject or JetStream with an acknowledgement, and read live subjects or stored streams without acknowledging or removing messages. **Test connection** suggests service subjects and streams. Encode and decode Protobuf messages with a `.proto` file. Sign in with a password, token, NKey or `.creds` file, or fill in the connection from a `nats` CLI context. Write tests, run requests in the Collection Runner and `kurlo run`, and build them from an AsyncAPI document.
- **RabbitMQ requests.** Publish over AMQP 0-9-1 with message properties and learn at once when no queue receives the message, call RPC services and see the reply like an HTTP response, watch an exchange without taking messages from your services, and browse or take messages from a queue. Sign in with a password, access token or client certificate. Write tests, run requests in the Collection Runner and `kurlo run`, and build them from an AsyncAPI document.
- **Wait for one message.** Kafka, NATS and RabbitMQ requests can stop at the message with a given field value, such as `value.orderId` equal to `{{orderId}}`, and skip everything else. If it does not arrive within the request timeout, the request fails and says how many other messages it read.
- **Avro, Protobuf and JSON Schema in Kafka.** Connect a Schema Registry in the request or collection settings and consumed keys and values appear as JSON, with the schema type and version beside each record. To produce, choose the format, subject and version, insert an example message and edit the JSON; a message that breaks the schema is not sent. Topics without a registry can use local `.avsc` and `.proto` files. Records that cannot be decoded stay in the list with the reason. It also works in scripts, the Collection Runner and `kurlo run`.
- **Duplicate as…** Open **Duplicate as…** on an HTTP request from the sidebar menu, tab menu, command palette, or `Shift+Cmd/Ctrl+D` to set a new name and HTTP method before creating the copy, then press Enter. Regular **Duplicate** (`Cmd/Ctrl+D`) remains instant in one click.
- **Full OAuth 2.0 on collections and folders.** Collection and folder settings have the same OAuth 2.0 form as a request: every grant type, client authentication, audience and PKCE. Get the token there once, and every request set to **Inherit auth** uses it. When the provider returns a refresh token, Kurlo renews the access token for all of them. Before, the form offered only client credentials and had no button to get a token.
- **OAuth 2.0 profiles.** Save OAuth 2.0 settings under a name, such as *Admin* or *Customer*, and pick the profile on a request, folder or collection. Every environment keeps its own token, so a *dev* token is never sent to *prod*. Client credentials and password tokens are fetched on send, and expired tokens are renewed. The settings are shared through Git without tokens, and `kurlo run` and the MCP server use them too.
- **SameSite cookie checks in CORS emulation.** Browser and CORS emulation now enforces `SameSite` rules (`Strict`, `Lax`, default-Lax, and `SameSite=None; Secure`) using schemeful same-site matching when sending cookies from the jar, storing `Set-Cookie` responses, and previewing auto-generated `Cookie` headers, with response warnings for each blocked cookie.

### Changed

- **Collections and Specs tabs.** API specs moved from the bottom of the sidebar to a **Specs** tab next to **Collections**. Each tab uses the full height and keeps its scroll position and its own filter. Sources and specs have a **•••** and right-click menu with fetch, review, copy path and remove, and an icon on hover jumps between a collection and its spec. **Starred** now scrolls with the collections. **Recently deleted** and the new **Collapse all** are in the **•••** menu next to the tabs.
- **Bigger folders.** A folder holds up to 100 requests instead of 50.
- **Compact request picker.** HTTP methods and SSE now sit in one row, with the other protocols grouped below as **API**, **Realtime**, **Messaging** and **AI & tools**. Arrow keys move through the picker, and it scrolls when a small window cannot fit it.
- **Shorter response toolbar.** **Save as example**, **Save to file**, **Fold all** and **Wrap lines** moved to the **•••** menu of the response. Search, filter and copy stay one click away, and the status code still fits in a narrow pane.
- **Adaptive workspace tool tabs.** Utility tabs such as **Git**, **Mock**, **Capture**, **Cookies**, **Runner**, **Agent**, and **History** now size to their label instead of using the full minimum width of request tabs, while keeping the close button clear of the title.

### Fixed

- **Async tests.** A `pm.test` with an `async` function no longer passes before its checks run.
- **Settings of new requests.** A new request starts with your saved defaults. It used to copy the settings of the open tab, so SSL verification turned off by a pasted `curl -k`, a proxy or a client certificate carried over to the next requests. **Export all data** also saves the defaults instead of the open tab's settings.
- **gRPC servers that are down.** A refused connection or an unknown host is reported at once with the reason instead of after the request timeout.
- **Proxy errors.** When the proxy itself is down, the error names the proxy instead of the API address. On Windows, a refused connection shows `ECONNREFUSED` and the address, as on macOS and Linux.
- **`Sec-Fetch-Site` in browser emulation.** Requests to another port or subdomain of the same site send `same-site`, as a browser does. Only a different site gets `cross-site`.
- **Kafka schema errors.** A message that breaks its JSON Schema gets a short reason, such as `missing property 'currency'`, without internal schema addresses.
- **Retry in agent chats.** Retrying a message the agent never answered replaces it instead of adding another copy.
- **Arrow keys in Kafka records.** The arrow keys, `Page Up`, `Page Down`, `Home` and `End` move through the records. They used to switch to another request in the sidebar, and `Backspace` offered to delete the current one.
- **Flags in pasted cURL commands.** `-k`, `-L`, `-m` and `-x` apply to the request even when its collection has its own settings.
- **Resending after a failed send.** The error stays on screen, dimmed, until the new response arrives instead of briefly turning into an empty response with status `0`.
- **Large numbers in Kafka records.** Integers above 2^53 keep all their digits in the record view.
- **Large Kafka results.** Messages no longer disappear when a finished run returns more than 4 MB, and a run too large for history keeps as many whole messages as fit.
- **Kafka and MQTT under load.** A fast Kafka topic reaches the window in batches, and an overloaded MQTT log stays quick and limits its memory. A very large Kafka message no longer freezes the list: the details show its first 256 KB and **Copy** takes all of it.
- **Agent and Kafka.** The agent asks before it runs a saved request that produces Kafka records, also as part of a collection.
- **Kafka in `kurlo run` reports.** The terminal and JUnit reports show the name of a Kafka request instead of only the broker address, so you can tell which one failed.
- **Expected errors in the Collection Runner.** A request that gets a 4xx or 5xx status passes when it has tests or assertions and all of them pass, as in `kurlo run`. Without tests, such a status still fails the request here, while `kurlo run` fails it only when a test checks the status.
- **Small windows and large zoom.** **Tools** of an AI request no longer draws a line through its text, and **Save to file** of a binary response can be scrolled to. **Browser sync**, the variable matrix toolbar, API reference and the response format menu stay inside the window. Collection and load test tabs that do not fit fade at the edge and scroll with the mouse wheel.
- **Script editor.** Code completion no longer adds hidden space below the window that the whole app could scroll into.
- **Small display fixes.** A failed Kafka produce keeps its title after you switch to **Consume**, gRPC errors show the right time, the MQTT log lists connecting and subscribing in order, and the last button of the response toolbar shows its whole focus ring.
- **Focus ring in the request bar.** Picking a protocol, a Kafka, NATS or RabbitMQ operation, an MQTT version or an MCP transport with the mouse no longer leaves the control and the whole bar outlined. Keyboard focus stays visible.
- **Arrow keys in dropdown lists on macOS.** After you open a list with the mouse, the arrow keys move through its options and the current one is highlighted. They used to switch to another request in the sidebar.
- **Secrets missing in `kurlo run`.** When a password, token or key in **Auth** was typed in the app and is not in the workspace, the request stops with an error that names the field. It used to send the internal `{{kurloSecret:…}}` placeholder to the server.
- **Bearer token set by a pre-request script in `kurlo run`.** A script that changes the variable used as the bearer token now affects the same request, not only the next ones.

## [3.3.4] - 2026-12-20

### Added

- **RouterAI.** Connect RouterAI alongside OpenRouter in **Settings → AI → Kurlo agent**. Sign in through your browser, search the catalog for a model and use it in the agent or an AI request. Chat costs appear in rubles. AI requests can also use a separate RouterAI API key. Provider logos help you identify connections in Settings and the model pickers.
- **New Windows installer and uninstaller.** Both follow your Windows theme, put the install folder and desktop shortcut on one screen, show file progress and retry a failed WebView2 installation. Uninstalling keeps your workspaces and settings.
- **Signed macOS releases.** Kurlo and its disk image are signed with Developer ID and notarized by Apple, including the app delivered by automatic updates.
- **Postman import report.** See what was saved or skipped after importing Postman v2 JSON or v3 folders, including Vault references, filter the issues and jump to the affected scripts, auth, settings and variables. The last report reopens in each workspace and copies as a summary without names or values.
- **Passwork.** Find an item by name or ID and link its login, password or custom field to a variable for use in the app and CI. The app shows item names and localized field labels, and can renew your session with a saved refresh token.
- **Environment columns.** Drag anywhere along a column divider or use the arrow keys to give long variable names, values and descriptions more space. Kurlo remembers the widths for each workspace on this device.
- **Centralized update policy.** Turn off updates on managed machines with `KURLO_DISABLE_UPDATES=1` or `policy.json`, or serve them from an internal HTTPS mirror that passes the same checksum and signature checks. A new guide covers air-gapped networks.
- **CA certificates.** Trust a corporate certificate authority in **Settings → Certificates**, `policy.json` or `KURLO_EXTRA_CA_CERTS` for requests, AI connections, secret managers, API specs and update checks.
- **API specs from a folder.** Choose or drop a local folder in **Add API specs → File system**, or drop it onto **API specs**. Kurlo finds every OpenAPI and Swagger file in it and its subfolders, and adds the ones you tick as file specs.
- **Release signature verification.** The public key is published at `kurlo.dev/minisign.pub`, and a signed `SHA256SUMS.txt` covers every release file.

### Changed

- **Agent message box.** Use **+** on the left to attach files. Hover over the collection, environment and approval icons to see your choices, or click to change them. Chats no longer connect to project folders, including folders selected in older chats. The standalone MCP server still supports `--project-root`. Chat messages use the same text size as the rest of the app, and answers are slightly softer on the eyes.
- **Welcome screen.** Paste a URL or a cURL command and press Enter to send your first request. **Try an example**, **Let an agent help** and **Import a collection** sit side by side, and `Esc` closes the screen.
- **Settings → AI.** Claude Code, Codex and the Kurlo agent appear as cards with their status, and each opens its own page for sign-in, model, connections and MCP servers. Model lists load ahead and offer **Try again** when a provider fails. The model picker stays in place while you search and stops scrolling at the first and last models. The API key provider menu fits its longest option.
- **Faster everyday work.** Large workspaces use less memory and save up to 6× faster, text responses over 4 MB stream in pages, scripts start about ten times faster, and parallel runs reuse up to 64 connections per host.
- **One proxy for every connection.** The proxy from **Settings → Proxy** now also covers AI connections, secret managers, API specs, MCP sign-in, OAuth 2.0 token calls and update checks.
- **Collection import and export.** The format picker shows the logos of supported apps and specifications and the direction of the transfer.
- **Settings → Help & support.** The **Support** section is renamed **Help & support** and has two groups. **Help** holds **Report a bug**, which opens the bug report form, **Ask a question**, which opens GitHub Discussions, and **Diagnostics** with **Copy diagnostics** and **Open log folder** side by side. **Support Kurlo** lists starring on GitHub, Boosty and a one-time tip.

### Fixed

- **Agent chat.** Codex says when the provider is busy and retries on its own instead of stopping the turn. Streamed replies appear sooner, prompts and replies share one text size, and coming back to a running chat keeps it scrolled to the newest message. Agent menus list collections and environments with the same name separately, the model picker stays inside the chat, and removing an AI connection no longer flashes the picker.
- **Collection runner.** The runner sends exactly the list it shows, a data file that fails to load blocks **Run**, **Stop** ends the delay at once, skipped requests are counted as skipped, and the HTML report describes the run that actually happened.
- **Unsaved edits and Git.** Pull, Stash, switching branches, discarding files and merges ask to save or discard edited requests first. The conflict resolver keeps your choices between files, and a late commit diff no longer replaces the one you selected.
- **View state.** Switching tabs, requests or workspaces keeps filters, searches, scroll positions and drafts, and revealed tokens or reply drafts no longer leak into other items.
- **Large numbers in JSON.** **Beautify** and the formatted response keep IDs above 2^53 exactly as written.
- **Shortcuts behind dialogs.** Request shortcuts no longer act on the request behind Settings, the command palette or another dialog.
- **Request history.** Responses that finish at the same time are all kept with their bodies.
- **Secret providers.** Stricter checks on redirects, sign-in URLs and responses, parallel reads with one-time AWS MFA codes, and linked secrets shown in the Matrix view and inherited rows instead of `empty`.
- **Server-Sent Events.** After a dropped connection, Kurlo resumes from the last complete event.
- **Find and replace.** **Whole word** respects non-Latin letters, and **Replace** waits until the results match what you typed.
- **GraphQL.** Requests in manual-save mode no longer show a false unsaved dot, and the query stays editable at higher zoom.
- **Interface polish.** Better contrast and keyboard focus in dialogs, Escape closes more menus, narrow panes keep Send clear, the environment page lists your environments when none is in use, and the import dialog scrolls in small windows.

## [3.3.3] - 2026-12-16

### Added

- **API specs and reference.** List the OpenAPI specs a workspace depends on from a Git repository, a URL or a file, pin each to a version, browse it as an API reference with **Try it**, and keep the collections made from it in step with the pinned version. Drop a spec file on the window to add it.
- **Local MCP servers.** An MCP request can start a server as a command, such as `npx -y @modelcontextprotocol/server-everything`, and talk to it over stdio, with its stderr in **Server log** and a **Restart server** button.
- **`setNextRequest` in collection runs.** A script picks the request that runs next with `pm.execution.setNextRequest(nameOrId)` or `postman.setNextRequest(...)`, and the editor completes request names.
- **Script editor.** Syntax errors are marked on their line as you type. `console.`, `JSON.`, `_.`, `CryptoJS.` and other globals complete like `pm.`. `Cmd/Ctrl`+click or `F12` jumps to a declaration and a shortcut jumps back, and **Beautify** (`Cmd/Ctrl+B`) formats scripts and bodies.
- **Code font.** Choose a code font and size in **Settings → Appearance** for code editors, response bodies and message logs.
- **Duplicate collections and folders** with every request, example, subfolder and setting, from their menu.
- **Pinned request tabs** stay on the left across workspaces and restarts.
- **Icons.** Give each collection and folder its own icon and color, and choose one of five new app icons.
- **Title bar.** The Kurlo bird sits on a branch above the sidebar.

### Changed

- **Response search.** `Cmd/Ctrl+F` searches the response body when the response has focus, and `F3` or `Cmd/Ctrl+G` moves between matches.
- **Variable card.** Click the scope name to open where a `{{variable}}` is defined, copy its value, and edit a long value over several lines.
- **Test scripts** of the collection and its folders run before the request's own test script, as in Postman.
- **Code editors.** Snippets go in at the cursor, and find and replace opens as a compact box in the corner.
- **Folder settings** open when you click a folder name in the sidebar.
- **Resize handles** mark every resizable panel and table column.

### Fixed

- **Undo across requests.** `Cmd/Ctrl+Z` in a script or body no longer brings back the text of the request you switched from and saves it into the current one.
- **Variable list in tables.** The list that opens after `{{` in **Params**, **Headers** and other tables is no longer cut off by the table and shows long names in full.
- **Scrolling.** The wheel scrolls completion lists in scripts and bodies, and the middle mouse button scrolls long responses.
- **Code editors.** Line numbers stay readable when long lines are scrolled sideways, and the cursor stays visible next to a highlighted bracket pair.
- **Duplicating or pasting a request with examples** no longer breaks later saves or loses the copy's examples after a reload.
- **Folder renames** keep branches expanded and take drafts and unsaved edits along.
- **Response search** keeps the first match and every match readable, and a block with the current match can be folded.
- **Narrow panes and zoom.** The response below the request, gRPC and Kafka controls, Capture and the Agent stay in view at larger interface sizes and in narrow panes.
- **MCP.** Failed calls show their error instead of an empty result, Postman export keeps MCP requests, and agent MCP servers started with `npx` are found when Kurlo is opened from the Dock or a launcher.
- Several smaller fixes in the sidebar, the title bar, Beautify, the Git screen and Cookie Sync.

## [3.3.2] - 2026-12-11

### Added

- **Open tabs.** Overview, Capture and other workspace screens now show their tab icons in the open tabs menu.
- **Search options.** Response search and the new `Cmd/Ctrl F` search in pre-request and test scripts can match case, whole words or a regular expression.
- **Script output.** The response **Scripts** tab has a filter and a **Copy** button, and its test names, errors and logs can be selected.

### Changed

- **Copy response** turns `\uXXXX` escapes in a JSON response into readable characters, such as Cyrillic text.

### Fixed

- **Response search** no longer shifts the whole window when it jumps to a match in a long response.
- **Script output** scrolls with the mouse wheel.
- **Assertions** show the remove button when you point at a row, and the check menu shows every option even with a single row. The button to clear a gRPC proto file is always visible.

## [3.3.1] - 2026-12-05

Every change and fix is listed in the full release notes at https://kurlo.dev/changelog/.

### Added

- **Capture proxy.** Record HTTP and HTTPS traffic from your browser, search it, mock or rewrite responses with rules, and turn captured calls into requests and examples. Opens and exports HAR files, and the agent can read the exchanges you select.
- **Split view.** **Open to the side** in a request's menu shows a second request next to the editor. Click it to edit it.
- **Response fields.** Right-click a field in a JSON response to extract it to a variable or add an assertion for its current value.
- **Active request in the sidebar.** Switching tabs opens the request's folders and scrolls the tree to it.
- **Save all requests** (`Shift Cmd/Ctrl S`) saves every open request with unsaved changes. It reports successful and failed writes, including pending autosaves.
- **Runs.** A button above the request lists its last five sends and opens any of them.
- **Decoded values.** Hover a JWT, Base64 text or Unix time in a response to see its content, token lifetime or date.

### Fixed

- **Import all data** accepts only Kurlo backups, shows how many requests will be replaced and keeps a copy of the current data. Another JSON file could erase everything.
- **Request bodies.** Text, XML and HTML bodies are sent exactly as written. Comments and lines starting with `#` or `//` used to be removed.
- **Collection Runner.** **Stop** no longer sends a request that was waiting for an OAuth 2.0 token, request variables use the current data row, and gRPC scripts get the row and the request's **Vars**.
- **`--var` in the CLI** wins over request variables with the same name.
- **Closing tabs.** A request tab stays open when saving it fails, and closing a background tab keeps your latest edits.
- **Workspace files.** Changing only the letter case of a name no longer deletes files on macOS and Windows, and unreadable secret provider credentials are no longer overwritten.
- **Security.** Basic auth secrets are masked in sent requests and history, HTML previews load nothing from the network, and the mock server refuses requests addressed to public host names.
- **Authentication and cookies.** Fixes for Digest, AWS Signature V4, OAuth 2.0 behind a proxy and cookie expiry.
- **cURL.** Copied `GET` requests with a body stay `GET`, and import keeps line breaks inside quotes.
- Several crashes and smaller fixes.

## [3.3.0] - 2026-11-29

New protocols, interactive gRPC streaming and a calmer, more consistent interface. Every change and fix is listed in the full release notes at https://kurlo.dev/changelog/.

### Added

- **MQTT requests.** Connect to an MQTT 3.1, 3.1.1 or 5 broker over TCP, TLS or WebSocket, subscribe to topics, publish messages and watch them live.
- **Kafka requests.** Produce records or stream them from chosen topics and partitions, inspect values, headers and offsets, and validate JSON against a schema.
- **Interactive gRPC streaming.** On client-streaming and bidirectional methods, **Invoke** opens the stream, **Send** sends the next message and **End stream** half-closes it, with replies shown as they arrive.
- **GraphQL subscriptions.** A `subscription` operation gets **Subscribe** and shows its events live over WebSocket.
- **Imports from AsyncAPI and WSDL.** An AsyncAPI document becomes Kafka producers and consumers or an MQTT session, and a WSDL file or `?wsdl` link becomes a SOAP request for each operation.
- **KeePassXC secret provider.** Link a variable to a KeePassXC entry by its URL.
- **Variable hover card.** Hover over a `{{variable}}` to see where its value comes from, and edit, remove or add it in place.
- **Work on several requests at once.** Cmd/Ctrl-click or Shift-click requests in the sidebar to move, duplicate, star or delete them together.
- **Tabs and sidebar.** Drag request tabs to reorder them, scroll a long tab row with arrows, rename folders by double-clicking and sort requests by name.
- **Named body variants** keep up to five payloads for one HTTP request, and gRPC and Kafka requests keep **Saved** messages.
- **Bulk edit in every key-value table**, including request, collection and environment variables.
- **GraphQL request settings** and **manual update checks** in **Settings**.

### Changed

- **One response panel for every protocol.** WebSocket, Socket.IO, SSE, MQTT, gRPC and Kafka share one message log with the same header, filter, search, clear and restore. An opened message wraps long lines, and at its end the wheel scrolls on through the log.
- **A more consistent interface.** Cookies open as a page, page headers, empty states, dropdowns, switches, tables, editor errors and request tabs look and behave the same everywhere, and protocols have their own icons.
- **More room for tabs on Windows and Linux.** The workspace switcher sits above the sidebar, as on macOS.
- **Saved requests keep their protocol**, so switching can no longer drop settings that belong to it.

### Fixed

- **Linked variables after agent and MCP calls.** Requests no longer fail with **linked variables could not be resolved** for linked secrets they do not use.
- **Client certificates for WebSocket and Socket.IO**, and SSE now follows the redirect and timeout settings.
- **Shortcuts on more keyboard layouts.** `AltGr` characters such as `\` and `€` no longer trigger shortcuts on Windows, and `Ctrl 1`–`9` switch tabs on AZERTY keyboards.
- **Fast gRPC streams no longer freeze the app.** Messages of a server stream reach the interface in small batches instead of one by one.
- **Message counts on long streams.** WebSocket, Socket.IO and SSE count every message that arrived, not only the latest 3,000 they keep, and say when older ones were dropped.
- About 25 smaller fixes in the sidebar, editors, themes, query parameters and the Collection Runner.

## [3.2.0] - 2026-11-23

### Added

- **Secret managers.** Link environment variables to HashiCorp Vault or OpenBao, 1Password, AWS Secrets Manager or Parameter Store, Google Secret Manager, Azure Key Vault, Bitwarden Secrets Manager, Doppler, Infisical, a command you choose (such as `pass`) or environment variables of the Kurlo process. Add providers under **Secret providers** in the Environments sidebar, then link a variable from its row: paste an AWS ARN, `op://` URI, Azure secret identifier or Vault URL, or pick a path with **Browse**. The environment file keeps only the reference; provider settings are shared through `workspace.yml`, while tokens and keys stay encrypted on each device. Kurlo fetches the value when a request is sent, caches it in memory and shows `[secret]` in responses, history, script logs, reports and everything an agent or `kurlo mcp` sees. Vault signs in with a token, AppRole, Kubernetes, OIDC, LDAP or userpass, and AWS providers can assume a role with an external ID and MFA. A provider from a cloned workspace is used only after you trust it on this device, and a command provider runs in the CLI only with `--allow-secret-commands`. When a value cannot be fetched, the request is not sent and the response lists each variable with the fix; the Collection Runner checks the selected requests before it starts. An environment can import every key of one secret as variables with **Add source**. `kurlo run` fetches linked values with the machine's own credentials, masks them in reports and exports and stops with exit code 2 naming any it could not get; **Export for CI…** saves the app's credentials as a `.env` file for it. Load tests, `await pm.vault.get("name")` and Postman-style `{{vault:name}}` work too, and Postman `{{vault:…}}` references are listed on import so you can link them.

- **Request file editor.** Open **File** to edit and save a request’s workspace YAML. Edit the name, URL, method or protocol from the address bar or directly in the same YAML draft. Complete YAML keys and values for the current section and authentication type, hover over underlined fields to read validation errors, and preview the save format with Beautify. Long lines wrap, sections fold, and Kurlo marks and protects the fields that identify the request. Typing and then removing a character in the URL leaves the saved YAML intact. Drafts stay with their request, and you can review external changes before saving. Kurlo remembers each request’s editor section locally and omits enabled flags on active key-value rows and empty row descriptions from generated YAML.

- **File bodies.** **Body → Binary** is now a drop zone: drop a file onto it or choose one. The chosen file shows its name, size and type, and the path stays editable and accepts `{{variables}}`. **Show in Finder** opens the file's folder, a missing file is marked **File not found** before you send, and **Use image/png** (or the detected type) adds a matching `Content-Type` header; without one Kurlo still sends `application/octet-stream`. A file inside the workspace folder is saved with a path relative to that folder, for **Binary** bodies and files in **Form data**, so the request works after a Git clone and in `kurlo run` and `kurlo mcp`. Files outside the workspace keep their absolute path, and Kurlo notes that the path only works on this computer. Client certificate and key fields in request and collection settings use the same path field, with **Choose file…** and a clear button.

- **Response viewer.** JSON, XML and HTML returned as `text/plain` or without a `Content-Type` are detected, formatted and highlighted, and so are `application/xml` responses. The format menu next to the response actions shows what Kurlo detected and lets you choose **JSON**, **XML**, **HTML** or **Text** for a request; a body that is not valid in the chosen format stays as text with a note. JSON detected this way can be filtered with JSONPath, and **Save to file** uses the matching extension. Fold JSON objects and arrays and XML or HTML elements from the line numbers, or everything below the top level with **Fold all**; search unfolds the block that holds a match, also in large responses. **Wrap lines** keeps long lines on one row with sideways scrolling and is remembered. Hover the status code to read what it means, and the size to see headers, body and the compressed size received. A **Cookies** tab lists the cookies the response sets, with domain, path, expiry and attributes.

- **Tab and text menus.** Right-click a request tab to close it, the other tabs, the tabs to its right or all tabs, or to duplicate the request, copy its URL or cURL, or show its file. Right-click selected text in a field to encode or decode it as a URI component or Base64, including URL-safe Base64.

### Changed

- **Collection documentation.** The exported HTML reference has a cleaner layout. The request address stays pinned while you scroll, and a **Code** panel beside the request details shows cURL, JavaScript (`fetch`) and Python (`requests`) snippets. Snippets include bearer token, OAuth 2.0 and API key authorization as variable placeholders. Requests list their authorization type and show parameter descriptions under each name. Saved examples open as a list with colored status codes, and each shows its request and response side by side. Long request documentation collapses behind **Show more**. The **Generate documentation** dialog now matches other Kurlo dialogs: the collection name and counts sit under the title, and each request shows its folder on the same line.
- **Request protocol.** You can change the protocol of a saved request that already has a URL. Kurlo keeps the request’s name, URL and identity. Stop an active request or disconnect its session first.

### Fixed

- **Response time.** Hovering the response time shows the timing breakdown again; the status bar clipped it.
- **Authentication.** Credential fields show when a secret is unavailable on this device. You can replace it or clear its reference.
- **Secret masking.** A secret that the API echoes back inside Basic authorization or as an escaped JSON string is shown as `[secret]` too, in the app, `kurlo run` reports and script logs.
- **Undefined variables.** A `{{variable}}` that nothing defines is underlined in red even when the workspace has no environment, collection or global variables yet.
- **Request tabs.** Tab titles stay readable when many tabs are open, untitled drafts are numbered (**New Request 2**), and a draft shows the unsaved dot only after you change it. Request panels load in the background after startup, so the first switch to a tab no longer shows an empty panel.
- **Narrow windows.** The Collection Runner keeps its result tiles on one line, History rows give the request path more room, and the empty response area scrolls instead of cutting off **Load response from file**.
- **Theme contrast.** Text stays readable in every theme on tinted badges, status chips, selected rows, error banners and in code, and accent buttons keep their label readable on hover in the dark themes. Catppuccin Latte syntax colours are darker, and method and syntax colours that fell below 4.5:1 in other themes are adjusted.
- **Field errors.** A field no longer jumps when an error appears under it or goes away, in AI request settings and the environment variable list.
- **Agent chats.** Switching between chats quickly no longer draws the lines of a chat on top of each other for a moment.
- **Smaller fixes.** The workspace README keeps your line breaks, secret commands are listed under **Secrets** in the command palette, the activity bar highlights one button at a time, **Default location** in Settings saves without a separate **Save** button, unsaved environments are marked in amber, and the sidebar shows the arrow pointer over collection names.

## [3.1.5] - 2026-11-20

### Added

- **GraphQL query builder.** Select nested fields from an imported or introspected schema, set arguments and bind typed variables. The field tree stays in sync with the query editor.
- **Script editor autocomplete.** Complete `pm.*` methods, variable keys and saved request names in request, folder and collection scripts. Method hints include signatures and examples.
- **Static collection documentation.** Choose **Build documentation** from a collection menu or run `kurlo docs build` to export a searchable, offline HTML reference. Include all requests or selected folders, inspect variable values, copy cURL templates and browse saved request and response examples together.
- **Request authentication in scripts.** Read the active auth type and parameters, including inherited auth, through `pm.request.auth` in pre-request and test scripts.
- **Postman v3 collection export.** Export a collection as a YAML folder for Postman Desktop with native HTTP, GraphQL and gRPC requests. Postman v2.1 JSON export remains available.

### Fixed

- **Request shortcuts.** On macOS, request buttons show the configured shortcut for the current action. Sending from a text or GraphQL editor preserves its contents, and open dialogs block background sends. In WebSocket and Socket.IO message editors, the shortcut connects first and sends messages once connected.
- **Socket.IO message controls.** The event name, acknowledgment and Send button stay together in narrow windows at larger UI scales.
- **GraphQL schema refresh.** Clearing the schema while introspection is running prevents the old result from reappearing.
- **k6 requests and data.** Load tests honor request variables and redirects, preserve encoded paths, query strings and repeated form fields, and keep large numeric IDs and variable defaults intact. Invalid data, JSON paths and extraction patterns surface before a run.
- **Load test editing and results.** Pending edits survive a switch between tests and can be retried after a failed save. Running tests lock their editors, and tests in different collections keep their own results and reports.
- **Manual script saves.** Ctrl+S (Cmd+S on macOS) saves the active folder or collection script.
- **HTTP body fonts.** Request and response bodies use the same monospace font and size.
- **Import recovery.** OpenAPI imports stop if you switch workspaces before the spec arrives. OpenAPI and Postman imports report save failures and keep the imported requests available to save again.
- **Git workspace secrets.** Opening and autosaving a workspace preserves the IDs of unchanged secret variables.

## [3.1.4] - 2026-11-17

### Added

- **Postman v3 collections.** Import a Native Git folder or a single `*.request.yaml` file. Kurlo reads HTTP, GraphQL, gRPC, WebSocket, Socket.IO, and MCP over HTTP, along with supported settings, examples, scripts, environments and globals. Unsupported requests are skipped and counted.
- **Move requests between folders.** Drag a saved request onto a folder in its collection, including empty and nested folders, or onto the collection header to return it to the root.
- **PFX/P12 client certificates.** Use PKCS#12 containers directly for mTLS, with a password and certificate chain, for HTTP and gRPC including reflection.
- **Performance dock.** Open it from the gauge in the status bar or with Cmd/Ctrl Alt P to see CPU, memory, uptime and Kurlo's processes, with two-minute charts. Drag its top edge to resize it; sampling stops while it is closed.

### Fixed

- **cURL paste keeps what the command sends.** `-T file`, `--oauth2-bearer`, `--digest`, `--ntlm`, `--aws-sigv4` and `--url-query` now carry the upload, auth and query over, and combined flags such as `-sSLo out.json` no longer turn the output file into the URL. Options Kurlo cannot import, such as `-H @file`, stop the paste with a message instead of being dropped silently.
- **YAML imports read multi-line collections.** OpenAPI, Bruno and Postman v3 files with `[...]` or `{...}` written over several lines are read in full instead of becoming a truncated string, and a file with several `---` documents is rejected with a message instead of being merged.
- **No false unsaved changes after renaming a collection.** In manual-save mode, untouched requests no longer turn dirty or ask to be saved after their collection is renamed.
- **Safer Git actions.** An autosave queued just before a checkout, pull, stash or discard no longer writes the previous branch's requests over the new ones, and Git actions in the app wait while `kurlo mcp` or another Kurlo process is writing the workspace.
- **Responses and chats stay where they belong.** A response opened from history or saved as an example while you switch requests stays on its own request, and restoring a deleted AI request, folder or collection brings its chat back.
- **Requests and connections always end.** A cancel the backend fails to confirm still stops the request, a WebSocket close the server never answers finishes after one second, and deleting a workspace closes its live WebSocket, SSE and Socket.IO sessions.
- **Lower memory use.** A server stream in gRPC keeps its latest 500 messages, interrupted compressed downloads release their decoder, AWS Signature v4 hashes a file body as it reads it, and OAuth 1.0 refuses bodies over 32 MB instead of loading them.
- **Fewer places secrets show.** `get_request` over MCP shows literal `Authorization`, `Proxy-Authorization`, `Cookie` and `X-API-Key` headers as `[secret]`, and `kurlo run` masks credential-like values from `--env-file` and `--var` in output, reports and logs.
- **Scripts behave the same everywhere.** A regular expression that backtracks without end times out after 2 seconds instead of hanging the app or CI, MCP runs return each `console.log` line once, and `$isoTimestamp` includes milliseconds in `kurlo run` and `kurlo mcp` as it does in the app.
- **Faster with large workspaces and responses.** Git diffs over 1,500 lines render only what is on screen, the JSONPath filter waits for a pause in typing, the sidebar filter is about four times faster on thousands of requests, and typing in long bodies, auth fields, variables and headers no longer redoes work across the whole request.
- **Steady scrolling in long lists.** The runner, mock routes, agent activity and history no longer swallow wheel scrolling, snap back or creep while rows are measured, including at the very end of the list.
- **Script editors fill the request panel.** Request, collection and folder script editors use the available height and resize with the response panel.
- **Cleanly truncated update notes.** Long release notes in Settings → About end on a complete line, with the full changelog linked below.

## [3.1.3] - 2026-11-16

### Added

- **Client certificates for gRPC.** A gRPC request's **Settings** tab now has **Client certificate (mTLS)**, the same as HTTP: certificate, optional key and passphrase, inherited from collection settings. It is used for the call and for reflection whenever the call goes over TLS, and `kurlo mcp` runs pick it up too.
- **Script output you cannot miss.** When a pre-request or post-response script throws, a red banner with the error appears above the response body, with **Open Scripts** to jump to the output, and the **Scripts** tab counts the errors. When the request could not be sent at all — a failing pre-request script or a network error — the script output is shown under the error instead of disappearing. `console.warn` and `console.error` lines are coloured, every `pm.sendRequest` call logs its method, URL, status and time or why it failed, a log past the 200-line limit says how many lines were left out, and a line over 600 characters or 8 lines folds behind **Show all**.
- **`{{variables}}` in every auth field.** Auth fields on requests and collections suggest variables as you type `{{` and underline undefined ones. A secret field holding only a variable, such as `{{token}}`, is shown as text instead of dots.
- **Preview request tabs.** Enable **Settings → General → Preview tabs** to browse requests in one temporary tab. Double-click the tab to keep it open; editing or running a request keeps its tab automatically. The setting is off by default, and your preview tab is restored after restarting Kurlo.

### Changed

- **Less JavaScript on the first load.** The code editor is no longer part of the start-up bundle — about 350 KB less JavaScript before the window is ready. Kurlo warms it in the background right after the first paint, so opening the Body or Scripts tab for the first time still does not wait.

### Fixed

- **`pm.sendRequest` works like Postman.** Headers given as `"Name: value"` strings are sent instead of dropped, disabled headers are skipped, `urlencoded`, `formdata` and `graphql` bodies are encoded instead of sent as JSON text, and `Content-Type` follows the body (`raw` with `language: "json"`, form modes, GraphQL), so servers no longer answer 415 Unsupported Media Type. A call that runs past the script timeout is now canceled at the cap instead of finishing first.
- **Scripts behave as written.** A `pm.test` in a pre-request script now shows in the Scripts panel and counts in the collection runner, `kurlo run` (and its JUnit report) and `kurlo mcp`, so a failing check fails the request instead of passing silently. `pm.request.body.update({ mode: "graphql", … })` writes the query and variables instead of clearing the body, editing one form field no longer drops the `Content-Type` of the others, `pm.globals.unset` during an HTTP or GraphQL request removes the variable for good, and a test name built from a secret is shown as `[secret]`.
- **gRPC requests inherit collection auth.** A gRPC request set to **Inherit auth** now uses the collection's or nearest folder's credentials instead of silently sending no auth, and **Inherit auth** is offered in the gRPC Auth tab.
- **Saves no longer lose or undo edits.** Collection settings are written when you close the tab or switch collections before the autosave delay; Reset defaults clears the JavaScript scripts too instead of writing them back on the next save; and an older queued save can no longer be written after a newer one and undo it.
- **Environment pages behave.** Editing a value on page 2 or later keeps you on that page with focus in the field, and an environment with exactly 100 variables shows one page and the right count.
- **Idle windows stop burning CPU.** The perched bird in empty panels, the mock-server, SSE, load-test, AI and saving indicators, and the About scene animated forever, so the window was redrawn every frame — about a fifth of a CPU core on macOS. They now move a few times and settle; loaders still animate while something is loading.
- **Imported names keep their slashes.** A Postman, Insomnia or `.http` request named `Billing / Invoices` no longer turns into a `Billing` folder with an `Invoices` request after import or the next start-up.
- **`kurlo run` fixes.** Flags work before or after the workspace folder, and a second folder argument is rejected instead of silently ignored. When two workspaces both have an environment named `CI`, each collection uses its own (so do `kurlo openapi check` and MCP runs; `--export-environment` asks for a single workspace). `--export-globals` includes values scripts set, data, env and globals files saved with a UTF-8 BOM read correctly, `--verbose` prints script `console.log` output (also as `logs` in the JSON report), and secrets in the result URL and in headers repeated by test errors or logs are shown as `[secret]`.
- **`kurlo mcp` fixes.** Combined curl flags such as `-sSL` or `-fsSL` import instead of failing with “unsupported curl option”, a secret request header echoed in a response is masked, and `kurlo mcp install` rejects an `--env` the workspace does not have instead of writing a config that fails on every call.

## [3.1.2] - 2026-11-15

### Fixed

- **No Documents permission prompt after updating to 3.1.1 on macOS.** The new file watcher also watched every folder above the workspace, so with a workspace in Documents macOS asked again for access to the whole Documents folder at start-up. Kurlo now watches only the workspace folder itself; a renamed or deleted workspace folder is still noticed by the regular check.

## [3.1.1] - 2026-11-15

### Added

- **Drop files to import.** Dropping a `.http`, `.rest`, Postman, Insomnia, OpenAPI or HAR file anywhere in the Kurlo window imports it; Kurlo tells the format from the file. Before, a dropped file replaced the whole window with its raw text.
- **JetBrains HTTP Client scripts run.** The script sandbox understands the JetBrains `client`, `request` and `response` objects (`client.global.set`, `client.test`, `client.assert`, `request.variables`, `response.body`, `response.status` and the rest), so scripts imported from `.http` files keep working without rewriting.

### Changed

- **One loader everywhere.** Every place that waits — the response panel, gRPC and MCP calls, diffs, history, cookies, examples, the mock server, model lists, settings checks and buttons such as Cancel — now shows the flying Kurlo bird instead of spinners and *Loading…* captions. Screen readers still hear what is loading.
- **Claude Code models stay current.** Kurlo reads the available models, default model and supported effort levels from your installed Claude Code CLI instead of a fixed list. The last successful list is kept for temporary connection failures, and existing chats keep their selected model.
- **Saving an edit writes only what changed.** From the first edit after opening a workspace, Kurlo sends just the edited requests and the rest of the small workspace state, and rewrites only their files instead of the whole workspace. In a workspace with 1,300 requests one autosave goes from about 280 ms to about 20 ms and from 5 MB to under 20 KB over the bridge, so switching tabs or opening examples right after typing no longer waits. Adding, removing, renaming, reordering or moving requests, editing collections or examples, and any file changed outside Kurlo still go through the full save.
- **Large workspaces open and save faster.** Kurlo no longer reads every response example when a workspace opens: the request list needs only how many examples each request has, and the examples themselves are read in the background right after. In a workspace with 1,300 requests opening goes from about 430 ms to about 190 ms. The full save, now used only for structural changes, decodes the workspace once, rebuilds files only for what changed and walks the folder one time fewer, about 170 ms instead of 290 ms. Typing in a request no longer rebuilds the sidebar unless a name, method, folder or other visible part of a row changes.
- **Git status after a save checks only the saved files.** After an autosave Kurlo asks Git about the files it just wrote instead of refreshing the whole status and the branch list, so the Git panel stays current without running half a dozen Git commands per edit.
- **File changes are noticed through the system.** Kurlo watches the workspace folder with FSEvents on macOS, `ReadDirectoryChangesW` on Windows and inotify on Linux instead of scanning it every second, so a large idle workspace no longer costs CPU. Changes from Git, editors and agents still show up within a second; the scan every second remains as a fallback where native watching is unavailable, plus a check every 15 seconds.

### Fixed

- **Edits save on the first launch.** On a new installation Kurlo treated the not-yet-created workspace folder as a workspace it had failed to read, so it refused every save and showed *changes could not be saved*. Nothing reached the disk and the work was lost on restart. An empty profile now counts as a fresh start; a workspace that exists but cannot be read is still protected from being overwritten.
- **`.http` import keeps scripts out of requests.** A pre-request script (`< {% … %}`) above the request line no longer makes the importer skip that request, and response handlers (`> {% … %}`) no longer end up in the body. Both are imported as the request's scripts. XML bodies that start with `<` are no longer mistaken for file references.
- **Import dialog shows `.http` and `.rest` files on Linux.** Import now opens the system file dialog filtered to the chosen format, so the GTK dialog lists `.http`, `.rest` and `.har` files instead of hiding them.
- **Compact release notes in About.** Long update notes show a preview of about ten lines with a link to the full website changelog, keeping Settings easy to scroll.
- **Mock server with thousands of examples.** The mock server no longer pulls every saved response into the editor: the route list reads only methods, paths and statuses, and the server reads the responses from disk when it starts. The list draws only the rows on screen, so it opens quickly, scrolls without blank gaps and the sidebar slides smoothly beside it. Hiding or showing the sidebar keeps the route at the top of the list in place even when long warnings rewrap to the new width.
- **The sidebar hides and shows at once.** Toggling the sidebar no longer restyles the whole window: in workspaces with hundreds of requests the slide starts without a pause, and the hidden sidebar keeps only the rows on screen until it comes back.
- **Large workspaces stay responsive.** Saving a request no longer re-encodes or resends examples that are already on disk, and the request list is kept as plain data, so typing, saving and switching requests do not stall in workspaces with hundreds of requests and thousands of examples.
- **Long lists scroll the same way everywhere.** The collection runner drops its page buttons: requests and results are continuous lists that draw only the rows on screen, like the sidebar and the mock server. Agent activity shows the newest 100 calls and loads older ones as you scroll, so the whole log is reachable; its search, client filter and seven-day summary cover every stored call, not only the loaded ones.
- **Chats and Git history load more as you scroll.** A long agent chat loads earlier messages when you scroll up, without the *Load earlier messages* button, and fills a short first page up to the window by itself; the conversation can be focused with `Tab` and scrolled with the keyboard. Git history loads older commits 100 at a time, like agent activity.
- **Links without underlines.** Links, such as the example names in the mock server, change colour on hover instead of being underlined, like the rest of the app.
- **No macOS suggestions in text fields.** Filters, search boxes and other fields no longer show autocorrect, autocomplete or capitalisation pop-ups while you type.
- **Settings open at once.** Settings and search are prepared in the background after start-up, so the first open no longer waits.
- **Saving a response as an example stays on its request.** If you opened another request while the saved examples were still loading, the response could be added to the newly opened request. Kurlo now leaves the example out and says so, and examples that finish loading after the workspace was reloaded are ignored instead of replacing the fresh ones.
- **Editing a request with large examples stays light.** Changing the URL or body of a request no longer sends its unchanged examples to the backend on every save.
- **Less memory after deleting requests.** Deleting a request, folder or collection, or discarding a draft, also frees the previous responses kept for comparison, and the backend no longer keeps a copy of every file it has written.
- **Git paths with spaces.** Files whose path contains spaces or other characters Git quotes now show without quotes in the Git panel, so their diffs open and Kurlo recognises its own files among them.
- **Straight selection edge in editors.** Selecting several lines in a request body, response or script no longer highlights the indent before the text on every line after the first, so the selection starts at the same column on every line.

## [3.1.0] - 2026-11-13

### Added

- **OpenAPI sync.** Keep a collection in step with its OpenAPI spec, from a URL or a file in the repository, with no limit on how often you sync. **Import from URL** has **Keep in sync with this URL** ticked by default, and any collection can be connected from its **•••** menu (**OpenAPI sync…**) or the new **OpenAPI** tab of its settings. **Check now** shows the changes for review: new endpoints (added to the folder of their first tag), changed ones, conflicts and endpoints removed from the spec. The merge is three-way against the spec of the last sync: a field only the spec changed is updated, a field only you changed is kept, and a field you both changed is a conflict where you choose **Keep mine** or **Use spec**. Parameters and headers merge row by row and keep your own rows and `{{variables}}`, an operation moved to a new path under the same `operationId` stays the same request, and scripts, tests, assertions, settings and your own examples are never touched. Removed endpoints are only deleted when you tick them, and new endpoints you leave out are not offered again. The app checks every 15 minutes by default while it is open, with `If-None-Match`, marks the collection in the sidebar when the spec changed and lets you skip a version. The spec of the last sync is saved as `openapi/spec.json` next to `collection.yml`, and each linked request stores its operation as `openapi: GET /path`, so a team shares the same base through Git.
- **`kurlo openapi check`.** Compares a synced collection's spec at its source, or a file given with `--spec`, with the last applied sync and lists operations that are new, changed, moved or removed. It exits with `1` when the spec has drifted, so CI can flag it, and `--reporter json` prints a report. `kurlo mcp` has the same check as the `check_openapi_sync` tool.
- **Request variables.** A new **Vars** tab on every request holds variables for that request only, as in Bruno. **Pre Request** variables are set before the send and win over environment, collection and global values; a value can build on other variables, such as `{{tenant}}-eu`. **Post Response** variables take a JavaScript expression over `res` — `res.body.token`, `res('data.items[0].id')`, `res.status`, `res.getHeader('x-request-id')` — and store the result for later requests, before the post-response script and tests run. They work in the app, the collection runner, `kurlo run` and `kurlo mcp`, and are saved in the request file as `vars` and `postResponseVars`. Bruno imports bring request and folder variables, Insomnia folder environments become request variables, OpenCollection exports write them back in Bruno's format, and Postman exports run Pre Request variables as `pm.variables.set` lines.
- **JWT Bearer auth.** A new auth type signs a JSON Web Token on every send from a secret (`HS256`–`HS512`) or a PEM private key (`RS`, `PS` and `ES` algorithms). Write the claims as JSON with `{{variables}}`, set **Expires in** to add `iat` and `exp`, and send the token in the `Authorization` header with your own prefix or as a query parameter. **Preview token** shows the header and claims of a token signed with the current settings. Works for HTTP, GraphQL, SSE, WebSocket, Socket.IO and gRPC requests, in collection and folder defaults, in `kurlo run` and `kurlo mcp`, and imports from and exports to Postman. The secret and the private key are kept out of workspace files like other auth secrets.
- **Assertions.** Check a response without code in **Scripts → Assertions**: pick a target (`status`, `responseTime`, `size`, `header.<Name>`, `body` or a JSON path such as `body.items[0].id`), a check (equals, greater or less than, one of, contains, matches regex, exists, type, length) and the expected value, with `{{variables}}`. Results appear next to the tests with the reason a check failed, and count in the collection runner, `kurlo run`, its JUnit report and `kurlo mcp`. They are saved in the request file as `assertions`, can be written by agents through `save_request`, and export to Postman as `pm.test` code that imports back as assertions.
- **Undo deletes.** Deleting a request, folder, collection or environment shows a message with **Undo**, and the last 20 deletions of a workspace stay in a **Recently deleted** list (the trash button in the Collections or Environments header) until you quit Kurlo. Restoring puts items back in place with their order, folders, folder defaults, child environments and collection pins.
- **Environment colors.** Give an environment a color from its **•••** menu: red, amber, green, blue or gray. The environment switcher in the title bar is tinted while that environment is in use, and the color marks it in the environment list, the switcher menu, the Matrix view, Agent mode, load tests and the environment pickers. The color is saved in the environment file, follows manual saving like any other change, and is listed by `kurlo mcp`.
- **Reorder requests by dragging.** Drag a request above or below another request in the same collection or folder. A line shows where it will land, and the order is saved in `collection.yml` and restored on restart. Clear the sidebar search to enable dragging.
- **Autosave delay.** With autosave on, the number next to **Settings → General → Saving** sets how long Kurlo waits after your last edit before saving, from 100 to 30,000 ms (1,200 by default). It applies to requests, collection and folder settings, load tests, environments and global variables, and is included in an all-data export.
- **Import from URL without certificate checks.** The **Import from URL** dialog has a **Skip TLS certificate check** box for specs served with a self-signed, internal or expired certificate. It applies to that one import only and is off each time the dialog opens. When a certificate is rejected, the error suggests the box.
- **Show a request or collection on disk.** The request and collection menus have **Show in Finder** on macOS, **Show in Explorer** on Windows and **Show in file manager** on Linux, with the request's YAML file or the collection's folder selected.
- **Edit menu in text fields.** Right-click a text field or a code editor for Cut, Copy, Paste and Select all. Read-only editors offer Copy and Select all, and the menu works with the arrow keys and Escape.
- **Kurlo docs in search.** The search palette opens with **Kurlo documentation** at the top, and when you type, its last row searches the Kurlo docs for your text in your browser.

### Performance

Large workspaces — such as an OpenAPI import of 500 requests with 3,400 examples, or 1,300 requests — got faster at every step:

- **Opening.** Kurlo reads the workspace once instead of twice, starts reading while the window is still loading, reads example files in parallel and loads a request's examples only when you open it, start the mock server or export. The sidebar is filled about 0.5 s after launch, and the editor receives 1 MB instead of 10 MB.
- **Saving.** Every save sends about a tenth as much data, skips files whose content is already known and opens about a fifth as many files.
- **Quitting and closing tabs.** Nothing is written on quit when nothing changed: browsing requests, switching tabs and opening examples do not count as changes. A closed tab disappears at once while its last edit is saved in the background. Quitting a 1,300-request workspace takes about 0.3 s on macOS instead of 1–7 s, and no longer several seconds on Windows.
- **Idle.** While the window is minimised, Kurlo stops checking the workspace folder for outside changes and checks once when you come back.
- **Sidebar scrolling.** Rows are painted together instead of as separate layers, so a fast fling on macOS no longer leaves blank patches in collections, history, environments or Starred. The visible rows are drawn first and the rest of the list, up to about 600 rows, is filled in while you are not scrolling. Row rendering no longer rebuilds the collection tree, groups are reused until their data changes, and wheel and trackpad scrolling is left to the system again, with native momentum.
- **Git panel.** The Changes and History lists keep rows ready on both sides and draw the visible rows first after a jump, so the gap lasts about one frame with 4,000 or 15,000 files. Older commits load on their own before you reach the end of History, replacing the **Load more** button; a failed load offers **Retry** at the end of the list.

### Changed

- **Portable app for Windows.** The standalone Windows program is published as `kurlo-<version>-windows-amd64-portable.exe` and `kurlo-<version>-windows-arm64-portable.exe` instead of `kurlo-windows-amd64.exe`, and the download page lists it as **Portable app** next to the installer and the MSIX package. It runs from any folder without installing and updates itself. Installed copies keep updating as before.
- **OpenAPI servers import like Bruno.** Every request URL starts with `{{baseUrl}}`. Servers declared on the document become the collection variable `baseUrl`; servers declared on a path or operation go into that request's **Vars** tab. Alternatives such as Sandbox are kept as switched-off `baseUrl` rows labelled with the server's description: tick one and untick the other to switch. Imports from a URL resolve relative servers against the spec URL. The app and the MCP importer use the same rules.
- **Imported collections start collapsed**, with all their folders, instead of expanding the sidebar. Your later expand and collapse choices are remembered.
- **New requests start as drafts with manual saving.** **Add request** in a collection or folder menu, and **New request** on the overview, open a draft instead of writing a file. The draft already uses the collection's and folder's headers, auth, scripts and variables, and **Save** puts it into that collection or folder without asking where. With autosave on, new requests are still saved straight away. Untouched request and load-test drafts close without asking.
- **Starred requests are personal.** Stars are kept in your local workspace data instead of the request files, so they no longer show up in Git or for your team. Stars saved in request files by earlier versions are picked up once, and the old field is dropped the next time each file is saved. The Starred group shows up to ten requests and scrolls within that space, and remembers whether it is collapsed.
- **Search moved to the status bar.** Open it from **Search** at the bottom right of the window or with `Cmd/Ctrl K`, leaving more room for request tabs in the title bar.
- **More room in the tab row.** Close buttons appear on hover or keyboard focus, including on the active tab, leaving more space for names and more tabs. Tabs stay in place when the button appears, and unsaved indicators remain visible. On Windows and Linux the title bar always keeps an empty space after the tabs to drag the window by; the tabs scroll instead of filling it.
- **Code snippet is next to Send** in the URL row, with duplicate title bar and status bar buttons removed.
- **Panels fold in and out.** The sidebar, Agent mode's **Chat details** and **Code snippet** open and close smoothly while the main area follows, and their contents keep their width. On macOS the workspace switcher moves to the title bar once the sidebar has closed. The motion is off when the system asks for reduced motion.
- **Sidebar context menus open right under their row**, starting at its **•••** button, for requests, Starred, collections, folders, load tests and history. They open above the row near the bottom of the window, and close when their row scrolls out of the list.

### Fixed

- **A save can no longer wipe a workspace folder.** Kurlo refuses to save when the save would remove every workspace in the folder that still holds collections, requests or environments, and when the workspace could not be read at startup, so a window that came up empty can no longer write that empty state over your files. Importing a full data backup still replaces everything.
- **One broken workspace no longer locks the others.** A missing `workspace.yml` now locks only its own workspace, and a missing `collection.yml` marks only that collection as unreadable. When a workspace is locked, its overview says why, names the file and offers **Edit YAML** and **Show all issues**.
- **Multi-line values that start with a line break load after a restart.** A description or note beginning with a line break, a space or a tab (common in OpenAPI specs) was saved in a form the YAML reader could not read back, so the request failed to load and its examples were missing. Such values are now saved in quotes. Files already written this way can be fixed in **Edit YAML** by changing `|4-` to `|-`.
- **Concurrent saves no longer report a missing file by mistake.** Validation waits for any write in progress before checking workspace metadata.
- **OpenAPI import reads generator-written YAML.** Specs from Jackson, springdoc and similar generators failed with *Expected an OpenAPI/Swagger document with paths* or lost operations. Kurlo now reads lists at the same indent as their key, quoted strings over several lines, nested blocks in list items, one-line nested lists, escapes such as `\n` and `A`, `#` and blank lines inside `|` and `>` blocks, and numbers in exponent form.
- **Opening a request no longer marks it as changed.** Requests with path variables such as `:accountNumber`, which OpenAPI imports create for most endpoints, showed the unsaved dot as soon as they were opened.
- **Send errors show right away.** When a request could not be sent, for example because of a TLS certificate error, the error stayed greyed out with **Cancel** showing until the history entry was saved.
- **Long URLs stay on one line.** The URL bar no longer grows downwards while it has focus. The text scrolls sideways as you type, with a sideways swipe and with the mouse wheel, and returns to the start when you leave the field.
- **Sidebar rows stop looking selected after dragging.** Hover backgrounds, drag handles and buttons no longer stay on unrelated rows after moving requests.
- **Compact environment selector in load tests.** The button keeps a fixed width; long names end in an ellipsis, and the menu shows the full name.
- On Windows, **Settings → Support → Open log folder** opens the folder again.
- The **All open tabs** button at the end of the tab row opens its list again.
- On macOS, the workspace switcher icons no longer shift by a pixel when you move between sidebar screens.

## [3.0.4] - 2026-11-12

### Added

- **Filter JSON responses.** The funnel next to search filters a JSON body with JSONPath, such as `$.items[?(@.status == 'paid')].id`, or a jq-style path such as `.items[].id`. Search, Copy and paging work on the filtered result, and a mistake in the expression is pointed out instead of hiding the body.
- **Saved WebSocket and Socket.IO messages.** **Saved** in the Message tab keeps messages you send often with the request, so they are shared through Git. Click one to put it back in the editor or send it straight away; a Socket.IO message keeps its event, arguments and ack. A request keeps up to 100 saved messages of up to 256 KB each, and a search field appears once there are more than eight.
- **Import a .env file.** **Import .env** in an environment's **•••** menu copies `KEY=value` lines into the environment, with `export` prefixes, `#` comments and quoted values understood. The file picker shows hidden files, so `.env` and `.env.local` can be picked.
- **Fable 5.2 for Claude Code.** The Claude Code model menu lists Fable 5.2 next to Fable 5.1, Opus 5.5, Sonnet 5.5 and Haiku 5.5. Like Fable 5.1, it may need usage credits on your Claude plan.
- Ten new themes: GitHub Light, GitHub Dark Dimmed, JetBrains Light, JetBrains Dark, One Dark, Tokyo Night, Everforest, Flexoki Paper, High Contrast Light and High Contrast Dark.

### Removed

- Light Monochrome, Light Pastel, Dark Monochrome, Dark Pastel, Catppuccin Frappé and Catppuccin Macchiato. A saved choice moves to Light, Flexoki Paper, Dark, Everforest or Catppuccin Mocha.

### Changed

- **Supported macOS is now 15 Sequoia or later.** Kurlo is built and tested on the WebKit that macOS 15 ships with. It still starts on macOS 12–14, but those versions are no longer tested and parts of the app may look wrong there. Windows and Linux are unchanged.
- Environments open one at a time by default; the **Matrix** view stays one click away and is remembered once chosen. The Matrix shows the environment in use and up to four more, with an **Environments** picker to choose the columns, keeps variable names on the left while scrolling sideways, and stays smooth with hundreds of variables across dozens of environments.
- Cookies open as a sidebar section like environments instead of a window over the app. The sidebar lists **Browser sync** and the jar's domains, each domain gets a page with a summary, and a cookie's **Expires** uses Kurlo's own date and time picker with quick choices such as **In 1 hour**.
- Workspace **Notes** became a **README**: it shows as rendered Markdown with an **Edit** button and is kept as `README.md` in the workspace folder, so Git hosts show it and edits made outside Kurlo appear in the app. Notes saved in `workspace.yml` by earlier versions move into `README.md` on the next save.
- Clearer workspace and collection overviews: click the name to rename it in place, the main actions sit in the header with the rest in a **•••** menu, and collection settings list what each default applies to every request. Collection documentation shows as rendered Markdown with an **Edit** button.
- Environments, the Matrix, global variables, collection and folder settings and the workspace README save and revert with the same buttons as a request: a round-arrow **Revert** and a **Save** that turns into **Saved** when nothing is left to save.
- Themes: Catppuccin, Nord and VS Code keep secondary text and status colours readable on every panel, highlights use the same tint in every theme, and the Cancel and Stop buttons are tinted red. Dialogs dim the window behind them without blurring it.
- On macOS, the title area is one band across the whole window, and the workspace switcher sits in it at the sidebar's right edge, giving request tabs more room.
- Markdown previews show a short note instead of rendering text over 256 KB, so a huge document no longer freezes the screen.

### Fixed

- **Manual save now covers environments, global variables and the workspace README.** Renaming an environment, changing **Inherits from** or editing a README used to be saved at once, and other changes to the workspace saved unsaved environment edits with them. They now wait for **Save**, **Revert** discards them, and quitting asks about them.
- **Unchecked requests in the Collection Runner are no longer sent** when the runner is opened from the activity rail.
- **Network errors mask environment secrets**, including URL-encoded values, before they reach history or script results.
- In the environment **Matrix**, **×** on a value set in only one environment deleted the whole variable without asking. It now shows only when another environment also sets the variable; the bin deletes it and asks first.
- Typing into a **Not set** cell of the **Matrix** keeps every character; before, only the first one stayed.
- A long environment, collection or request name no longer pushes the top bar and editor off screen: names are limited to 100 characters and cut short with **…**.
- When the Claude Code CLI signs out after it was connected, Settings → AI shows **Signed out** with a **Sign in** button instead of a **Reconnect** that did nothing.
- A Socket.IO event sent with an empty message goes out without arguments instead of with one empty string, so server handlers that take only an ack callback receive it first.
- Long names in the GraphQL **Explore** field list and on the AI request connection button are cut with an ellipsis instead of running under the buttons next to them.
- Background MCP, gRPC and HTTP results stay with their own request tab instead of replacing the response you are looking at, and a GET first detected as SSE in the background opens with its own request settings.
- Redirect limits count followed redirects correctly, timeouts and cancellation keep the received status and partial body, and proxy DNS errors name the proxy.
- Postman scripts can read `pm.response.body` as a string, alongside `pm.response.text()`.
- NTLM handshake requests appear in the sent-request trace and pass cookies between authentication steps.
- Saving examples no longer touches unrelated files, and a failed read of workspace metadata stops a save before any file changes.
- The cookie editor no longer shows the internal `{{kurloSecret:…}}` reference for a cookie whose value lives on another computer.
- Agent chat messages scroll all the way to the message box.
- File headers in a Git diff no longer pile up at the top while you scroll.
- Lists scroll when the pointer is over a row label, and the environment pin picker follows window and panel size changes.
- The YAML schema published at kurlo.dev describes load test files and environments pinned to a collection.

## [3.0.3] - 2026-11-10

### Changed

- **Pinning environments to a collection uses a search picker.** The collection **Overview** listed every environment in the workspace with a checkbox, which ran to dozens of rows in a large workspace. It now lists only the pinned environments, with **Set as default** and a button to unpin each one, and **Pin an environment…** opens a list with search and each environment's variable count. The list keeps its own scroll and opens above the field only when there is no room below.

- **The environment switcher scrolls and searches.** With many environments the switcher in the title bar grew past the window with no way to reach the rest. It now keeps its height, scrolls its list with **Manage environments** always at the bottom, and shows a search field once a workspace has more than eight environments; Enter picks the first match. **Inherits from**, the load test **Environment** and the agent's environment picker get the same search, and every dropdown list is capped at a compact height instead of filling the window.
- **Scroll areas no longer bounce.** Dropdown lists, the environment switcher and the test results panel stopped rubber-banding past their edges, like the rest of the app.

### Fixed

- **Undoing an edit clears the unsaved mark on a new request.** A request created with **New request** in a collection's settings stayed marked as changed after an edit was undone, for example after typing a space in the URL and deleting it, because its saved copy had no draft flag while the open request had one set to false.

## [3.0.2] - 2026-11-10

### Fixed

- **Exports without secrets cover auth, settings and examples.** OpenCollection and Insomnia remove API keys even when the key has a custom name. Postman and Insomnia remove client-key passwords and credentials in proxy URLs, and Postman cleans the original requests stored in examples. The export prompt detects secrets in settings and examples too.
- **The agent checks the address it actually sends to.** Request and session variable overrides are included when checking whether a call needs approval for another host.
- **Collection variables stay in their collection in the CLI and MCP.** Requests use their own collection's defaults instead of an identically named variable from another collection.
- **Collection runs keep their original environment.** Switching environments while a run is in progress does not redirect later requests or move script updates into another environment. gRPC requests keep their script updates in the environment they started with too.
- **gRPC scripts follow the same pre-request and test lifecycle as HTTP.** `pm.execution.skipRequest()` prevents the RPC, and test scripts see collection variables changed by the pre-request script.
- **SSE decodes compressed responses with an explicit Accept-Encoding header.** A manually configured `Accept-Encoding: gzip` no longer causes events to disappear.
- **Duplicating a request keeps pending edits in the original.** Duplicating before autosave finishes no longer leaves the source request with its old contents.
- **k6 exports support templates in header and form-field names.** Templates in header names, API-key header names and URL-encoded field names produce valid JavaScript and resolve when the test runs.
- **A long environment list scrolls.** With many environments the sidebar rows were squeezed, their dots and labels clipped and the last environments out of reach. Rows now keep their height, the list scrolls, and it stays drawn after resizing the window or switching sidebar tabs.
- **Select all in a response selects only the body.** Cmd/Ctrl+A anywhere in the response panel selects the response body instead of the whole window, and dragging a selection up from the body no longer takes in a warning above it, such as the one about the Auth tab replacing a header.
- **The agent creates environments with their variables in one batch.** `create_environment` in `apply_changes` accepted variables only under the file's `values` field and did not say so, so the agent fell back to one `set_variable` call per value. It now also takes `variables`, and either a list of `{key, value}` rows or an object of `key: value` pairs; numbers are stored as text, rows are enabled by default, and rows marked as secret are refused because secrets are added in the app.

## [3.0.1] - 2026-11-09

### Added

- **Environments pinned to a collection.** Under **Environments** on a collection's **Overview**, tick the environments that belong to it and pick a default. While a request from that collection is open, the environment switcher lists only those, with the rest of the workspace under a collapsed **Other environments**. Opening the collection selects its default environment unless the active one is already pinned, and moving on to a collection without pins or a new request switches back to the environment you had before, so a request is not sent with another service's variables by accident. Pins are stored as `environmentIds` and `defaultEnvironmentId` in `collection.yml`; deleting an environment unpins it everywhere. Collections without pins list every environment, as before.

## [3.0.0] - 2026-11-07

### Added

- **Agent mode.** Kurlo 3.0 adds a mode for working with an agent inside the app. Pick the Kurlo agent on your own model (OpenRouter, an API key, Ollama or LM Studio), or connect Claude Code or Codex with their own accounts, and ask in plain words: the agent runs requests and collections, explains failures, writes requests and tests and imports specs. It asks before every change and every call other than `GET`, `HEAD` or `OPTIONS`, can follow a plan you approve, work on its own Git branch and use your MCP servers; secrets reach the API while the model sees `[secret]`. Chats stay on this computer, and **Activity** lists every tool call with a way to restore the files it changed. See the [agent guide](https://kurlo.dev/docs/guides/agent/).

- **Kurlo tools in AI requests.** **Kurlo tools** in an AI request's **Tools** tab gives the model Kurlo's own tools for the workspace through the same bridge as the agent, without a network server: it can list and read requests and environments, run saved requests and send one-off `GET` calls in the active environment. Calls that change data or the workspace files are declined, since an AI request has no one to approve them. `kurlo mcp` runs such requests the same way. With **Kurlo connection**, **Settings → Connection** picks any connection from **Settings → AI** instead of the default; the request file stores only its id.

- **Create PR from the Git screen.** When the current branch is pushed and has nothing left to push, **Create PR** next to **Push** opens the page that starts a pull request on GitHub, or a merge request on GitLab and Bitbucket, against the remote's default branch.

- **AI connections.** **Settings → AI** keeps the models Kurlo's own AI features use: sign in with OpenRouter (Kurlo opens the browser and receives the key on a one-time loopback callback), add an Anthropic, OpenAI or OpenAI-compatible key, or pick a local Ollama or LM Studio model that Kurlo finds on this machine. OpenRouter returns through kurlo.dev, so its approval page names Kurlo instead of a localhost port. **Test** checks the key and lists the provider's models in a searchable picker, marking those recommended for tool use and those without tool support. An AI request can use the default connection and its model by choosing **Kurlo connection** as its provider; changing the default in Settings updates open requests at once. Keys are encrypted with the profile key from the system keychain, are never written to workspace YAML and never reach the interface; only a hint such as `sk-ant-…XYZ` is shown, and a key a provider repeats in an error is masked. Up to ten connections are kept. Other AI request providers keep their own URL and key.

- **Environment inheritance.** An environment can inherit from another: every variable it does not set comes from its parent, then from the parent's parent. The environment page lists the inherited variables with an **Override** button, the matrix shows inherited values in grey with the environment they come from, and the sidebar names the parent. Requests, scripts, the runner, load tests, `kurlo run` and `kurlo mcp` resolve variables the same way; scripts write to the environment in use, never to its parent. An environment under a protected one is protected too. The parent is stored as `parentId` in the environment file, so existing workspaces need no migration.

- **Folder defaults.** A folder's **Settings** (in its `...` menu) set headers, auth, a pre-request script and tests for every request inside it, subfolders included. Headers layer collection → outer folder → inner folder → request; a request set to **Inherit auth** takes the nearest folder's auth, and a folder can switch auth off for its requests; folder scripts run between the collection's and the request's. Renaming a folder keeps its settings, refreshed OAuth 2.0 tokens are saved to the folder that supplies them, and the CLI, runner, load tests and `kurlo mcp` apply the same layers. Postman and Bruno/OpenCollection folder auth and scripts now import as folder defaults instead of being copied into every request, and export back to the folder. Stored as `folderDefaults` in `collection.yml`, with secrets kept out of the YAML.

- **NTLM sign-in.** HTTP requests can use NTLMv2 auth.

- **Suggestions while you type.** The URL field offers the rest of a URL you have sent or saved in the workspace, newest history first, and typing the start of a request's name offers that request's URL. A JSON body offers the next key from the request's saved examples, including those an OpenAPI import created, following the nested object you are in and skipping keys already there. The suggestion shows in faded text; `Tab` accepts it and `Escape` hides it.

- **Rename environments from their names.** Edit the environment name directly in the editor, or double-click it in the sidebar. **Rename** focuses the name field; Enter or leaving the field saves, and Escape cancels.

- **Zoom in Settings.** **Settings → Appearance** (renamed from Theme) has a **Zoom** row with −, + and **Reset** that steps the interface from 80% to 150% and lists the zoom shortcuts. The size is stored on this device. Windows and Linux have no View menu, so this was only reachable from the keyboard there.

### Changed

- **Settings, one layout for every page.** The Settings window is wider, and each page has a title and a line on what it covers, with settings grouped in boxes: name and description on the left, the control on the right. General shows every setting at once instead of folded cards (Saving is a switch and On launch is a list), Proxy shows the server and sign-in fields only when the proxy is **On**, Shortcuts, Support and About use the same rows, and the AI page puts **Your agents** first: the Codex row shows its state, account, model (saved as soon as you pick it) and plan limits as bars, with the executable path folded below.

- **Cookie jar redesign.** The Cookies window now matches Settings: domains in a filterable list on the left, the selected domain's cookies in a table with value, path, expiry and flags, and expired cookies struck through. Clicking a row opens an editor below the table with **Fields** (name, value, path, expires, SameSite, HttpOnly, Secure, include subdomains) and **Raw** for pasting a `Set-Cookie` string; `Cmd/Ctrl Enter` saves. Domains holding a cookie without a value are marked. Opening the window no longer adds the open request's domain as an empty entry; an empty jar offers to add a cookie for it instead. The **Sync** tab is laid out as Settings cards with a switch to turn sync on, and the manual pairing code stays hidden until **Show code**.

- **Linux window without the system title bar.** On Linux Kurlo draws its own title bar like on Windows: the top bar drags the window, a double click maximizes it, and minimize, maximize and close sit on the right. The GTK title bar and the Kurlo / View menu bar are gone, so the app gains two rows of space. The window still resizes from its edges, `Ctrl Q` quits, and zoom is in **Settings → Appearance** and on `Ctrl =`, `Ctrl -` and `Ctrl 0`.

### Fixed

- **The AI prompt field shows no scroll bars for short text.** In a short request panel the **Prompt** field kept a minimum height larger than the panel, so even one line showed vertical and horizontal scroll bars; it now shrinks to the space left and scrolls only when the text does not fit.

- **A clear message when an AI request's saved key is missing.** When the key typed into the Auth tab is not on this computer, the model list said the API key came from an internal `kurloSecret:request.…` reference; it now says the key saved in the Auth tab is not on this computer and asks to enter it again.

- **Open Settings → AI goes to the connections and models.** **Open Settings → AI** in an AI request's model box, and the connection in the request bar, open Settings → AI on **Kurlo agent**, where the connections and their models are, instead of on **Your agents**.

- **Close tab closes the Mock tab.** `Cmd+W` (`Ctrl+W` on Windows and Linux) now closes the Mock server tab like the other tabs.

- **URL-encoded bodies keep the order of their fields.** A `application/x-www-form-urlencoded` body was sent with its fields sorted by name; it now follows the order of the form, as Postman and curl do, which matters for signed bodies.

- **No crash right after the first request is sent.** The response panel could restart its waiting timer in a loop when a request started, which sometimes ended in the fatal error screen.

- **Inherited secrets stay secret after scripts change them.** An override written to a child environment keeps the variable's secret flag and description, so its value stays masked and outside the workspace YAML.

- **OAuth results stay with their request.** Getting or refreshing a token while switching tabs updates the original request, respects manual saving, and never replaces another tab's credentials. Send keeps the request and variables you started with. The collection runner uses the refreshed token for HTTP and gRPC calls and reuses it on later iterations.

- **Digest auth respects redirect settings.** A redirect to another host cannot trigger authentication unless forwarding is enabled, and HTTPS-to-HTTP redirects never receive Digest credentials.

- **Cookie updates stay in their workspace.** A pending read, edit or restore cannot replace another workspace's cookies after you switch workspaces.

- **Cookies without their secret are no longer sent.** A workspace cookie whose value is kept as a secret that this computer does not have, for example after cloning the workspace elsewhere, was sent as the literal `{{kurloSecret:…}}` text. Kurlo now leaves such a cookie out of requests, the header preview and `pm.cookies`, and the Cookies window marks it *no value* and explains how to fill it in.

- **Saved runs keep their full verdict.** Request and check totals cover the whole run even when only 500 result details are kept. Failures are kept first, and the runner and HTML report show when details are limited.

- **Mock server replays every repeated header.** An example that recorded a header more than once, such as two `Set-Cookie` lines, now replays all of them instead of only the last.

- **Mock server answers `HEAD`.** A `HEAD` request to a path that only has a `GET` example gets that example's status and headers without a body instead of a `404`.

- **MCP tools of an AI request see every variable.** When an AI request calls an MCP server from another collection, that server's URL, tool name and arguments now resolve its collection variables and globals, not only the environment.

- **gRPC in the collection runner sees globals set earlier in the run.** A gRPC request now resolves globals that a previous request's script set during the same run.

- **cURL import keeps `--data-raw '@…'` as text.** A `--data-raw` body that starts with `@` is imported as that text, the way cURL sends it, instead of as a file to upload.

- **AI requests in Git workspaces.** Workspace YAML accepts provider strings, so requests using the default Kurlo connection or a custom provider can load.

- **Owner-only variable exports.** `kurlo run --export-environment` and `--export-globals` write owner-only files on Unix, including when replacing an earlier export.

- **What's new dialog and update flow.** The dialog closes with Escape, and its release notes link handles versions written with a leading "v". Blocked browser storage no longer breaks the update check, the automatic install or the first launch, and the manual install link opens in a fully isolated tab.

- **Manual request names stay unsaved.** Renaming a request changes its editor and tab immediately; the collection tree and starred list keep the saved name until you save.

- **Environment actions dismiss normally.** Click outside the menu or press Escape to close it. The editor no longer duplicates environment switching with an **In use** or **Use environment** button; use the top bar or sidebar.

- **Selectable text in the macOS app.** Chat messages in AI requests and other text marked as selectable could not be selected in the macOS and Linux WebView, which needs a prefixed CSS property; the prefix is now set everywhere, and panel resizing no longer selects text there.

- **Readable icons on primary buttons.** Icon-only primary buttons, such as **Send** in an AI request, drew their icon in a faint grey on the accent colour; the icon now uses the accent's text colour in every theme.

- **Dropdowns stay inside the window.** A dropdown near the right edge opens towards the left and shortens long option names instead of running past the window.

- **No browser tooltips.** The grey tooltips the system drew on hover are gone everywhere in the app; icon-only buttons keep their names for screen readers.

- **No native tooltips on folding arrows in code editors.** The arrows that fold and unfold lines no longer show the browser's own "Fold line" tooltip.

- **Scrollbar tracks blend into their panels.** Desktop scrollbars use transparent tracks and inset, rounded handles across the app.

- **Consistent add and close icons.** Plus and close icons have the same size and stroke across tabs, dialogs, panels, and the sidebar.

- **Collection test hint states the real order.** The collection's Tests tab said its script runs before each request's own tests; it runs after them, as the docs describe.

- **Git status in the status bar sits on one line.** The branch name, the ahead/behind arrows and the change count now share a baseline and stay centred in the bar, instead of the count sitting a pixel lower.

- **The Secret button of a global variable fits its label.** Its highlight was a square narrower than the word; it now covers the whole label.

- **Local storage status fits the status bar.** The storage label and mode badge are centred, with room above and below the text.

## [2.6.1] - 2026-10-31

### Changed

- **Clearer load-test editor.** A plan line under the test name sums up steps, peak load, duration, pass criteria and test data, and jumps to the tab that sets each one; a tab with something to fix gets a dot. Flows read as a timeline split into setup and every-iteration steps, with the values each step saves and uses. Presets show their shape and a **Custom** card lights up when the settings match none of them, the load model is chosen with described cards, the load chart has axes and highlights the edited stage, load fields keep a compact width, and pass criteria read as sentences.
- **Easier-to-follow load runs and results.** A running test shows its current stage, a clock such as `0:15 / 1:00`, the approximate time left and the planned load with a marker at the current moment; the k6 log can be collapsed. Results lead with an icon verdict, compare each threshold with its limit, and draw each step's p95; the Results tab shows the last status.
- **New load tests start as drafts.** A new test is named *New load test* and stays an unsaved draft until you save it, even with autosave on, instead of adding an empty test to the collection. The open load test has its own tab, keeps its edits while you work in other tabs, and asks to save or discard when closed unsaved. **New load test** on a collection fills the flow with every HTTP and GraphQL request in it, **New load test from folder** does the same for a folder and its subfolders, and an empty flow lists the collection's requests to tick in the order they should run.
- **Load tests from the sidebar.** Load tests sit in a collapsible **Load tests** group at the end of their collection. A dot beside each one shows its last result or a running run, and its menu can run it with k6 or export its k6 script. Load-test files are stored as before.
- **Mock server status at the top.** The running state, base URL and Start/Stop sit in one bar above compact settings; routes and requests appear side by side, routes are grouped by request, and an unreachable example names the one that answers first.
- **Git lives in the status bar.** The branch at the bottom left is now the single way into Git — the duplicate activity-bar button is gone — and shows commits to push and pull, changed files, and merge, rebase or missing-remote flags at a glance.
- **Missing secrets in plain words.** The dialog for secrets a workspace needs on this computer now groups them by request, collection, environment and cookie jar and names each one — *Login user · POST · Shop API / Auth → Bearer token*, *Environment “Staging” → Variable “password”* — instead of showing internal ids. It counts the values you filled in and lets you postpone the rest.
- **Clearer collection runner.** Settings are grouped into what to run, how many times and order; the header shows the total number of calls; results can be narrowed to failures; and requests are grouped by folder.

## [2.6.0] - 2026-10-31

### Added

- **Load testing with k6.** Turn a collection’s HTTP and GraphQL requests into a repeatable flow. Start with a smoke, load, stress, spike or soak preset; choose virtual users or iterations per second, constant or staged load, and pass criteria for response times, failed requests and checks. Load tests live as YAML files alongside the collection’s requests and can be reviewed and shared through Git.
- **Flows with setup, checks and test data.** Run a login step once per virtual user, save response values for later steps, check response statuses and bodies, and add waits with millisecond precision. Choose a CSV or JSON file from the workspace and preview its rows. Replace a step’s request without losing its settings; rename, duplicate, save or revert tests using the same controls as requests.
- **Local runs and reports.** Run an installed k6 from Kurlo, follow progress and bounded console output, stop the run, or open k6’s live dashboard. Results show totals, actual threshold values and a per-step breakdown; keep the last summary JSON and HTML report. Remote targets require confirmation, and protected environments require the target hostname.
- **Export a k6 script or folder.** Export a self-contained script or a folder with `script.k6.js` and its test data, without installing k6. Collection defaults, supported auth, variables, extraction, checks and thresholds carry over; unsupported request features are listed before export. Secrets stay outside the script unless explicitly included and reach local k6 through its process environment.
- **Load tests from the CLI.** `kurlo load list`, `export` and `run` use the same YAML definitions as the app. Select a test by name, ID or path, override its environment for CI, and save summary JSON and an HTML report. Threshold failures exit with code 99; Ctrl+C stops k6 and keeps its summary when available.
- **Load-testing guide and examples.** The documentation covers building flows, choosing load profiles, data, export, local execution, reports and CI, with seven reproducible screenshots. The landing page introduces load testing as its third main feature.

### Fixed

- **Load runs use the current request.** Pending name, URL and parameter edits are included instead of silently using an older saved snapshot. Invalid literal HTTP URLs are rejected before k6 starts. Once-per-user waits run only with their step, and a late Stop preserves an already completed result.
- **Responsive load-test controls.** High-volume k6 output is batched and bounded instead of redrawing the interface for every line. Validation appears beside the affected field or row without shifting neighbouring controls; request menus stay inside the editor, and selected presets reflect the current settings.
- **More precise load-test results.** Millisecond waits, small percentage limits and bracketed JSON response keys retain their meaning. Unexecuted steps are distinguished from zero-duration responses, and invalid secret values produce a clear error.
- **Stable update channels.** Stable installations ignore prereleases, and macOS-only releases no longer replace the Windows and Linux update manifests. Release notes are marked seen after they load.
- **Safer saves and workspace writes.** Autosave backs off after repeated failures, workspace writes stop when an operating-system lock cannot be acquired, and YAML validation ignores outdated results.
- **Sturdier realtime connections.** Socket.IO ignores callbacks from replaced connections and detects silent v2 connections. WebSocket handshakes default to a 30-second timeout. Cookie sync validates the loopback host and browser extension origin.
- **Consistent scripts and request authentication.** Tests see collection variable changes from pre-request scripts, changed client certificates reload, CORS preflights have separate timeline markers, and AWS signatures encode query spaces consistently. Concurrent CLI requests share an OAuth token refresh; loading a client certificate no longer blocks the shared transport cache, and oversized deflate responses are rejected without retrying another format.
- **Predictable editor and response feedback.** Failed model follow-ups keep the message and show the validation error. Git lists adapt to their container, open examples follow external body edits, and relative time labels update while the app stays open. Response status badges animate on every send, and dates, times and numbers use English formatting with a 24-hour clock regardless of the system language.

## [2.5.1] - 2026-10-25

### Added

- **OAuth 1.0 auth.** The Auth tab signs requests with OAuth 1.0a: consumer key and secret, access token and token secret, `HMAC-SHA1`, `HMAC-SHA256`, `HMAC-SHA512`, `RSA-SHA1`, `RSA-SHA256`, `RSA-SHA512` or `PLAINTEXT`, and the parameters in the `Authorization` header, the query or a form body. The timestamp and the nonce are new on every send; **Advanced** has the realm, callback, verifier, version and the body hash. The secrets stay in the encrypted local store, with placeholders in the YAML, and Postman and Insomnia imports and exports carry the settings. `kurlo run` and `kurlo mcp` sign the same way.
- **Find and replace in a collection or a folder.** It searches the URL, params, headers, form fields, body, scripts, docs and the auth fields that hold no secret, with match case, whole word and regular expressions. Each match is previewed with its request, field and line, and is replaced one at a time, per request or all at once, with **Undo**.
- **More keyboard shortcuts.** `Escape` cancels a running request, `Shift Cmd/Ctrl C` copies it as cURL and `Shift Cmd/Ctrl F` opens find and replace. `Alt Cmd/Ctrl V` puts the response beside or below the request, `Alt Cmd/Ctrl 1`, `2` and `3` show collections, environments and history, and `Alt Cmd/Ctrl E` opens the environment picker. `Shift Cmd/Ctrl N` creates a collection, `Cmd/Ctrl O` imports one and `Shift Cmd/Ctrl R` opens the collection runner. `Alt Shift Cmd/Ctrl W` closes the other tabs and `Shift Cmd/Ctrl W` closes all of them. All of them can be remapped in Settings, and the command palette shows them.

### Fixed

- **Large workspaces switch requests without waiting on a save.** Opening a request or closing a tab wrote the whole workspace and its history again: with 5,000 requests that froze the UI for about a second and kept the disk busy for about five. It now saves only the open tabs and the active request, in a small file next to the local store, and a request opens in about 130 ms. Saving a change to a request is faster too: the encrypted local store is read once per save instead of up to four times, and requests that did not change are no longer copied again after each save.
- A gRPC metadata row or a Socket.IO event marked `secret: true` was written to the YAML in plain text. Its value now goes to the encrypted local store like any other secret row, and so does a secret row without an `id`, as an import or a hand-edited file can leave it.
- `kurlo run` sent an SSE request as an HTTP request with the method `SSE`. It now skips SSE, MCP and AI requests, as the docs say.
- The Collection Runner sent an MCP request as an empty HTTP request and showed the answer as the result of the call. MCP requests are now skipped, like AI requests.
- An Anthropic request with thinking on and a temperature, or a top P under 0.95, failed with a 400. Those settings are now left out while the model thinks.
- When an Anthropic stream broke before a thinking block was complete, the next reply failed with a 400. The tool calls of that turn are now left out of the history.
- An Anthropic answer that stopped with `pause_turn` ended there; Kurlo now sends the turn back so the model carries on, within the step limit.
- A provider that answered `200` with `Content-Type: text/event-stream` and no events gave an empty answer without an error; it now says so.
- An OpenAI-compatible server that refuses `stream_options`, `max_tokens` or `max_completion_tokens` is asked once more without it, and a tool call that arrives without an id gets one, so the next step does not fail.
- A late stream event of a cancelled AI send could land in the next send.
- An API key in a header such as `x-auth-token` or `anthropic-api-key` was not recognized, and Kurlo warned that the key was missing.
- Long AI answers no longer parse their Markdown again on every streamed chunk.
- The response layout button in the status bar did nothing when the editor was too narrow for the side-by-side layout; it is now disabled and says why.
- Postman, Insomnia and Bruno imports and exports preserve JavaScript scripts.
- The shortcut list in Settings could be scrolled sideways, which cut off the start of every name, and the keys of different shortcuts did not line up. The list no longer scrolls sideways, and single-character keys share one width, so the keys form columns.
- A merge conflict written in the diff3 style, with a `|||||||` base section, was shown with the base text inside **Ours**, and the file was not recognized as still holding conflict markers. The base section is now kept apart, and reading or changing the remote URL waits for a running Git operation.
- Git status and diffs could fail for a moment while a commit, pull, merge or rebase was running. A saved Git token that cannot be read is now reported as such instead of ending in a plain 401.
- **Imports and exports keep more of the source.** A Postman v2.0 collection with its auth params in a plain object, an OAuth 2.0 `tokenUrl` or the device code grant now imports its auth, and a Postman export keeps the grant type, refresh token, audience, auth URL and client authentication, `noauth`, and disabled query params. Insomnia v5 resources with lower-case types and binary file bodies import, and binary bodies export. Bruno rows marked `~` come in disabled and `folder.bru` names its folder. A HAR from Firefox, Safari or mitmproxy with only `text` in a form body keeps its fields. Postman globals keep their enabled and secret flags.
- **OpenAPI imports read more specs as written.** Media types with parameters such as `application/json; charset=utf-8` and `application/*+json` pick the right body, `2XX` responses become examples, an operation parameter overrides a path parameter of the same name, a server variable without a default becomes a `{{variable}}`, a cookie API key goes into the `Cookie` header, and the Swagger 2.0 `password` flow is kept. YAML specs with anchors, aliases and `<<` merge keys now parse. OpenAPI and Swagger exports skip gRPC, MCP and AI requests instead of writing them as HTTP operations.
- A cURL command with a flag Kurlo does not know, such as `--tls-max 1.3`, could take the flag's value as the URL, and a backslash inside double quotes was dropped even where the shell keeps it, as in `"\d+"`. Many more value flags are recognized, a URL with a scheme wins, and backslashes follow the shell's rules.
- Collection variables set by a gRPC or AI request's scripts, and by gRPC requests in the Collection Runner, were dropped. They are now saved like those of HTTP requests.
- With two rows of the same environment variable, the environment matrix and the variable suggestions showed the first one, while a send used the last enabled one. They now show the value a send uses, and editing a cell changes that row.
- `$10` in a find and replace with fewer than ten groups is now group 1 followed by `0`, as in JavaScript.
- A history entry over the size limit was cut in the middle and could never be opened again; it is now not stored.
- The spinner stayed on until the history entry was written, after the response was already shown.
- The Collection Runner could be started twice at once, and updating each result copied the whole result list, which slowed long runs.
- The mock server recomputed its routes on every keystroke in an example, did not log CORS preflights, could log a request that finished after it stopped, and kept idle connections open without a limit.
- A WebSocket or SSE reconnected under the same tab could get the old connection's late `Disconnected` after the new one opened. Writes to a WebSocket or Socket.IO peer that stopped reading no longer hang, and the Socket.IO handshake gives up after 30 seconds when the server never answers.
- gRPC bidirectional streams could lose or misnumber messages when sending and receiving at the same time.
- File names that differ only in case, such as the examples `Alpha` and `alpha`, overwrote each other on macOS and Windows. They now get separate files.
- Resolving a merge conflict by taking one side dropped the file's final newline.
- Loading the workspace and saving a YAML file from the built-in editor now take the workspace lock, so they cannot collide with a save from `kurlo mcp`, and a lock file that cannot be opened stops the write instead of writing without the lock.
- Git credentials, the encryption key file and the Windows key were written in place, so a crash mid-write could leave them unreadable. They are now written atomically, and the macOS keychain entry is saved without the key showing in the process list.
- The cookie sync token was stored in plain text in `preferences.json`; it is now encrypted with the local store key, and an existing token is re-saved encrypted. A pairing request id is now random, and a second pairing attempt no longer hands out the waiting request's id.
- On macOS an update swaps the app bundle in one atomic step, so a crash during the update cannot leave the app without its contents.
- The CORS preflight cache no longer grows without a bound.

## [2.5.0] - 2026-10-24

### Added

- **AI requests.** A new request type sends a prompt to a language model: OpenAI, Anthropic, OpenRouter, Groq, Ollama, LM Studio, or any server with an OpenAI-compatible API. Choose the provider and the model next to the URL (**Load models** reads the provider's list), and write a system prompt and a prompt with `{{variables}}`. The answer streams into a conversation that shows the model's thinking, each tool call with its arguments and result, the stop reason, the time to the first token, the speed and the tokens in and out. **Reply** continues the conversation, **Raw** shows each stream as it arrived, and an answer cut off by the token limit or an error in the middle of a stream is called out where it happened. API keys come from `{{openaiApiKey}}`, `{{anthropicApiKey}}` and the like, so they stay out of the YAML.
- **MCP servers as tools for the model.** The **Tools** tab of an AI request lists the MCP requests in the workspace. Tick one, and when the model calls one of its tools Kurlo runs the call with that request's URL, auth and headers and gives the result back, step by step, until the model answers or the step limit is reached.
- **Markdown docs for every request.** The **Docs** tab has **Edit** with a live preview and **Preview**, which renders headings, lists, tables, code, links and images and adds a reference built from the request: the method and URL, the auth type, and the path variables, query params, headers and body with each row's description.
- **A status bar button for the response layout.** It puts the response beside or below the request; before, this was only in the command palette. Choosing the side-by-side layout yourself keeps it on editors down to 760 px wide.
- **`pm.response.llm()` in tests.** Test scripts of an AI request get the answer in one shape for every provider: the text, the tool calls with their parsed input, the stop reason, the tokens and the timings. Tests run once, after the last step.

### Changed

- **The AI conversation reads like a chat.** Answers are rendered as Markdown, the conversation uses the whole width of the panel, and the message field sends on `Enter` (`Shift+Enter` for a new line) without the system's spelling suggestions. **New chat** moved to the status line, and the Prompt tab says which text goes with every message and which only starts the chat.
- **Raw stays quick in long conversations.** Each step shows its URL and request body, steps are folded except the last, long bodies show their first 20,000 characters with **Show all**, and earlier sends no longer keep their raw bodies in memory.
- **The prompt field fits its text.** It starts at about six lines and grows as you write, up to the free height of the tab, instead of filling the whole tab.
- **The full address under the base URL.** An AI request shows where it sends the prompt, such as `POST https://api.deepseek.com/v1/chat/completions`, with the path Kurlo adds highlighted, so it is clear that the field takes the base URL.
- **Clearer errors when the model list does not load.** The provider and model box says what went wrong in a short title, shows the status and the address Kurlo asked (without its query string, where keys can hide), and suggests what to do next, such as checking the base URL or typing the model name.
- **Length limits for prompts.** The prompt and each chat message take up to 200,000 characters, the system prompt up to 50,000. A paste that does not fit is cut at the limit, a counter appears next to the label as you get close, and a longer prompt from an edited YAML file is refused when you send.
- **The method menu is shorter.** HTTP methods and the other protocols sit side by side.

### Fixed

- Clicking the provider and model box while it was open closed it and opened it again at once in the app; it now closes. The gRPC method picker had the same problem.
- With the response beside the request, the request side could be dragged so narrow that settings fields were cut off. Both sides now keep a minimum width, and settings rows stack when the panel is narrow.
- In a short window the prompt field of an AI request scrolled its text up under the top border.
- An invalid AI setting showed its error at the bottom of the tab, far from the field. Each field now shows what it accepts right below itself, and the number fields are narrower.
- The send button of the AI chat was nearly invisible in light themes while the message was empty.
- With the response beside the request, the lines of the response panel stopped short of the divider. The divider is now a single line with a wider grab area.
- On a narrow response panel the AI status line cut off the status code. Metrics now give way first, and **New chat** becomes an icon.
- A base URL with a query string, such as an Azure OpenAI URL ending in `?api-version=…`, got the API path after the query string, so the request went to a wrong address.
- A long provider error in the AI chat, such as a link in a "402 Payment Required" answer, ran past the right edge of the panel. The error now wraps inside the chat and shows the status apart from the provider's message, its links as links, and a hint at what to do, such as adding credits or lowering Max tokens.
- **New MCP request** on the Tools tab of an AI request added an empty request to the collection that stayed there when you closed it without saving. It now opens a draft.
- The code snippet of an AI request sent an empty request to the base URL: it had no prompt, no model and no body, so running it did nothing useful in any language. The snippet now posts to the full address, such as `…/v1/chat/completions` or `…/v1/messages`, with the JSON body Kurlo sends: the model, the system prompt and the prompt, and the settings you set, plus `anthropic-version` for Anthropic.
- A long model name, such as `gpt-4o-mini-2024-07-18`, pushed the metrics and **New chat** off the AI status line. The name is now cut with an ellipsis (hover shows it in full), and the status, the metrics and **New chat** stay in place.
- A long bearer token ran under the show/hide button in the Auth tab. The text now stops before the button.

## [2.4.2] - 2026-10-23

### Added

- **Path variables.** A URL like `{{baseUrl}}/users/:userId` now gets a **Path variables** section in the Params tab, below the query params, where you set the value of `userId`. Kurlo puts the value into the URL when it sends the request. Values can use `{{variables}}`, scripts can read and change them with `pm.request.pathVariables`, and they come across when you import from or export to Postman, Insomnia, Bruno and OpenAPI.

## [2.4.1] - 2026-10-22

### Added

- **A way to star Kurlo on GitHub.** Settings › Support has a link to the repository, and after your twentieth successful request a small "Star on GitHub" appears once in the status bar. It goes away for good when you click it or close it. The count stays on your machine; Kurlo still sends nothing anywhere.
- **`.keys` in test scripts.** `pm.expect(order).to.have.all.keys("id", "status", "total")`, `.to.have.any.keys(...)`, `.keys([...])` and `.key(name)` work as they do in Chai. A script that used them stopped with an error before.

### Fixed

- **A request body could be lost when the YAML named an unknown body type.** A request file with `bodyType: raw`, as Postman and Bruno call it, or another value Kurlo does not know, was read as having no body: `kurlo run` and `kurlo mcp` sent the request empty, and the next save from the app deleted the body from the file. `raw` is now read as the type in `rawBodyType`, and any other unknown type that has a body is read as text.
- **A change made outside Kurlo moved the open request to Params.** When an assistant, an editor or `git pull` changed the workspace on disk, Kurlo reloaded it and showed the open request on the tab saved in its file, usually Params, so you lost the Scripts or Body tab you were looking at. The request and response tabs now stay where they were.

## [2.4.0] - 2026-10-22

### Added

- **Ready-made prompts for AI assistants.** `kurlo mcp` now offers three MCP prompts, which Claude Code, Cursor and other clients show as commands: `sync_collection` finds the HTTP routes in your project's code and adds a saved request with tests for each one the collection lacks, `cover_endpoint` does the same for one endpoint such as `POST /orders`, and `debug_last_failure` explains why your last request failed. They tell the assistant to look for the server's address in the project and ask you before setting it, never to point an environment at production, and to delete nothing. With `--read-only` only `debug_last_failure` is offered.
- **`generate_tests` writes a request's tests from its response.** It sends the request and writes `pm.test` checks for the status, the `Content-Type` and a JSON schema of the body: the field types and which fields are required, never their values, so the tests do not break on the next order number and no data from the response ends up in your files. The response is saved as an example too, so the mock server serves it. For an API that is not running anywhere yet, `from: example` takes the status and body, or a schema, that the code returns, and the tests are ready for when the server is up. Tests the request already has are kept, and a 4xx or 5xx response is refused unless the call says that error is what it means to test.
- **`diagnose_last_failure` says why a request failed.** It takes the most recent request sent from the app that got no response, a 4xx or 5xx status or failing tests, and returns the error, the failed tests, the `{{variables}}` nothing sets in the active environment, how the response differs from the saved example (missing fields, changed types, another status), and hints for the likely cause: a server that is not running, a host that does not resolve, a token nothing has set yet, a method typed into the URL field, a pre-request script that threw.

### Changed

- **A JSON body can be passed as an object.** `save_request`, `save_example` and `generate_tests` took the body only as a string, so an assistant that sent `{"sku": "a"}` as JSON got an error. They now take either and store an object as formatted JSON.

## [2.3.2] - 2026-10-15

### Added

- **MCP requests reach the servers built before stateless MCP.** Kurlo spoke only the stateless 2026-07-28 revision, so most MCP servers in use today could not be opened at all. When a server does not answer the stateless call, Kurlo now opens a session the way revisions 2025-11-25, 2025-06-18 and 2025-03-26 expect (`initialize`, `notifications/initialized`, `Mcp-Session-Id`), sends every later call in it, and opens a new one if the server forgets it. The panel names the revision the server speaks.
- **Kurlo is listed in the MCP Registry.** `kurlo mcp` is published to the official MCP Registry as `dev.kurlo/kurlo`, so MCP clients and server directories that read the registry can find it and install it from `@kurlo/cli`.

### Fixed

- **Saved responses in History disappeared after a restart.** Kurlo keeps the response of each request you send, but forgot which history entries had one when it started again, so their responses could no longer be opened from History and `get_history_entry` in `kurlo mcp` returned no body. The link to the stored response, its size and content type now survive a restart, and the responses of entries that lost the link are found again.

- **Claude Code saw no Kurlo tools.** Claude Code talks to `kurlo mcp` with the 2026-07-28 revision of MCP, which requires every tool list to say how long it may be cached. Kurlo left that out, so Claude Code rejected the whole list and showed the server as connected with no tools. The list and the server description now carry the caching fields, and the server's instructions are short enough that Claude Code no longer cuts them off.

## [2.3.1] - 2026-10-14

### Fixed

- **Long release notes hid the update button.** When a new version had long notes, Settings → About squeezed the "is available" line and its **Install** button down to a thin grey bar. The status and button now stay put, and the notes scroll below them.

## [2.3.0] - 2026-10-14

### Added

- **AI agents can keep your collections up to date.** `kurlo mcp` has five new tools: `create_collection`, `save_request` (create a request or change only the fields named, with headers, body, GraphQL query, auth and JavaScript `pm.*` scripts), `delete_request`, `save_example` (keep the response of the last run, or a described one, as an example) and `set_variable`. They write the same YAML files the app does, through the same code, so an agent that adds an endpoint can add its request and tests to the workspace in the same commit. Secrets are never written: a token or password must be a `{{variable}}` reference, and secret headers or variables can only be changed in the app. Start the server with `--read-only` to offer only the tools that read and run.
- **Your agent sees what you just sent.** `kurlo mcp` has `list_history` and `get_history_entry`, which read the requests you send from the app with their responses, test results and script logs. Ask "why did my last request fail?" and the assistant reads it, nothing to copy. Secrets stay masked.
- **`kurlo mcp install` sets up your AI clients.** One command adds Kurlo to Claude Code, Claude Desktop, Codex, Cursor, VS Code, Windsurf and Gemini CLI, whichever are on the machine, and prints what it changed. It edits only Kurlo's entry and keeps the rest of each file, its order and its permissions; a file with comments is left alone and the entry to add is printed instead. When the Kurlo app is installed, clients start the server from the app, since apps opened from the Dock often cannot find `npx`. `--project` writes the repository's shared `.mcp.json` and `.cursor/mcp.json` with a relative workspace path, so the whole team gets the server by cloning. `kurlo mcp uninstall` takes the entries out again.
- **Protected environments.** Mark an environment **Protect from AI agents** in its ⋯ menu and `kurlo mcp` refuses to send requests with it or change its variables, so an assistant cannot reach production by picking the wrong environment. The mark is saved in the environment's file as `protected: true` and shared through Git.
- **Docs for language models.** kurlo.dev serves `llms.txt`, an index of the documentation, and `llms-full.txt`, all of it in one plain-text file.

### Changed

- **A token that only names a variable is stored as written.** A bearer token, password or API key of exactly `{{token}}` holds no secret, so it now stays in the request's YAML instead of moving to the encrypted local file. Someone who clones the workspace gets a request that works with their own environment instead of an empty placeholder.

### Fixed

- **Kurlo no longer overwrites files changed outside it.** With the app open, a request added by `kurlo mcp`, by an editor or by `git pull` in a terminal was deleted by the next save, because the app wrote back the workspace it had in memory. Kurlo now notices such changes within a second and reloads, and a save that races with one keeps both: the app writes its own edits and puts back every file it did not change itself. When both changed the same file, the app's version wins. The app and `kurlo mcp` also take turns writing, so neither sees the other's half-written save.

## [2.2.6] - 2026-10-11

### Added

- **The cookie sync extension comes with the app.** The Sync Cookies tab has a **Browser extension** section: pick Chrome, Edge, Brave or Firefox, and Kurlo puts the extension in a folder it opens for you, with the three steps to load it. No more cloning the repository. The extension carries the same version as Kurlo, and Kurlo refreshes the folder when it updates, so the browser picks up the new version the next time it starts or when you press Reload. A connected extension that is older than Kurlo is flagged in the tab. Each release also attaches the extension as `kurlo-cookie-sync-<version>-chromium.zip` and `-firefox.zip`.
- **`kurlo mcp` says which variables a request was missing.** When a request uses a `{{variable}}` that no environment, call override or script has set, `run_request` and `send_request` list it in `unresolvedVariables`, so an assistant that gets a `401` knows to run the login request first instead of guessing.

### Changed

- **Updates moved into About.** The Updates tab is gone. About shows the version, the update state with the one action that fits it (check, install, restart or try again), the automatic install switch and the notes of a new release, all in one place.
- **Large workspaces open and search fast.** With 10,000 requests the sidebar took about 24 seconds to appear and as long to search; it now takes about a second and a tenth of a second. A workspace with a long request history starts about twice as fast.
- **Saving many files at once is much faster on macOS.** Importing a collection of 10,000 requests took over two minutes to save; it now takes about four seconds. Kurlo flushes each file normally and makes one full flush to the disk at the end of the save instead of one per file.
- **Workspace files no longer carry `createdAt` and `updatedAt`.** Nothing read them, and cookie timestamps changed on every reload, which showed up as changes in Git. Files that still have them keep them until the item really changes.
- **A smaller Send button**, and a protocol badge such as `WS` or `GraphQL` that is as wide as its label once the protocol can no longer change.

- **Folders decide where a collection, request or environment belongs.** Changing a workspace or collection ID by hand, or in a pulled commit, no longer locks the workspace with one error for every file inside it. Kurlo follows the folder, keeps everything where it was, and rewrites the copied `workspaceId`, `collectionId` and `requestId` fields on the next save. Order entries for deleted files are skipped instead of reported.
- **One problem, one entry.** A copied collection or workspace folder is reported once, on the copy, and the original stays usable. The Git screen lists each file by name with its folder and a plain explanation, and only the problems that really pause saving remain: duplicate or missing IDs, a deleted parent file with files left inside its folder, and broken response examples.
- **A response example is one file.** The response body is now stored inside the example's YAML, as a readable block for JSON, XML and HTML, instead of in a separate `.body.json` or `.body.txt` file. Bodies saved the old way still load and move into the YAML on the next save.
- **History loads older commits as you scroll.** Reaching the end of the list fetches the next 60 commits without pausing the other Git buttons, so a repository with thousands of commits scrolls through without pressing **Load more**.
- **Diffs read like the file.** The Git screen no longer shows Git's own header lines (`diff --git`, `index`, `---`/`+++`), numbers each line by its place in the file instead of its place in the diff, and names each file when a commit touches several.
- **Edit YAML is a real editor.** It has syntax colours, line numbers and the same red underline as the JSON editor. Kurlo checks the file as you type with the parser that loads the workspace, so the editor and the Git screen always agree, and common YAML mistakes are explained in plain words instead of parser messages. ⌘S saves.
- **Changes lists only Kurlo files.** Other changes in the same repository are counted below the list instead of being shown as files Kurlo can neither commit nor discard.
- **A clearer branch picker.** Each branch is one line with its upstream beside it, the current branch is marked with a check, and a remote branch that already has a local branch is no longer listed twice: renaming or deleting it on the remote is in that local branch's ⋯ menu.
- **Files are named after what they hold.** A folder or file now always follows the name of the workspace, collection, request or environment inside it, so a pull request reads `collections/EF/requests/Obshchiy.yml` instead of `collections/Requests/requests/New-Request-3.yml`. Renaming in the app, editing `name` in the YAML, or pulling someone else's rename moves the file on the next save, and Git shows it as a rename. Cyrillic names are transliterated (`Общий` → `Obshchiy`) instead of becoming `item.yml`, names that differ only in case get separate files, which macOS and Windows need, and requests that share a name keep their numbered files when reordered. Opening or pulling never moves files by itself, and nothing moves while a file in the workspace is broken.
- **Changes and History share one panel.** The Git screen has two columns: a Changes | History switch on the left and the diff on the right. Picking a commit shows its message and diff there. History no longer needs its own column, its loaded-commit count or its refresh button: it refreshes after every Git action and whenever you come back to Kurlo with the Git screen open.
- **No more "Clean" label.** The toolbar showed "Clean" or "N changed" next to the branch, the same count the Changes tab and the status bar already show. It now shows only a merge or rebase in progress, the one state that needs attention there.
- **Git output opens in its own window.** It moved from a collapsed strip under the history to **Show Git output** in the ⋯ menu, and a failed command offers **Show output** next to its error.

### Fixed

- **Opening a workspace, switching branches or pulling showed changes you never made.** Kurlo rewrote request files to add a `settingsOverrides` block it had worked out from the request's own settings, and rewrote cookies with a new timestamp. A file whose content has not changed is now left exactly as it is.
- **A save interrupted while renaming or moving a request could lock the workspace** with two files claiming the same ID. Kurlo now keeps a short journal of the files a save writes and, after a crash, removes the leftover copy when it opens the workspace.
- **A save interrupted at the wrong moment could lose a newly entered secret.** The token was already replaced by a placeholder in the YAML but not yet stored in the encrypted local file. Kurlo now stores new secrets first.
- **Deleting a collection, cut short, could lock the workspace.** Its `collection.yml` was removed before the requests inside it. Kurlo now removes the files inside a folder first.
- **Exporting to Bruno or OpenCollection turned `{{token}}` into `{}`.** A value that starts with `{{` was written without quotes, which YAML reads as an object. Such values are now quoted.
- **Exporting to or importing from Insomnia dropped the pre-request and test scripts.** They now travel as Insomnia's `preRequestScript` and `afterResponseScript`.
- **Save to file wrote broken images, PDFs and archives.** A binary response body was passed through the window as text and lost bytes on the way. It now stays in Kurlo's backend, is saved byte for byte, and no longer turns a 100 MB download into half a gigabyte of window memory.
- **Send, Cancel, Send could end with no response and no spinner.** When the cancelled call answered late, it cleared the progress and showed "Request canceled" over the new call. A cancelled or superseded call no longer touches the screen.
- **Values a script set went to the wrong environment** when you switched environments while the request was running. They now go to the environment the request was sent with.
- **Search ignored the Starred section.** It stayed open with every starred request and pushed the results out of view.
- **The GraphQL explorer squeezed each field's arguments into a thin line**, and a schema with a default such as `filter: Input = {}` lost every field after it.
- **The Git sign-in hint said Kurlo does not store tokens.** Kurlo asks for a personal access token or an SSH key when a repository needs one and keeps the token encrypted; the hint now says so.

- **Response bodies saved as `.json`, `.xml`, `.html`, `.csv` or `.js` files never reached Git.** The Git screen only committed YAML, so a teammate who pulled the example got an error about a missing body file. The body now lives in the YAML itself.
- **A broken file in a workspace you were not looking at went unnoticed.** After a pull broke `workspace.yml`, Kurlo switched to another workspace and the Git screen showed only that workspace's problems. It now lists every broken file in the folder and names the workspace each one locks.
- **A request deleted in the app came back after a reload** when any other file in the same workspace could not be read. Kurlo now keeps only the unreadable file, or the folder of an unreadable `collection.yml` or `workspace.yml`, and cleans up the rest as usual.
- **Changing a workspace ID back left stray changes.** Kurlo had rewritten the references inside the folder for the new ID, and after the ID was restored they stayed changed until the next edit. Kurlo now corrects references, and the order in `kurlo.yml`, as soon as it loads the folder, touching only those lines and keeping comments.
- **`name: 404` or `method: 42` in a request file stopped the workspace from loading.** Unquoted numbers and other wrong value types in hand-edited YAML are now read as text where text is expected, and a value of the wrong shape falls back to its default.
- **A file written by a newer Kurlo was read as if it were the current format.** It is now reported and left untouched.
- **A save cut short, by a crash or a power loss, could leave the workspace locked.** Kurlo now writes each parent file before the files inside it, so an interrupted save always leaves a folder that loads.

- **The workspace JSON Schema rejected the files Kurlo writes.** It required fields Kurlo leaves out, such as `filesystemName`, a default `method` or an empty `auth`, missed the `cookies` of a workspace, and lacked newer values such as the `mcp` request type, `inherit` auth and the `password` and `device_code` grants. Every file Kurlo writes is now checked against it in the test suite. It also moved to JSON Schema draft-07, which IntelliJ-based IDEs and the YAML language server read fully.

- **Two first saves at the same moment could refuse each other** with "kurlo.yml is missing but workspace files remain", for example the app and `kurlo run` writing a new folder together. Kurlo now checks again before reporting it.

## [2.2.5] - 2026-10-06

### Added

- **`kurlo run` and `kurlo mcp` without the desktop app: `npx -y @kurlo/cli`.** The command line is now on npm as `@kurlo/cli`, with prebuilt binaries for macOS, Linux and Windows on x64 and arm64. npm downloads only the one your machine needs, about 8 MB. An AI agent connects with one line on every system, for example `claude mcp add kurlo -- npx -y @kurlo/cli mcp`, instead of a path into the app bundle, and a CI runner can run a workspace's tests with `npx -y @kurlo/cli run ./workspace --env CI` without installing the app. It is the same engine as the app, and with no workspace argument `kurlo mcp` still serves the workspace the app has open. See [MCP server](https://kurlo.dev/docs/guides/mcp-server/) and [CLI runner](https://kurlo.dev/docs/guides/cli-runner/).
- **An AI assistant can check a call the way a browser would.** `run_request` and `send_request` in `kurlo mcp` take `browserOrigin`, the origin of the page that would make the call, and `browserCredentials`. The call then goes out with browser emulation: the `Origin` and browser headers, the CORS preflight when one is needed, and the CORS error a browser would raise. An assistant asked "why does my frontend get a CORS error" can now reproduce it instead of guessing.
- **`list_requests` searches.** Its `query` argument keeps the requests whose path, method or URL contains every word, ignoring case, so an assistant in a large workspace finds `POST /orders` with `post orders` instead of reading the whole list.
- **`get_request` shows the saved examples and the browser settings.** An assistant sees the status, content type and body of each example, up to 8 KB of body each, and can compare a live response with the expected one. It also sees the browser settings in effect, including those inherited from the collection.
- **`run_collection` reports progress.** When the call carries a `progressToken`, the server sends a progress notification after every request, naming the request and its outcome, so a long run no longer looks stuck.

### Fixed

- **`kurlo run` and `kurlo mcp` ignored browser emulation.** A request with Browser request emulation, Enforce CORS or Enforce CSP turned on, by itself or through its collection, was sent as a plain request, so a run passed where the browser would refuse the call. These settings now apply exactly as in the app, including a request that turns a collection's setting off for itself, and a CORS or CSP refusal fails the run.

## [2.2.4] - 2026-10-06

### Fixed

- **On Linux, closing the window left Kurlo running with no way back.** The close button hid the window instead of quitting, and with no Dock or tray icon to bring it back, the hidden Kurlo kept running. Opening Kurlo again just woke that hidden copy, which could come back as a blank window. Closing the window now quits Kurlo on Linux and Windows. macOS keeps the app in the Dock as before. The Linux menu no longer has **Show Window** and **Hide Window**.
- **Quit did nothing when the window had stopped responding.** Quitting waits for the window to save your changes, so a window that never answered kept Kurlo open for good. If the window does not answer within five seconds, Kurlo now quits anyway. A window that is still asking whether to save your changes is never cut short.
- **On Windows, Restart after an update closed Kurlo instead of reopening it.** The new version did start, but with its window hidden, so it looked like Kurlo had quit until you opened it again. Restart now brings the new version back in view.
- **On Linux, Restart after an update closed Kurlo for good.** Installing the update replaced the running file, and Restart then tried to start the old file, which no longer existed. Restart now starts the file Kurlo was launched from. The new copy also waits for the old one to exit, so it is not mistaken for a second launch.
- **The Linux AppImage could not install updates.** The updater tried to write inside the AppImage, which is read-only while it runs, and failed with "Please try again in a moment" every time. The updater now replaces the `.AppImage` file itself and restarts from it. It needs write access to the folder that holds the AppImage. AppImages from 2.2.3 and earlier still cannot update themselves: download 2.2.4 by hand once, and updates install from then on.

## [2.2.3] - 2026-10-05

### Changed

- **kurlo.dev has a new landing page built around what people ask before switching.** It shows how to bring a Postman, Insomnia or Bruno collection across in three steps, which features other clients keep behind a paid plan, a side-by-side table of Kurlo, Postman, Insomnia and Bruno on price, accounts, storage, scripts, mocks and browser checks, and a short FAQ. The table records the date it was checked against each vendor's public pricing. `kurlo.dev/pricing` answers with a 404, because there is nothing to buy: a page in a browser, plain text for `curl`.

### Fixed

- **The Linux AppImage would not start on Ubuntu 24.04 or later.** It was linked against WebKitGTK 4.0, which Ubuntu stopped shipping after 22.04, so launching it on 24.04, 25.10 or 26.04 stopped at `libwebkit2gtk-4.0.so.37: cannot open shared object file`. Linux builds now use WebKitGTK 4.1, available on Ubuntu 22.04 and later, Debian 12 and later and Fedora 37 and later. Ubuntu 20.04 and Debian 11 are no longer supported. The installation guide lists the packages to install.

## [2.2.2] - 2026-10-04

### Fixed

- **A fresh install opened on "Folder missing".** Kurlo creates its default workspace folder on the first save, but the storage status already called the not-yet-created folder missing, so a new install — most visibly on Windows — greeted you with a recovery screen. A default folder that does not exist yet now counts as empty, not missing.
- **Kurlo could not be closed while its changes could not be saved.** Quitting saves first and stays open if that fails, so a missing workspace folder kept the window open for good. Kurlo now asks whether to quit without saving or stay and fix the problem.
- **Moving Kurlo's data folder left the workspaces "missing".** The default workspace folder was saved as a full path, so after the app's data folder moved — restored from a backup, copied to a new Mac under another user name, or renamed — Kurlo kept looking in the old place and offered only to create that folder again. The default folder is now saved as "the default" and found again wherever the data folder lives; folders you chose yourself still keep their full path. When a workspace folder does go missing, **Use Kurlo's app storage** switches back to the built-in workspaces in one click.

## [2.2.1] - 2026-10-04

### Fixed

- **The macOS disk image window scrolled when hidden files were shown.** The folder that holds the background sat outside the window, so Finder made room to reach it; it now sits inside the window. The background also fills the window's full height, so no blank strip shows under it.
- **The download buttons on kurlo.dev kept offering the previous release for up to half an hour after a new one was published.** The page remembered the latest release in the tab; it now asks GitHub each time and lets the browser's own one-minute cache do the rest.

## [2.2.0] - 2026-10-04

### Changed

- **A new app icon.** A pigeon in Kurlo's blue replaces the chevron mark everywhere it appears: the app and its Dock icon, the Windows icons, the browser extension, the site's favicon and social preview, and the installers.
- **The macOS disk image is quieter and sharp on Retina displays.** The window keeps only what the drag needs — a small wordmark, a dotted arrow from Kurlo to Applications and one line of instructions — instead of panels drawn behind the icons. Its background ships at 1× and 2× in one HiDPI image, so text and lines stay crisp on a Retina screen rather than being scaled up.
- **The Windows installer artwork follows the new icon.**
- **The documentation lives only at [kurlo.dev](https://kurlo.dev).** The copy that GitHub Pages used to serve, and the workflow that published it, are gone.

## [2.1.1] - 2026-10-04

### Added

- **AI assistants can use Kurlo as tools: `kurlo mcp`.** The desktop binary now also runs as a Model Context Protocol server over stdio, so Claude Code, Claude Desktop, Cursor or any other MCP client can list your saved requests and environments, read how a request is defined, run it and read the status, headers, body and test results, run a whole collection, or send a one-off call that uses the environment's `{{variables}}`. It runs on the same engine as `kurlo run`, so collection defaults, auth, OAuth token fetching and scripts behave the same. Without an argument it serves the workspace the app has open, and it re-reads that workspace on every call, so an edit in the app is what runs next. Values a script sets carry over to later calls in the session, so a login request hands its token to the requests after it. Those values are kept only in memory and never written back. Environment values marked secret are used when sending, but masked as `[secret]` in everything that reaches the model, including a response that echoes the token back. The server supports the `initialize` handshake and the stateless 2026-07-28 revision.
- **The download button downloads the file.** Both the landing page's button and the cards on `/download/` used to open the releases page on GitHub and leave you to pick the right one of eighteen files. They now resolve the newest release when the page loads and point straight at the artifact for your platform, with its exact filename and size listed above the button — one click, no detour. Release artifacts carry their version in the filename, so a static link could never do this. Windows cards switch to the Arm64 installer when the browser reports an Arm machine, and without JavaScript, or if the lookup is rate-limited, every link still falls back to the releases page it pointed at before.

### Changed

- **The installers look like Kurlo.** The Windows installer is a modern wizard with Kurlo's artwork on the welcome, header and finish pages, a confirmation and a finish page for uninstalling, and the file-by-file log hidden. The macOS disk image has a branded background with the app and the Applications folder laid out to drag across. The artwork is committed under `apps/desktop/build/*/assets` and regenerated from the app's master icon by `scripts/gen-installer-assets.mjs`, so a release build needs no graphics tools. `make -C apps/desktop build-macos-dmg` builds the disk image locally.
- **The old `stormhop.github.io/kurlo/` site now points at the new one instead of competing with it.** It kept serving a full copy of the documentation with a canonical tag naming itself, which is two sites with the same content as far as a search engine is concerned. Every path that existed there now answers with a canonical tag and a refresh to its counterpart on the new domain, and anything unmatched is rewritten from the request path, so old links land on the page they meant rather than a 404. The shim is generated from the built site by `scripts/build-pages-redirect.mjs` and published by a workflow that only runs on request — the set of URLs worth redirecting is the set that was already indexed, so it does not need to track new pages.
- **The site has its own domain and its own server: `kurlo.dev`.** `stormhop.github.io` carried no brand, and the two links that pointed at it — in the README and in the cookie-sync dialog — used different bases, so one of them resolved to nothing. Every reference now reads from `apps/web/site.config.mjs`, which `astro.config.mjs`, the structured data and a generated `robots.txt` all share, so the host is stated once.
- **Deployment moved from GitHub Pages to nginx on a VPS behind Cloudflare.** The site is built in CI, never on the server, then rsynced into a timestamped release directory before a symlink is flipped, so going live is atomic and rolling back is one command. The workflow names no host: the address, the deploy key and the pinned host key all come from Actions secrets, because an origin address published next to the site it serves would make proxying the domain pointless. Provisioning, the nginx site and TLS issuance live in a private infrastructure repository.

### Fixed

- **Importing a `.env` file broke values with backslashes.** `"C:\\new\\tmp"` came in with a line break and a tab in place of `\n` and `\t`, because escapes were undone one kind at a time. Each escape is read once now, so Windows paths survive.
- **`kurlo run` crashed on a very large `--iterations`.** It reserved memory for every result up front and failed before sending anything; it now stops normally, for example at the first failure with `--bail`.
- **Swift snippets broke on a multipart field name with a backslash or quote.** Names and file names are now encoded as browsers encode them — `%22` for a quote, `%0D%0A` for a line break.
- **The cookie-sync dialog's guide link opened the top of the cookies page**, leaving you to scroll past the jar documentation. It now opens *Connecting a browser*.
- **`robots.txt` advertised a sitemap at a hard-coded address**, which would have gone stale the moment the site moved. It is generated from the build's own `site` and base.
- **The documentation sidebar's "Releases" link, and the `downloadUrl` in the site's structured data, pointed at the repository root rather than the releases page.**
- **An unset `KURLO_SITE_URL` repository variable built the site with no canonical host at all.** GitHub Actions passes an unconfigured variable through as an empty string, which is not nullish, so the `??` fallback never fired and `site` became empty. Empty values now count as missing.

### Security

- **The client key passphrase was stored in plain text by *Save as default*.** The default request settings live in the app's local web storage, and the passphrase of a client certificate key went there with them, although a workspace keeps the same passphrase out of its files. Defaults no longer include it, and a passphrase an earlier version stored is removed on the next launch.

## [2.1.0] - 2026-10-03

### Added

- **Kurlo opens on the request editor.** Kurlo used to reopen the screen the last session ended on, so one look at the Git page meant starting there every time after, and a workspace with no requests started on the workspace overview. It now opens your tabs on the request editor, or a new unsaved request when there are none. *Settings → General → On launch* brings the old behavior back as **Where you left off**, or always starts on the **Workspace overview**. A workspace with a missing folder or broken YAML still opens where it can be fixed.
- **Browser emulation marks the response headers page code cannot read.** On a cross-origin response with *Enforce CORS* on, the Headers tab tags every header a browser hides from `fetch()` — anything outside the CORS-safelisted few unless the server names it in `Access-Control-Expose-Headers`, and `Set-Cookie` always. The classic case is `X-Total-Count` arriving on the wire and reading as `null` in the app. The headers are still shown, and scripts still see all of them.
- **Mixed content.** A page served over HTTPS cannot fetch `http://` or open `ws://`, except to `localhost`, a loopback or private IP literal, or a `.local` name. With *Enforce CORS* or *Enforce CSP* on, Kurlo blocks such a request before it leaves the machine; with emulation alone it sends it and warns.
- **Local Network Access.** When a page on a public origin reaches a loopback or private address — a dev server on `localhost`, a device on the LAN — Kurlo warns that Chrome first asks the user for permission, or refuses outright when the page is not served over HTTPS. The address is the one Kurlo actually connected to, so a public name that resolves to `192.168.x.x` counts.
- **Zoom.** `Cmd/Ctrl =` and `Cmd/Ctrl −` make the whole window larger or smaller — text, buttons, fields, icons, panel widths and the code editor together — from 80% to 150%, and `Cmd/Ctrl 0` goes back to 100%, as in Postman. On macOS the same commands are in the new **View** menu as *Actual Size*, *Zoom In* and *Zoom Out*; the command palette has *Zoom in*, *Zoom out* and *Reset zoom*. The size is remembered, and sidebar, code panel and column widths you dragged keep their proportions at every size.

### Changed

- **One type and control scale across the app.** Text came in 21 sizes and 9 weights, and the same kind of button was 26, 30, 32 or 36 pixels tall with 11 to 13 pixel labels depending on the screen it sat on; dialog titles were 14, 15 or 18 pixels. Every screen now draws from one set: six text sizes (captions, labels, body, titles, section headings, page headings, plus a small size for badges and counters and one for code), three weights, and four control heights — compact buttons, toolbar buttons and menu items, form buttons and fields, and the address bar with *Send*. Buttons and tabs use the same medium weight, so a button no longer looks heavier on one screen than on the next, and fields beside a button share its height.
- **Corners, focus rings, shadows and segmented controls match everywhere.** Corner radii follow five steps instead of eleven, every focused field shows the same ring, menus and popovers share one shadow — lighter in light themes — and dialogs another, and segmented switches such as the Git sign-in method, the conflict view and the theme mode look like the rest.
- **Spacing follows one scale.** Paddings, margins and gaps used 33 different values, odd ones like 7, 9, 13 and 14 pixels among them, so neighbouring panels and dialogs sat a pixel or two apart. They now step through twelve sizes from 2 to 48 pixels, and text that lines up under an icon — in Settings cards and schema errors — is placed from that icon's size, so it stays aligned at every interface size.
- **Buttons, menus, fields and dialogs are the same component everywhere.** The same kind of button had 17 backgrounds, 17 hover styles and three corner sizes across screens, fields came in six heights and four backgrounds, menu items had ten paddings, and dialogs used three background colours and three header layouts. Kurlo now draws them from one set: buttons in primary, secondary, quiet, danger and dashed styles at five sizes; one field style with focus ring for inputs and dropdown triggers, a borderless variant inside tables; one menu and menu item; one segmented switch; one tab bar; one selectable card; one dialog frame with the same title size and close button. Destructive actions such as *Delete collection*, *Clear all cookies* and *Disconnect* use the theme's danger colour instead of a fixed red, and the colours of statuses, SSE event badges and Git states follow the theme as well, so monochrome and pastel themes stay consistent.
- **Dialogs dim the window the same way.** Behind Settings, Cookies, the command palette and confirmation dialogs the window was darkened by five slightly different shades; one is used now, lighter in light themes.
- **The last native and one-off controls are gone.** The Socket.IO *Ack* option, *Use PKCE* and the cookie flags were the system's own checkboxes, the API key *Add to* choice used system radio buttons, the proxy and body-type switches and the runner's *Run in parallel* toggle were separate copies of the standard ones, and the WebSocket and Socket.IO message bars put the large address-bar *Send* beside small controls. They all use the shared checkbox, segmented switch, toggle and button now; the checkmark and toggle knob take the theme's on-accent colour, so they stay visible on light accents such as Nord's. WebSocket, Socket.IO and gRPC settings offer *Reset* and *Save as default* like HTTP — the old *Save* only stored the default too — and labels such as *Bearer token*, *Query editor* and *Postman collection* use sentence case like the rest of the app.
- **Empty states share one layout.** History, environments, examples, cookies, the mock server, Git, the runner and the realtime panels each laid out their "nothing here" message differently, and in History the *Clear filter* button sat right against the text. They now use one title, one hint and one spacing above the action.

### Fixed

- **Scrolling a large response fast showed an empty pane.** A body long enough to be drawn a screen at a time — `jsonplaceholder.typicode.com/photos` is 35,000 lines — went blank while its scrollbar was dragged, showed its cut-off edge on a fast trackpad flick, left the line numbers behind the text, and flashed on `End` or `Cmd+↓`, because the browser scrolled before the lines for the new position were drawn. Kurlo now scrolls such a body itself, the way code editors do: the scrollbar, the wheel and trackpad, and the arrow, page, `Home`, `End` and `Cmd+↑/↓` keys move the view and draw its lines in the same frame.
- **CORS checks stopped at the first redirect.** A same-origin request redirected to another origin skipped CORS entirely, a cross-origin redirect response was followed without its own `Access-Control-Allow-Origin`, and no preflight was sent to a new origin reached by a redirect. Kurlo now applies the browser's rules on every hop: the redirect response must pass CORS, a non-simple request is preflighted at the new origin, a chain that leaves one cross origin for another sends `Origin: null`, cookies are dropped once the chain leaves the page's origin without *Include browser credentials*, `Authorization` is removed when the origin changes, a `Location` carrying a username or password is refused, and `Sec-Fetch-Site` stays `cross-site` for the rest of the chain. Methods follow the browser too: a `302` keeps `PUT` and `DELETE` and only turns `POST` into `GET`, and a `303` drops `Content-Type` along with the body, so it no longer triggers a preflight of its own. SSE follows the same redirect rules.
- **Some request headers counted as CORS-safelisted when a browser would preflight them.** Kurlo looked only at a header's name and, for `Content-Type`, its media type. It now checks the value as the Fetch standard does: at most 128 bytes, no characters such as `"`, `(`, `:` or `@`, only language-tag characters in `Accept-Language` and `Content-Language`, a single `bytes=N-` or `bytes=N-M` in `Range`, and no more than 1 KB across all of them. `Range: bytes=-500`, a quoted `boundary` or a long `Accept` now preflight, as they do in Chrome.
- **Global variables never reached `{{...}}`.** A value from **Environments → Globals** was left in the request as a literal `{{name}}`, so the send failed with *unresolved variable*. Globals now resolve as the lowest scope — a collection or environment value with the same name still wins — and show up in the variable autocomplete. In the Collection Runner, a global one request writes is used by the requests after it.
- **A value stored by a pre-request script came one send late.** Templates were filled in before the script ran, so `pm.environment.set("token", ...)` followed by `Authorization: Bearer {{token}}` sent the previous token — or the literal `{{token}}` on the first send. Kurlo now resolves the request again after the script, in the app and in `kurlo run`, while the script still reads the request it was given and keeps its own `pm.request` edits. A secret the script writes is masked in the trace and the script log like any other.
- **Redirects dropped the `Authorization` header on the same host.** With *Follow Authorization header* off — the default — even `/api` → `/api/` lost the token and came back 401, and turning the setting on still dropped it on another host. A redirect on the same host now keeps the header, the setting keeps it across hosts as documented, and a redirect from HTTPS to plain HTTP always drops it.
- **The Collection Runner hid the data row from scripts.** `pm.iterationData.get(...)` returned `undefined` and `pm.info.iteration` and `pm.info.iterationCount` stayed `0` in a data-driven run from the app; only `kurlo run` passed them. The runner now hands each request its row, its 1-based iteration and the total.
- **Variables with non-Latin letters, spaces or colons were never filled in.** `{{токен}}`, `{{api key}}` and `{{api:key}}` were sent as written although the editor showed them as known. Any name without `{` or `}` resolves now, as in Postman, and autocomplete offers them.
- **`kurlo run` did not resolve a variable built from other variables.** A `baseUrl` of `{{scheme}}://{{host}}` worked in the app but reached the CLI as `{{scheme}}://...`; the CLI now resolves nested values the same way.
- **A request timeout of `0` still stopped at 30 seconds.** The documented way to switch the timeout off fell back to the default, and the field would not go above 5 minutes, so *Send and Download* of a large file could not finish. `0` now waits as long as the server takes, in the app and in `kurlo run`, and the field has no upper limit. A request that sets no timeout still stops after 30 seconds, or after its collection's default.
- **The mock server replayed compressed examples unreadably.** An example captured from a gzip response kept its `Content-Encoding: gzip` header but stored the decoded body, so every client of the mock failed with *invalid gzip header*. The mock no longer forwards `Content-Encoding`.
- **A `POST` to a streaming endpoint hit a dead end.** An endpoint that answers with `text/event-stream` — the streaming mode of most LLM APIs — was refused with *Switch to SSE mode*, but the `SSE` method only subscribes with a bodiless `GET`. Any method other than `GET` now reads the stream to the end and shows the raw events as the response.
- **A quiet WebSocket dropped after 90 seconds.** With keep-alive pings turned off (`-1`, as the docs suggest for servers that dislike them) or set above 90 seconds, a connection with no traffic was closed by a fixed read deadline. The deadline now follows the keep-alive interval and is off when pinging is off.
- **Handshake headers copied from DevTools broke WebSocket and Socket.IO connections.** `Sec-WebSocket-Key`, `Sec-WebSocket-Version` and `Sec-WebSocket-Extensions` failed the connection with *duplicate header not allowed* and then retried in a loop. Kurlo now leaves them out, says so in the message list, and connects.
- **A hand-written `Content-Type: multipart/form-data` broke form bodies.** It replaced the header Kurlo generates, so the boundary went missing and the server could not read the form. Kurlo now sends the boundary of the body it built, and warns when it replaces one you typed.
- **Socket.IO events carrying binary data never appeared.** Binary events and binary acknowledgements — anything sending a `Buffer` — were dropped. They show up now, with each attachment as `{"_binary": "<base64>", "size": n}`.
- **Pasting a cURL command lost or changed the body.** `-d a=1` became a `text/plain` body instead of the urlencoded form curl sends, `--json` was ignored and the request went out as a bodiless `GET`, the `$'...'` quoting that Chrome's *Copy as cURL (bash)* uses for bodies with quotes or non-ASCII text came out garbled, `-d @file` sent the literal text `@file`, and `-b` beside a `Cookie` header produced two `Cookie` headers.
- **Generated code snippets did not run.** The HTTPie snippet left the URL and headers unquoted — `&` in a query string or `Bearer <token>` split the command — and sent the body as a JSON field instead of raw. PHP and Kotlin strings expanded `$`, which broke GraphQL queries such as `query($id: ID!)`, and Ruby expanded `#{...}`. Swift and Rust escapes now use their own `\u{...}` form, a urlencoded body carries its `Content-Type`, custom methods work in C#, Ruby and Rust, and multipart and file bodies are generated for every language instead of being dropped.
- **Arrow keys in a response or a dialog switched the request.** With a response body focused, `↓` scrolled it and opened the next request in the sidebar at the same time, `←` collapsed its collection, and `Backspace` offered to delete the request; the arrows in Settings, menus and tab bars reached the sidebar the same way. The sidebar's arrow and `Backspace` shortcuts now act only outside responses, dialogs, menus and tab bars.
- **Arrow keys in Settings skipped a section.** `↓` from *Theme* went to *Shortcuts* instead of *Proxy*, because the list moved once for each of two key handlers. It moves one section at a time now.
- **The Collection Runner's checkboxes looked cleared during a run.** While a run was in progress every selected request showed an empty box. They stay checked and dimmed now, at the size of every other checkbox.
- **Response search counted matches it did not highlight.** A search across a key and its value, such as `name": "al`, reported a match but highlighted nothing, so *next match* went nowhere. Such matches are highlighted now.
- **Server-sent events were parsed loosely.** An event with an empty `data:` line was dropped, an event's id did not carry over to the events after it, and streams using bare carriage returns or starting with a byte-order mark lost events. The parser now follows the event-stream specification; an event-only block is still shown, which helps when debugging.
- **Force push could overwrite a teammate's work.** Kurlo fetches when a workspace opens, and after a fetch `--force-with-lease` no longer protects commits the fetch downloaded. Force push now also passes `--force-if-includes`, so it refuses while the remote holds commits your branch has not taken in.
- **Common Postman script helpers were missing.** `pm.variables.replaceIn`, `xml2Json`, the legacy `tests["..."]` object, `responseBody`, `responseCode`, `responseHeaders`, `responseTime` and `postman.setEnvironmentVariable` / `getEnvironmentVariable` / `setGlobalVariable` and friends now work, so older collections run without rewrites; `postman.setNextRequest` says why it is not supported.
- **OpenAPI import ignored servers set on a path or an operation.** Such requests went to the document's `{{baseUrl}}`; they now use their own server.

## [2.0.3] - 2026-10-01

### Changed

- **A new request opens straight away as HTTP.** The `+` in the tab bar, `Cmd/Ctrl N` and **Add request** no longer stop at a dialog asking for the protocol — almost every new request is HTTP. Other protocols are in the picker at the start of the address bar, which now also works on a saved request until it has a URL, and in the command palette as **New GraphQL request**, **New WebSocket request**, **New Socket.IO request**, **New gRPC request** and **New MCP request**.
- **Shortcuts are drawn as keys.** Settings, the command palette, the workspace overview and the hints show each shortcut as keycaps — `⌘ ⇧ ⌥` on macOS; `Ctrl`, `Alt`, `⇧ Shift`, `↵ Enter` and the Windows logo on Windows.
- **The Windows installer no longer asks for administrator rights.** Kurlo installs for the current user into `%LOCALAPPDATA%\Programs\Kurlo`, so there is no UAC prompt, and the in-app updater can replace the app — an install in Program Files could not update itself without elevation. If an older all-users copy is found, the installer offers to remove it; your data is kept. The MSIX package drops the network capabilities it declared, which a full-trust desktop app does not use, so App Installer lists only the one it needs.
- **The Windows icon fills its space.** The program, installer and MSIX package used the macOS artwork, whose tile sits inside a wide transparent margin, so Kurlo looked noticeably smaller than other apps on the taskbar and in the Start menu. Windows builds now carry their own edge-to-edge icon.

### Fixed

- **Some text kept the previous theme's colour.** Text that inherited its colour from the page — the *Mock server* heading among it — stayed the colour of the theme Kurlo started with, so switching from a light theme to Nord left it black on a dark background. It follows the current theme now.
- **Buttons on light accents were hard to read.** Nord, the dark Catppuccin flavours, Dark Pastel and Dark Monochrome drew white text on their pale accent colour — *Send*, *Create*, *Start server* and the like. Those themes now use dark text on accent buttons, and muted text in Light Monochrome, Catppuccin and VS Code Dark, as well as the inactive choices in Settings, is easier to read.
- **Some shortcuts never fired on Windows and Linux.** Defaults with two modifiers — *Reopen closed tab* (`Ctrl+Shift+T`), *Toggle right sidebar* (`Ctrl+Alt+\`), *Switch to next/previous tab*, *Force close tab* — were stored with the modifiers in a different order than the keyboard reports them, so pressing them did nothing. They work now, and Windows and Linux list modifiers in the usual `Ctrl` → `Alt` → `Shift` order.
- **Shortcuts stopped working on a non-Latin keyboard layout.** With a Russian or other Cyrillic layout active, `Ctrl+N`, `Ctrl+K` and every other letter shortcut did nothing, because the key arrived as `т` or `л`. Shortcuts now follow the physical key on any layout, and Option-letter shortcuts on macOS work the same way.
- **`Cmd/Ctrl+Enter` in a WebSocket or Socket.IO message dropped the connection.** It sent the message and then also ran *Send request*, which disconnects a live socket; in a gRPC message it invoked the method twice. It now sends once, and follows the send shortcut if you rebind it.
- **Shortcut hints ignored your own bindings.** The search box, palette footer, response placeholder, Settings and tooltips kept showing the default keys after a shortcut was rebound. They show the current binding now, and a Windows-key or Super-key binding is shown as such instead of as `Ctrl`.
- **Full release notes did nothing.** The link in *What's new* never opened; it opens the release page in the default browser now.
- **Updating the MSIX install of Kurlo failed with a permission error.** Windows keeps a packaged app read-only under `WindowsApps`, so the in-app updater could never replace it and reported *Kurlo does not have permission to replace the app*. Kurlo now recognises that it runs from the Windows app package and, instead of trying to replace itself, offers the new `.msix` for this machine's architecture — *Download* in the update notice and *Download update* in Settings open it, and App Installer upgrades Kurlo in place. Automatic installs stay off for the packaged app.

## [2.0.2] - 2026-10-01

### Added

- **Kurlo runs on Windows on Arm.** Releases now carry an Arm64 installer and MSIX package beside the x64 ones — `kurlo-<version>-windows-arm64-installer.exe` and `kurlo-<version>-windows-arm64.msix`. The x64 installer refused to start on a Snapdragon laptop with *This product can't be installed on the current Windows architecture*; the Arm64 build runs natively rather than under emulation, and updates itself from its own signed `windows-arm64` package. ([#34](https://github.com/stormhop/kurlo/issues/34))
- **A middle click closes a tab**, as in a browser. It works on request tabs and on the Runner, Git, Mock, collection and History tabs; the Overview tab stays put. A tab with unsaved changes still asks first.

### Fixed

- **Enter in the URL field did nothing.** The address bar swallowed the key — it is a multi-line field, so the newline was blocked — without sending anything, and only `Cmd/Ctrl Enter` worked. Enter now sends the request, or connects a WebSocket, Socket.IO or SSE request. It does not cancel a request already in flight or drop a live connection, and it still picks a suggestion while the variable list is open.

## [2.0.1] - 2026-10-01

### Fixed

- **An update on macOS left the old icon behind.** The updater replaced only the program inside `Kurlo.app`, so the icon, the version Finder and *About This Mac* show, and the app's declared macOS requirement stayed as they were on the day Kurlo was first installed — restarting the Dock could not help, because the old icon was still the one in the app. Releases now publish the whole signed app as well, and an update swaps the app's contents in one step, keeping the previous version if anything goes wrong. A copy that was updated the old way repairs itself the next time it starts: it fetches the signed app for its own version and puts the missing pieces back, so the new icon appears from the following launch.
- **Every release called itself 1.0.0 to the operating system.** The release build stamped its real version into the program but never into the app's own description, so Finder and *About This Mac* on macOS, and the file properties and *Apps & features* on Windows, showed 1.0.0 whatever version was installed. They show the actual version now.

## [2.0.0] - 2026-10-01

Kurlo 2.0 is a new look — the Graphite design, from the window chrome to every screen, menu and dialog — plus MCP requests, a command palette, a page for each history entry, the last run of each collection, and environments side by side. It needs macOS 12 or later.

### Added

- **A command palette.** `Cmd/Ctrl K` still finds a saved request by name, URL, method or collection, and now also runs Kurlo's commands from the same box: send, save, duplicate or rename the open request, copy it as cURL, create a request, collection or environment, import, jump to history, the runner, the mock server, Git, cookies or settings, show or hide the sidebar and the code panel, put the response beside or below the request, switch theme. Arrow keys move through the list; a leading `>` lists commands only; every command bound to a shortcut shows it, including one you reassigned.
- **A page for each history entry.** Clicking a row in History opens what was sent — method, URL, headers, auth type and body — next to what came back: status, time, size, and the stored response in the same viewer as the response panel. It links back to the request it came from, copies the request as cURL, deletes the entry, or opens it in the editor. It is a tab of its own, so the request you were working on stays where it was.
- **Each collection remembers its last run.** The runner shows a collection's most recent results — with when it ran — as soon as you open it, instead of an empty page, and the collection's own page sums it up in one line that links there. Runs are kept in the encrypted local profile, not in the workspace YAML, so they never reach Git.
- **MCP is a request type.** Kurlo can call a [Model Context Protocol](https://modelcontextprotocol.io) server the way it calls anything else — point it at the endpoint, press *Discover*, pick a tool, fill the arguments, send. The protocol's `2026-07-28` revision is stateless: no handshake, no session, every call a single HTTP POST. That is what makes this a request rather than a subsystem, and it is why an MCP call can be saved in the workspace, diffed in review, run by the collection runner and asserted on by a test script, alongside the REST endpoints next to it. `kurlo run` picks them up in CI with no new flag.
- **The wire is a first-class view, not a debug pane.** Every other MCP client exists to hide the protocol from a model; when a tool call fails inside an agent you are told the tool failed. Kurlo shows the JSON-RPC envelope it sent, the `Mcp-Method` / `Mcp-Name` / `MCP-Protocol-Version` headers it mirrored into HTTP, the individual frames when the server answered with a stream, and the progress notifications that arrived before the result — beside the timings, TLS and redirect timeline it already collects for every request.
- **Discovery asks only what the server says it has.** `server/discover` first, then `tools/list`, `resources/list` and `prompts/list` for the declared capabilities alone. Choosing a tool seeds the arguments editor from that tool's own input schema, and the arguments are checked for being a JSON object before anything leaves the machine.
- **Kurlo checks the server against its own promises.** When a server publishes an `outputSchema` and then sends `structuredContent` that contradicts it, the mismatch is reported as a warning and the content is still shown — the server is at fault, not the person reading it. A tool whose `x-mcp-header` annotations the specification forbids is refused with the reason named, rather than silently dropped from the list the way a conforming agent client drops it.
- **The protocol owns its headers.** `Mcp-Method`, `Mcp-Name`, `MCP-Protocol-Version` and `Mcp-Param-*` are derived from the call, including the `=?base64?…?=` encoding a name or parameter needs when it is not plain ASCII. A hand-written header of the same name is replaced and you are told, because a server must reject a request whose headers and body disagree.
- An `input_required` result — the server asking for more before it can finish — is carried back whole, with the schema it asked against and the opaque state to replay, and a retry sends the answers as `inputResponses`.
- Auth, proxy, client certificates, redirects, cookies and the response cap are the ordinary HTTP ones. An MCP call is an HTTP request and carries the same settings, so signing in to a remote server is the OAuth flow Kurlo already has.
- **Discover changed its own label while it worked**, so the button resized and dimmed at the same time and read as a second, ghostly button flashing behind the first. It keeps its label and a reserved width now, and says it is working the way the rest of the application does — with a spinner beside the text it already had.
- **The URL field filled a fraction of the bar.** The request bar is a three-column grid whose first column holds the HTTP method picker; MCP has no method picker, so the URL landed in that column and shrank to its own content while the space to the right of Send stayed empty. It uses the two-column layout WebSocket, Socket.IO and GraphQL already use, and the placeholder names what belongs there — the MCP endpoint, not a cURL command.
- The panel is built from the application's own parts rather than a private set: the field labels, the select and the secondary button are the ones every other panel uses, at the same height, radius and type size, and the response side is the response bar, mini-tabs and placeholders that gRPC and HTTP already share. The shared select picked up two fixes on the way: **it measures the space it has and scrolls inside it, opening upwards when there is more room above**; and it **closes when you click away or press Escape**, where before it only closed when focus happened to move somewhere focusable, so a menu could sit open over the panel behind it. Both were already wrong everywhere — the MCP method list, at seven entries in a short pane, is simply the first one that made them obvious.

- **Not in this release**, and named rather than left to be discovered: the **stdio** transport, so a server launched as a local command cannot be reached yet — that needs process supervision and a consent model for running arbitrary commands, and it is the larger half of the work. Also out: protocol revisions before `2026-07-28`, `subscriptions/listen`, and sampling — a server asking Kurlo to run a model inference is asking Kurlo to have one, and it declines with a reason you can see.

### Changed

- **Kurlo needs macOS 12 Monterey or later**, up from 10.13 in the app bundle and 11 in the docs. The new design uses colour mixing that the system WebKit has only since Safari 16.2; on an older WebKit parts of the window lost their colours, so the app now declares what it actually needs. Windows and Linux are unchanged.
- **The default Dark and Light themes are Graphite now.** Neutral greys with a trace of blue replace the flat `#1a1a1a` / `#444` pair, whose borders were louder than the content they framed. The sidebar sits a step darker than the editor instead of a step lighter, borders drop to a hairline, and colour is kept for text that carries meaning — methods, status codes, variables — with the accent fill reserved for the primary action. POST reads amber in both themes, where it used to be blue in one and purple in the other. The other theme variants are untouched.
- **Geist and Geist Mono are bundled.** The interface asked for Inter without shipping it, so it rendered in whatever the system fell back to and looked different on every machine. Both faces ship with the app, Cyrillic included, and work offline.
- The native window background, the Windows title bar and the startup screen use the same colours, so there is no flash of the old palette while the app loads.
- **Tables lost their spreadsheet grid.** Params, headers, form and URL-encoded bodies, gRPC metadata, environment and collection variables no longer draw a rule between every column, and their headers are written as words (*Key*, *Value*) instead of shouted in capitals. Columns are separated by space; the resize handle shows as a short tick between header labels and turns into a full-height line only while you drag it. Checkboxes are drawn by Kurlo rather than the system, so they match the theme, and the blank row at the bottom shows an empty box instead of a dimmed tick that looked switched on.
- A disabled query parameter or header now looks disabled — muted and struck through — the way a disabled form field or variable already did.
- **The method is part of the address.** The request type used to sit on its own row above the URL (`HTTP ▾`) with the method in a second picker beside the address, two controls for what is one decision. There is now one picker at the start of the address field: the HTTP methods on top, GraphQL, WebSocket, Socket.IO, gRPC and MCP below. On a draft, picking `POST` while the request is a WebSocket switches it back to HTTP. A saved request keeps its protocol as before; the picker then offers the methods and says why the other protocols are missing, instead of offering choices that do nothing. The editor starts one row higher for it.
- **An activity rail replaces the logo block and the icon cluster.** The sidebar used to open with a large logo and three rows labelled `HTTP`, `ENV` and `HIS`, and the search bar carried four unlabelled icons for the runner, the mock server, cookies and settings. They now live in one narrow column of icons on the far left: collections, environments and history switch the sidebar; runner, mock server and Git open their views; cookies and settings sit at the bottom. Every control keeps its name, so it answers to the same shortcuts and reads the same to a screen reader. The rail stays when the sidebar is hidden — choose a view there and the sidebar comes back — and it shows when the mock server is running and how many files Git has changed.
- With four buttons gone from the search bar, the search field keeps its label down to a narrower window than before.
- **The tabs moved into the title bar.** The workspace switcher and search had a row of their own and the open tabs, environment and code toggle had a second one under it. They share a single row now — workspace, then the tabs, then search, save, environment and the code panel — so the editor starts about 45px higher. The space between and after the tabs is still title bar, so the window drags from there on macOS and Windows; the tabs and the menus that drop from the row do not. `+` sits right after the last tab, as in a browser, and when the tabs overflow the one you are working on is scrolled into view.
- As the window narrows the row gives way in a fixed order so the tabs are never squeezed out: search folds to its icon (`⌘K` still opens it), then the environment name truncates, then the workspace switcher folds to its icon, and at the narrowest the environment picker shows only its icon. Every folded control keeps its full name in a tooltip.
- **More of the title row goes to tabs.** Overview is its home icon and with no environment selected the picker is its icon alone — each keeps its name in the tooltip and for screen readers. Search takes whatever room the tabs leave, up to 360px with its label and shortcut, and is the first thing to shrink when tabs need the space, down to its magnifier. Tabs shrink to about 88px before they start to scroll, an inactive tab's close button appears over its edge on hover instead of holding space, and once the tabs no longer fit a ⌄ button lists every open tab to jump to.
- **The workspace home is lists, not cards.** It used to open with a blue `WORKSPACE` label, three buttons, a boxed notes field and a list of quick actions — nothing about the workspace itself. It now says what the workspace holds and where it is stored, then lists the requests you last sent from it (newest first, with the status each got; click to reopen) and its collections with their request and folder counts. Beside them, *Start* collects the ways to begin — with the real shortcut where one is set, including one you have rebound — and *Notes* keeps the workspace notes. An empty workspace gets a short first-run panel pointing at a new request or an import. No number on the page is invented: collections show no "last run" because runner results are not kept per collection.
- History entries now remember which saved request they came from. The copy of the request in each entry has an id of its own, so until now a history row could not lead back to it; entries written before this change simply do not appear under *Continue where you left off*.
- Sidebar headings (*Collections*, *History*, *Pinned*) and the label above the collection, environment and runner titles are written in sentence case in a quiet grey, instead of small capitals in accent blue. *Request History* is now just *History*, matching its icon in the rail.
- **The response sits beside the request when there is room.** With about 1000px for the editor the request and its response are two columns, split by a divider you can drag (or move with the arrow keys); a narrower window stacks them as before. The request editor's own layouts — the body-type control, the compact table — now follow the editor's width rather than the whole window's, so they fold at the right moment in a half-width column.
- **The request header says where the request lives.** "Collection / Folder /" comes before its name, and Save and Revert moved there from the title bar: saving belongs to the request, not the window. A clean request shows a grey *Saved*; an edited one a framed *Save*.
- The request and response tabs are grey words with a hairline under the open one instead of filled tabs with an accent bar. Counts are plain grey numbers; a "configured" mark (auth on, a body type set) is a small dot, with the word kept for screen readers. *Authorization* reads *Auth* on the tab.
- The body type is one segmented control (*None · Form data · URL-encoded · Raw · Binary*) instead of a row of radio buttons, and the raw format picker, *Beautify* and the editor gutter lost their accent colour, frames and fill.
- The section bar above key-value tables ("Query Params · 0 active") is gone; *Bulk edit* sits at the right end of the table's header row.
- The response header has two rows — status, time, size and test result with the actions, then the tabs — and the status is coloured text after a dot rather than a chip. On macOS *Send* shows its shortcut.
- **The collection tree is one quiet list.** A filter at the top, then 28px rows with 14px of indent per level — no folder or collection glyphs, no guide lines, no drag grips (rows still drag). Every request kind is a short word in the method column (`GET`, `GQL`, `WS`, `SIO`, `gRPC`, `MCP`): the HTTP methods keep their colours, the other protocols share one muted accent, and the full name is the tooltip.
- **The status bar runs the full width of the window** and says where the workspace is stored and what changed — "feature/x · 2 changed" — without `GIT`/`LOCAL` badges; version and toggles lost their frames.
- **Environments:** the page leads with the name and one line of detail; *Use environment* (or a green *In use*) and *Save* are the only buttons, with rename, `.env` import, export and delete in a ••• menu. The list shows a dot, a name and a count — green for the one in use — instead of cards with three buttons each. The variables table has no card around it.
- **Runner:** the page is the run — the collection's name with *Run* and *Download report* beside it, the outcome as a row of numbers and a pass/fail bar, one row per request with failed checks spelled out, then the requests to run as plain rows. Settings stay in a quieter left column.
- **Environments side by side.** With two or more environments the environment page offers a *Matrix* view: variables as rows, environments as columns, the one in use highlighted. Type in a cell to change that environment's value, click *Not set* to add a variable where it is missing, rename a variable once for all environments, mark it secret everywhere with the lock, and add or delete a variable across the workspace in one go. *Single* is still there, and the choice is remembered.
- **History can be filtered** by URL or name and by status class (All · 2xx · 3xx · 4xx · 5xx). Each row shows the path without the host (`{{baseUrl}}` included), the status as coloured digits and the time.
- **Mock server, SSE, WebSocket and Socket.IO** lost their tinted cards, chips and filled rows: status is a line of text, message kinds are quiet words, direction arrows carry the only colour, and *Disconnect* is a plain button with a live dot.
- **Settings** are rows divided by hairlines instead of filled cards with coloured icon tiles; section headings are sentence case and the theme picker uses the same segmented control as the rest of the app.
- On macOS the rail's divider starts below the traffic lights instead of running through the green one — and with the sidebar open there is no divider at all: a line starting in mid-air under the title row read as a mistake, so the rail and the sidebar are one surface there.
- The sidebar's edge is a hairline. The resize handle used to be a 5px grey band beside the sidebar's own border, with a grip drawn on it; it is now an invisible grab area that shows an accent edge while it can be dragged.
- **Tabs are as wide as their names.** Every tab asked for the same 180px, so with two tabs open a long name was cut to "New R…" while a short one kept spare room — and "Mock" became "Mo…" with the row half empty. A tab now takes what its name needs, up to 200px, and only shrinks when the row runs out of room.
- **A tab's close button no longer sits on top of its name.** On hover it appeared over the last letters, on a grey square that hid them, and turned red on hover as if closing a tab were destructive. Each closable tab keeps a slot for it, so the name ends in an ellipsis before it; the button is a drawn ✕ with no fill until you point at it, and the fill is neutral. The divider beside a hovered or open tab hides with it, and tabs scrolled half out of the row fade into its edge instead of ending in a sliver of a letter.
- History rows keep their columns: an entry without a status code no longer pulls its time under the status of the row above.
- **The Git view matches the rest of the app.** Its three panels are flat columns split by hairlines instead of cards; headings lost their icons and counts their pills; a changed file is its name first with the folder after it (the shared `workspaces/<name>/` prefix is dropped) and a coloured status letter instead of a tinted tile and a shouted `MODIFIED`. Commit is the one filled button — Fetch, Pull and Push are ordinary buttons with their counts as plain numbers, and Discard is quiet until pointed at. The branch picker is plain rows with the current branch marked by an accent edge; *Checkout* and *Track* show on hover. A commit's date moved under its message, so the message is no longer cut to make room for it.
- **Auth:** field labels are sentence case instead of small capitals; the grant type and the client authentication method are the app's own dropdowns instead of a row of radio buttons that ran off the edge and a native `<select>`; *Get access token* is a secondary button, so *Send* stays the only filled one. The auth type reads *OAuth 2.0* — the grant is picked beside it.
- **Scripts:** *Pre-request* / *Tests* is the same segmented control as the body type, with the engine and when the script runs on one quiet line beside it. The `JAVASCRIPT` and `SNIPPETS` labels, the accent line counts (`2L`) and the tinted snippet chips are gone; the snippet row fades at its edge instead of cutting a label in half. The Scripts tab marks a script with the same dot as Auth and Body.
- **Request settings:** no grey header card; its button says what it does — *Save as default* stores these values for new requests, which is all it ever did, since the settings are kept with the request anyway. Switches sit at the right edge without an `ON`/`OFF` beside them, rows are divided by hairlines, the proxy and browser-origin fields look like the other fields, and *Choose file…* is a button, not a full-width bar.
- **Code editors:** the first line's number sits level with its text. The space above the first line belonged to the line itself, so its number rode 10px high and the current-line band covered the gap.
- **Cookies and New request:** the cookie jar's sections are a segmented control, its headings sentence case, *Add domain* and *Turn off* ordinary buttons. The new-request dialog lists the kinds as rows with the same short words as the sidebar (`HTTP`, `GQL`, `WS`, `SIO`, `gRPC`, `MCP`) instead of cards with coloured icon tiles. Dialog close buttons lost their frame.
- **Stream responses** (WebSocket, Socket.IO, SSE) and gRPC and MCP responses use the HTTP response's two rows — the outcome with its actions, then the tabs — so the connection timer is no longer clipped. "1 messages" reads "1 message".
- **Environments:** column headings line up with the values under them, the blank row says *Add variable* instead of showing a made-up `baseUrl` that looked like a real one, and *Globals* lines up with the environments below it.
- The runner shows request kinds as the same short words as the sidebar (`GQL`, not `GraphQL`); *Download report* and *Run 2 requests* are sentence case. General and Theme in Settings no longer share an icon.
- An unsaved tab keeps its kind badge; the unsaved dot sits in the close button's place and turns back into it under the pointer. Search now folds before any tab name is cut.
- The storage item in the status bar no longer turns into a filled pill while the Git view is open, and on macOS the status bar keeps clear of the window's rounded corners.
- **The code panel only shows with a request open.** On the workspace home, environments, the mock server and the other pages it kept showing the snippet of whichever request was last active. It hides there now, and comes back by itself when you return to a request, instead of staying closed.
- **Tab names are no longer cut while the row has room.** Search and the tabs shrank together whenever the title row was full, so the tabs gave up a fraction of a pixel — enough for "Runner" to read "Runn…". Search now only takes the space the tabs leave and folds to its magnifier before a tab shrinks. The Overview tab also stays its icon's width in a narrow window instead of stretching to 80px.
- **Runner:** the numbers read *Requests 2/2* and *Checks 2/2* without repeating the unit, result names are regular weight, folder paths are in the interface font, *Run in parallel* uses the same switch as the request settings, and *Reset settings* is a quiet button.
- **Mock server:** *Start server* and *Stop* are ordinary-width buttons rather than bars across the column, and *Stop* is no longer red; the latency option uses the app's checkbox; the collection dropdown matches the fields below it. A route or log row no longer says its status twice ("Get order · 200 OK" beside `200`), the routes list takes the room it needs so the request log is not pushed halfway down, and an unmatched request's note is plain text beside its amber status.
- Toasts ("Saved as an example", "Downloaded runner report") are neutral panels instead of blue-outlined blue text.
- **No gap between the sidebar and the workspace.** The sidebar's resize handle took a 5px column of its own, painted in the page's backdrop colour; in themes where that differs from the workspace it showed as a strip, and the title row's and the panels' hairlines stopped short of the sidebar's edge. The handle is now an invisible grab area over the edge, the workspace meets the sidebar, and every horizontal line runs to it.
- **Collection settings** read like the environment page: the name and one line of detail, no *Collection* label above it, tabs on a hairline instead of inside a card, sentence-case field labels, the four counts as a quiet row of numbers instead of cards, and *Reset defaults* as a quiet button.
- **Global variables** use the same page layout — a 22px title, the variables table on a hairline, the app's own checkboxes, sentence-case column names, and *Secret* as a quiet toggle.
- **GraphQL:** the schema explorer and the query editor shrink together and stack in a narrow editor; before, the pair scrolled sideways and cut the explorer's text at its left edge. The empty state lost its coloured illustration.
- **Examples and Diff:** the example's status is coloured digits, not a tinted chip; the move, rename and delete buttons show on hover; *Compare with* uses the app's dropdown instead of the system one; the diff summary is plain text with coloured counts, and its actions are quiet buttons.
- **Settings:** shortcut names are sentence case ("Switch to next tab"), their keys are outlined rather than filled, reset appears on hover, and the list lines up with the rest of the panel. The proxy mode and protocol are segmented controls instead of radio buttons.
- **Theme previews are miniatures of Kurlo** — rail, sidebar with coloured methods, URL bar and *Send*, a params table and a highlighted JSON response — drawn from each theme's own colours instead of three grey stripes. The selected theme's tick sits beside its name, where it no longer covers the preview.
- **Settings → Updates** shows the release notes of a new version as formatted sections instead of raw Markdown in a monospace box, and *Install update* is the primary button. **About** shows the app icon, version and platform on one line, and What's new and automatic updates as rows of one list. **Support** is a plain list without tinted icon tiles, and **Advanced data** lost its red warning box and icon — *Import all data* turns red only on hover.
- **What's new** is titled "What's new in Kurlo 1.8.1" instead of a capitalised label over the version, and its sections are marked by a coloured dot rather than a pill.
- **The update notice** in the corner has a hairline border instead of a blue outline, a download icon, and reads "Kurlo 1.9.0 is available".
- **Resolving a Git conflict** no longer tints the ours and theirs columns green and blue, the toolbar red or the current hunk purple: the columns are marked by a dot in their heading, hunk choices by a thin bar, and conflicted files are listed name first. The diff window is titled with the file name, with its folder below, instead of the full path twice.
- The Missing secrets dialog says why the values are missing, and focuses only the first field.
- **Icon buttons are quiet.** Search, copy, save-as-example and download over a response — and the same buttons in the gRPC, WebSocket, Socket.IO and SSE panels — are plain icons that fill on hover, instead of outlined squares that turned blue; search stays filled while it is open.
- **The code snippet panel** lines up with the title row, picks its language from a plain "cURL ⌄" instead of a bold outlined field, and no longer repeats "Code snippet" above the code.
- **Segmented controls in Settings are visible in the dark theme.** The proxy mode and protocol and the Light / Dark / System switch sat on a track the same colour as the dialog; the track is now a step lighter, the selected option lifts off it, and each control is as wide as its options rather than the whole row.
- **The website is graphite too.** The landing page drops the violet and cyan glow and the gradient headline for a flat graphite hero with one blue word; feature cards lose their lilac fill and coloured icon tiles; every documentation screenshot was retaken from the redesigned app, with new ones for an MCP call and the environment matrix. Guides that still pointed at the old layout — the response "in the bottom half", history under the sidebar, a *DEV BUILD* badge, variables that "turn purple" — describe the current one.
- The sidebar and history label `DELETE` and `OPTIONS` requests `DEL` and `OPT`, the way Postman does, instead of cutting them to `DELE…`; tabs and search still spell them out.
- **Every menu reads the same way.** The history row menu, the History header menu, an environment's ••• menu and the environment switcher gained the icons and group lines the collection, folder and request menus already had; the switcher marks each environment with the same dot as the Environments list and the one in use in green.
- **No label shouts any more.** The response timeline's section titles, the cookie editor's field names, the JWT decoder's *Header* and *Claims*, the Git sign-in fields and the MCP result blocks were still set in small bold capitals; they are sentence case like the rest of the app, and MCP content types (`text`, `structuredContent`) are shown as the protocol spells them. Headings and emphasis are semibold everywhere instead of the browser's bold.
- A saved example's header table wraps a long header name in a narrow request column instead of cutting it off.
- **The start-up screen shows the app icon** instead of the old arrows on a violet-to-cyan tile, and its progress bar is the accent colour alone.
- **The workspace switcher** is sized to its list rather than a fixed 320px, and the current workspace is marked with a neutral fill instead of blue.
- Choosing an import or export format offers *Cancel*, not *Discard*.
- **The website and the browser extension use the new icon**, and the social preview image moved to the app's graphite palette.
- **A new app icon:** two offset chevrons — one going out, one coming back — in the brand blue on a light tile, in place of the purple-to-cyan exchange arrows.
- **Sidebar menus read like the system's.** Collection, folder and request menus have an icon per action, the actions in the normal text colour, hairlines between groups (create · manage · delete) and the destructive action last; they also open with a right-click on the row.
- **Headers Kurlo adds itself are folded away** into one quiet line — "3 headers added by Kurlo · Host, User-Agent, Content-Length" — that opens into read-only rows marked with a lock, in the table's own colours instead of blue keys and `auto` chips.
- **A JSON or GraphQL error's card opens below the line**, not above it: on the first lines of a short editor it used to cover the code it was pointing at or run off the top.
- **A mock reload that fails no longer reports the server as stopped.** A reload keeps the port the server is running on — editing the Port field no longer moves a running mock behind your back — and when the reload is refused, the panel re-reads the real status instead of showing *Not running* over a server that is still answering. A reload that arrives while the mock is busy starting or stopping is retried instead of dropped.
- The error card in a code editor closes as soon as you type, instead of showing the old message until the pointer moves; Escape in a dropdown closes only the dropdown; a rejected variable name is kept in the field to fix; a right-click inside the collection rename field gets the normal Cut/Copy/Paste menu; history rows fit `OPTIONS`.
- **No text runs into other text or gets cut mid-word at any window size.** A narrow request column drops the Description column rather than squeezing it under *Bulk edit*, and stacks the auth type over its fields; the response search floats over the body instead of squeezing the status until "200 OK" was cut; the status line and the stream summaries drop their trailing numbers whole when they run out of room; Git lays changes and diff side by side with history below in a narrower window; *Decode* keeps its width.

### Fixed

- **A dropdown inside a labelled field reopened after you picked an option on macOS**, so choosing a collection in the runner left its menu open over the page. The system WebView forwards a click inside a label to the label's first control — the dropdown's own button. Picking an option no longer passes the click on, and the end-to-end suite now also runs in WebKit, the engine Kurlo uses on macOS, which is how this was found.
- **A stored history response over 2 MB could not be read back.** The response was cut at 2 MB after it had been turned into JSON, which left the file unreadable, so *View response* and *Open* reported an error for exactly the large responses you would want to look at again. The body is now shortened before it is stored, the rest of the response is kept whole, and the entry says it was cut.
- **Line numbers keep up while a response scrolls on macOS.** Each number was lifted into its own layer and, in a large response, moved sideways by a script that ran after every scroll event; the system view scrolls on its own thread, so fast scrolling showed code without numbers and a sideways scroll could leave the number column stranded in the middle of the text. A response that wraps now draws its numbers with the text, and a large one keeps them in a single column pinned by the browser itself, so it stays put at any scrolling speed.
- **Switching an existing request to a type that does not have the open tab left the editor blank.** `selectRequestType` reconciles the tab for every other transport but had no MCP branch, so a request switched from HTTP kept `params` — a tab MCP does not have — and the editor showed a tab strip with nothing under it. It now lands on Arguments, keeps a tab both types share, and clears the HTTP body, which an MCP call does not carry.
- **The mock server only answers pages served from this machine now.** It reflected whatever `Origin` a request carried back as `Access-Control-Allow-Origin` and set `Access-Control-Allow-Credentials: true` alongside it, which meant any site open in the browser could read the mock's responses — and the 404 body helpfully lists every route, so it could map the collection first. A mock is built from responses recorded against real APIs; that is not something to hand to a page on another host. Loopback origins are allowed on any port, since a dev app on `localhost:5173` is the client this exists for, and anything else gets a `403` with no CORS headers and a row in the request log naming the origin that was turned away. `Access-Control-Allow-Headers: *` and `Expose-Headers: *` went out with it: a wildcard is ignored on a credentialed response, so the two headers were not doing what they looked like they were doing — the requested headers are now echoed back, and the response names the headers it actually exposes, which is what lets a client read `X-Kurlo-Mock-Example`.
- **An example edited with the mock panel closed was ignored.** The reload lived in an effect inside the panel, so it only ran while the panel was mounted — click a request and edit its example, and the server carried on answering with the version you had just replaced. That is the failure the reload exists to prevent, and it happened in the ordinary case, because editing an example means being in the request editor rather than on the mock tab. It now belongs to the app, and it follows the collection the server is serving rather than the one the panel has selected, so a reload can no longer switch the mock onto a different collection behind your back.
- **A reload threw the request log away and could kill the running server.** Every reload stopped the server and started a new one, which cleared Kurlo's copy of the log; the panel kept its own, but reopening the tab re-read the empty one, so the log the documentation promised survives a reload lasted until you looked at it from somewhere else. Worse, if the port had been taken in the meantime the restart had already torn down a working server. Reloading now swaps the routes on the server that is running — the port never moves, connections are not dropped, and the log is simply not touched. A move to a different port binds the new one before giving up the old one, so a refused bind leaves the mock answering where it was.
- **A request the client gave up on vanished from the log.** When *Reproduce recorded response times* was on and the client timed out during the delay, the handler returned without recording anything — so the one request most worth seeing, the one your client abandoned, was the one the log did not show. It is now listed with the example that would have answered and the reason it never did.

---

## [1.8.1] - 2026-09-12

### Changed

- **One icon, everywhere.** Kurlo had five drawings of its own mark — the app icon, a redrawn SVG in the docs, a second copy as the favicon, a third inlined in the sidebar over a CSS gradient of its own, and a fourth in the browser extension — in three gradients and four corner radii. Every mark is now generated from the icon that ships in the Dock and the installer, so the sidebar, the docs, the favicon and the extension show the same artwork. The launcher icon itself is unchanged.
- **The documentation site was rebuilt around reading.** Starlight's stock type scale set h1 at 42px and h2 at 35px against a 16px body, which reads as a landing page on a page of key bindings; the scale, the rhythm, tables, code, callouts, navigation and the previous/next row are now one system. The landing page is a full-bleed hero the header sits on rather than a dark card floating under a white strip, and search — Pagefind's widget, which Starlight passes through nearly unstyled — matches the rest and keeps the query row in place while results scroll.
- **Documentation screenshots are captured at 2×**, so the app's own text stays legible when a shot is scaled into the docs column, and every one of them was retaken at a single viewport. Dialogs are cropped to themselves rather than shown as a smudge inside a full window.

### Fixed

- **The README and the landing page had drifted behind four releases.** Saved examples, the cookie jar and cookie sync, the response diff and timeline, browser emulation and bulk edit were missing entirely; Digest was described as MD5-only; the landing page named two of the four OAuth grants. Both spelled the keyboard defaults with `⌘`, which is wrong on two of the three platforms Kurlo ships on.
- **`browser-security.png` and `request-settings.png` were the same broken image** — an earlier `scrollIntoView` had pushed the app out of frame, leaving a third of the shot empty — and `request-editor.png` was a duplicate of the response viewer. The FAQ pointed at a `roadmap` issue label that does not exist.
- The privacy page described the cookie-sync bridge but neither of the other two local listeners Kurlo can open, including the mock server, which serves recorded responses to anything on the machine that can reach its port.

### Documentation

- Response examples, the mock server and the Diff tab's example baseline have screenshots for the first time. The mock server panel gained its first end-to-end test along the way.
- `web:check-docs` now guards the two lists most likely to drift unnoticed: every default shortcut must appear in the keyboard reference, and every snippet target in the code-generation guide.

---

## [1.8.0] - 2026-09-11

### Added
- **Sync Cookies is a real feature, not a disabled tab.** The cookie jar had a *Sync Cookies* tab that was hard-disabled since it was drawn — Postman's layout with nothing behind it. It now pairs Kurlo with a browser extension so the session you already have in Chrome, Edge, Brave or Firefox is the session Kurlo sends with, instead of copying a `Cookie:` header out of DevTools after every login.
- **Pairing is a click, not a copy-paste.** The extension finds Kurlo by itself (it scans ports 3199–3203) and asks to connect; Kurlo shows the request with a six-digit code, the extension shows the same code, and approving it hands over a token. Matching codes is what stops anything else on the machine from being approved in the browser's place, and after the first approval the browser reconnects on its own. *Pair manually* with a copyable code stays as the fallback for a non-default port.
- **The transport is a WebSocket, so cookies arrive as they change.** Every cookie the browser sets, updates or clears for an allowlisted domain is pushed within a second; a full snapshot on connect and every five minutes reconciles anything missed while the browser was closed. The allowlist travels the same socket, so adding a domain in Kurlo takes effect at once and removing one stops it being read immediately.
- Cookies flow one way, browser into Kurlo, through three separate gates: a loopback-only listener that is off until you turn it on, an approval you give in Kurlo before any token exists, and a domain allowlist enforced twice — Kurlo refuses cookies for domains you did not list, and the browser only lets the extension read the domains you grant in its popup. A public suffix like `co.uk` is refused with an explanation rather than accepted and quietly ignored. Only extension origins are answered at all; a web page probing the port gets a `403`.
- A snapshot is authoritative for the domains it covers: Kurlo replaces whatever the jar held for them, so signing out in the browser clears the cookie in Kurlo too. Domains outside it are untouched, and a domain the extension could not read is left out rather than reported as empty — which would otherwise read as "the browser has none" and clear it.
- Synced cookies land in the workspace jar you have open and follow you when you switch workspaces. The bridge closes on quit and reopens on the next start if you left it on, keeping the token so a paired browser never needs approving twice. **Disconnect it** mints a new token and drops the browser immediately.
- The extension ships in the repository under `apps/extension` (Chromium manifest plus a Firefox event-page manifest), loaded unpacked.

### Fixed
- **Disconnecting a browser left its extension retrying forever.** Kurlo closed the socket without a close frame, so the browser saw a generic "connection lost" and kept reconnecting with a token that would never be accepted again — the extension sat on *Reconnecting* until someone pressed Forget by hand. Kurlo now closes with `1008` when it disconnects a browser on purpose and `1001` when it is merely shutting down, and the extension treats a socket that never opens while Kurlo still answers as the same signal: it drops the dead token and asks to connect again.
- **A burst of cookies re-read the whole jar once per cookie.** A login that sets a dozen cookies produced a dozen full jar reads and as many store writes queued behind them; the refresh is now debounced, so a burst costs one.
- **A snapshot too large for Kurlo looped instead of explaining itself.** The extension now checks the count and the payload size before sending, and says which way to narrow the allowlist rather than retrying the same oversized push every five minutes. It deliberately sends nothing in that case: a truncated snapshot is authoritative, and would have cleared the cookies that did not fit.
- **A domain the browser was never granted looked like it was syncing.** Kurlo now names those domains in the Sync Cookies tab and marks their chips, instead of showing a healthy connection that silently covers fewer domains than the list suggests.
- **A pairing request could be approved after it expired.** Expiry now wins over a late approval.
- **The Open log folder button in Settings had stopped doing anything.** Wails 2.13 added a URL validator to `BrowserOpenURL` that rejects the `file:` scheme outright — and, for good measure, any path containing a space, which every macOS `Application Support` path has. The call was refused with a line in the frontend log and no error anywhere the user could see it, so the button looked dead. Kurlo now hands the folder to the platform file manager directly (`open`, `explorer`, `xdg-open`), and a failure is reported in the row instead of being swallowed.

---

## [1.7.0] - 2026-09-09

### Added
- **A local mock server, built on saved examples.** Point it at a collection and Kurlo serves every example it holds over HTTP, so a client can be written against an endpoint that does not exist yet — or against the failure cases a real staging environment will not produce on demand. This is what examples were leading to: they already stored the response, the request that produced it, and a path template (`/orders/8123` captured as `/orders/:id`), so the mock is matching rather than a new kind of data. Postman's equivalent lives in the cloud and needs an account; this one is a port on your own machine, serving files that are in your Git history.
- Routing takes the method and the path template, with a literal segment beating a parameter, so `/pets/featured` wins over `/pets/:id` no matter which example was captured first. An example that recorded query parameters only answers requests carrying them, which is how one endpoint serves its empty, its full and its error case from three examples. OpenAPI-style `{petId}` segments match the same way `:petId` does.
- The server binds **loopback only** — a mock made from real recorded responses is not something to put on the network by accident — and answers CORS preflight for any origin, since the first client to hit it is usually a browser app on another port. A request that matches nothing gets a 404 naming the routes that do exist, rather than a bare status.
- **Requests-served log**, live, showing what a client actually asked for and which example answered. The unmatched rows are the useful ones: they are the difference between "my fetch is wrong" and "no example covers this yet". The log is kept on the Go side too, so reopening the tab shows what happened while it was closed.
- **Reproduce recorded latency**, off by default: each example knows how long the real response took, which is a cheap way to see a loading state that a local mock otherwise never shows.
- The mock **reloads itself when you edit an example** it is serving, so the running server never answers with something you already changed. The request log survives the reload, because from a client's point of view the server never went away — and a rename, which changes nothing a client can observe, does not bounce it.
- **Two examples that would answer the same request are called out**, with the losing rows marked in the list. Only the first match ever replies, so without this the second one looks broken rather than shadowed. Examples separated by a recorded query are not flagged: that is the ordinary way to serve an empty and a full case from one path.
- Each route copies **its own URL**, not just the base, and clicking a route — or a matched row in the log — opens the example behind it.

### Fixed
- **Opening a saved request marked it unsaved straight away**, in manual-save mode, without anything being edited. The dirty check compares a serialized fingerprint of the editor against what came back from the store, and it used `JSON.stringify`, which preserves the order keys were inserted in. The normalizer and the editor build the auth object in a different order — `oauth2Audience` sits in a different place in each — so the two strings differed while the data was identical, and the indicator that is supposed to mean "you changed something" lit up on every request you so much as clicked. The fingerprint now sorts object keys, while leaving arrays alone because row order is meaningful: `?a=1&a=2` is not `?a=2&a=1`. Present since the audience field landed, not new to this release.
- **Eighteen styles across the app silently did nothing**, because they named a custom property that was never defined: `--text-1`, `--surface-2`, `--bg-2`, `--input-bg` and `--font`. A `var()` naming a property nothing defines is not an error — the declaration is dropped and the element falls back to an inherited value or a browser default, which reads as a styling oversight rather than a typo. The response panel took the worst of it: the Diff view's added and removed lines never set their own text colour, and the `… unchanged lines` marker had no background at all. Every one now names a real token, the UI font has a `--font-ui` token to match `--font-mono`, and a test scans the stylesheets so a var() that resolves to nothing cannot land again.
- **A request that failed to send crashed the response panel**, replacing the message that would have explained the failure with `TypeError: null is not an object (evaluating 'response.headers.find')`. `HttpResponse.Headers` is a Go slice that is nil on every path where no response arrived — a DNS or TLS failure, a refused connection, an unresolved variable, a bad client certificate, a pre-request script that threw — and a nil slice serializes to `null`, while the generated binding types the field as an array and the history recorder read it on every send. The sender now guarantees an array, and the recorder tolerates its absence so an entry stored by an older build cannot crash the panel either. The practical effect is that you can finally see *why* a send failed.

### Changed
- **The mock server panel and the documentation caught up with the app.** The panel now uses what everything else uses — the runner's two-column workspace shape, the shared select, the method and status badges, and the real design tokens, which is what makes it follow the light theme. Response examples shipped in 1.5.0 with no guide at all and the mock server builds directly on them, so both are written now; three pages that still told readers Kurlo had no mock server are corrected, and Import & export gained the OpenAPI-from-URL flow that landed in 1.6.0.

---

## [1.6.0] - 2026-09-05

### Added
- **Import an OpenAPI or Swagger spec from a URL.** Every import path took a file, so bringing in a spec meant downloading it first — and a spec URL is what teams actually pass around, because it is the one that stays current. **Import collection → OpenAPI / Swagger from URL** takes the link, fetches it, and builds the same collection the file import would: `{{baseUrl}}` as a collection variable, path parameters seeded from the spec, declared security schemes mapped onto each request's auth. The fetch goes through the Go sender rather than the WebView — a spec host has no reason to send CORS headers, and it brings redirect following, the proxy settings a corporate network needs, and the response cap. A link with no scheme is read as `https`, cookies are left out of the request, and the collection is named from the spec's `info.title`, falling back to the host rather than to a generic path segment like `/v3/api-docs`.
- A URL that turns out not to be a spec says which of the several things went wrong, in a dialog rather than a toast that has gone by the time it is read. The one worth naming: pasting the **Swagger UI page** rather than the document it renders is the most common mistake by far, and "could not parse" would send someone looking at the wrong end of it — so that case says so, and names where the document usually lives.

### Fixed
- **An upload went out with no `Content-Length`.** `net/http` works the body length out for itself only for the in-memory reader types, so a binary file body and a multipart body — both streams — were framed `Transfer-Encoding: chunked`. That is exactly what the services people upload to refuse: an S3 presigned `PUT` requires a declared length, so does Azure Blob, and a fair number of nginx and API-gateway setups answer `411 Length Required` and nothing else. Both now declare their exact size. The multipart length is computed from the rows without writing anything, and a test measures a real body against that arithmetic so the assumption it makes about `mime/multipart`'s framing cannot drift silently; a file that cannot be measured leaves the length unknown and streams chunked as before. The same gap left `GetBody` empty, so a `307`/`308` redirect had nothing to replay and abandoned the send — a file body now survives one.
- **The Auth tab silently replaced a header written by hand.** Auth is applied after the header rows, so configuring bearer auth *and* typing an `Authorization` header sent the tab's value and discarded the row — with the row still on screen, looking sent. The precedence is unchanged (it is the safe one to keep), but the response panel now names what was replaced, next to the notice that already explains dropped framing headers. Covers `Authorization` for bearer, Basic and OAuth 2.0, and whatever header name an API key is configured under.
- **AWS Signature v4 signed the path with one URI encoding.** S3 wants exactly that, but every other service asks for the path to be normalised per RFC 3986 and then encoded *twice*. Any path carrying a character that needs escaping was therefore rejected with `SignatureDoesNotMatch` — including the ordinary shape of a Lambda invoke URL, which carries the function ARN, colons and all, in the path. S3 keeps its own rule.
- **A form part's `Content-Type` was lost when a cURL command was pasted.** The parser has read curl's `;type=` suffix since 1.5.0 and the export writes it, but the paste path dropped it while building the rows — the one place that round trip was broken, and the difference between an upload an API accepts and one it rejects on the MIME type.
- **Copying a request as cURL or as a code snippet mislabelled the body.** Only JSON and GraphQL bodies got a `Content-Type`, so an XML, HTML or plain-text body arrived as curl's own default, `application/x-www-form-urlencoded` — a different request from the one that was copied. Every string-payload body type now declares what the sender declares, taken from one table shared by both generators. The body also goes out as `--data-raw`, since `-d` reads a leading `@` as a filename.
- **`-k`, `--max-time` and `--proxy` were discarded when a cURL command was pasted.** Each maps onto a request setting Kurlo already has, so the pasted command produced a request that quietly behaved differently — most of all `-k`, whose entire purpose is that the endpoint's certificate does not verify.
- **A second value for a query parameter already in the URL was dropped.** Folding the URL's query into the params table deduplicated by key alone, so `?tag=a` in the URL with `tag=b` in the table sent only `tag=a`. Only the row the two-way sync mirrored — same key *and* same value — is folded away now. Repeated keys are the case the sender goes out of its way to preserve, since the APIs that sign a query string verbatim depend on it.
- **Capturing a response example rewrote the body.** It was parsed and re-serialised even when the redaction sweep found nothing, which is lossy in ways that matter for a file whose whole job is to record what an endpoint really returned: an id past `Number.MAX_SAFE_INTEGER` came back a different number, and a duplicate key collapsed. The bytes are now left alone unless something was actually redacted.
- **A `CR` or `LF` in a multipart field name could inject headers into the part.** Kurlo escapes those, but only on the branch taken when the row names its own `Content-Type`; without one it fell through to `mime/multipart`'s helpers, which escape quotes and leave line breaks intact. Every part is now written through the same escaping.
- **An empty `form-data` or `x-www-form-urlencoded` body was framed on a `GET`.** The raw body types already treated an empty payload on a method that conventionally carries none as no body at all; these two did not.

### Changed
- **Code comments were removed across the repository**, at the maintainer's request. What stays is anything that instructs a tool rather than a reader: `//go:build` and `//go:embed`, `//nolint`, `eslint-disable`, `svelte-ignore`. Each language was cut with its own parser rather than a regular expression — Go through `go/scanner`, TypeScript and the Svelte `<script>` blocks through the TypeScript parser, stylesheets through a CSS scanner that tracks strings — so a `//` inside a string or a regex literal was never mistaken for a comment. Go token streams were compared before and after across every file and are identical, the YAML workflows were parsed both ways and compared as documents, and the generated Wails bindings were left alone because CI checks them against the generator's own output.
- The README no longer understates what is there: OAuth 2.0 lists the Password and Device Code grants added in 1.4.0, the per-request settings mention the proxy, and the scripting section gives the configurable timeout rather than only the 2-second default — and stops listing `require` as disabled two paragraphs after describing what it resolves.

---

## [1.5.0] - 2026-08-19

### Added
- **Response examples.** A saved response, paired with the request snapshot that produced it, kept with the request in the workspace. They document what an endpoint really returns, they are the fixture a test can be written against, and — because they live in the Git-backed YAML — changing one shows up as a reviewable diff, which is something a cloud-hosted example cannot offer. Capture one from the response panel or from a history entry, edit its status and body by hand, and reorder or rename the list from the request's new **Examples** tab. Each example is one file under `collections/<collection>/examples/<request>/`, with the response body in a sibling file named for its media type: a JSON body embedded in YAML is a block scalar no reviewer can read, and as its own `.json` file it diffs line by line. Capturing redacts in three layers — the exact values of secret environment variables, then the same key sweep the export paths use, then a warning for anything credential-shaped that survived — because a response body is the most likely place for a token to end up in a commit.
- **Examples arrive from every import path that carries them**, all of which discarded the data before: Postman's `item.response[]` (both directions), OpenAPI `responses` including a value derived from the response schema when the spec writes none, OpenCollection, and — the richest source, and the one nobody had noticed — **HAR**, which *is* a recording of request/response pairs and was being imported with the response half thrown away.
- **The Diff tab can compare against a saved example**, not just against the previous response. This is what keeps an example from quietly going stale: a response that no longer matches the contract shows up as a diff instead of passing unnoticed. The baseline is chosen per request, and falls back to the previous response if the example it pointed at is deleted.
- **A multipart part can carry its own Content-Type.** Every part went out as `application/octet-stream`, so an API that checks the MIME type of an upload rejected everything Kurlo sent. The value round-trips through Postman, Insomnia, OpenCollection and cURL's `;type=` suffix.
- **`kurlo --version` and `kurlo --diagnostics`.** Both are answered before the window opens, so they still work on a machine where it cannot — and the release now runs the binary it just built and checks the version it reports against the tag. A build whose `-ldflags` stamp did not land still calls itself `dev`, which would leave the updater unable to recognise any newer release.
- **Kurlo keeps a log, and the Support screen can hand it over.** The things worth knowing after something goes wrong — a credential store that could not be reached, a key that fell back to the recovery file — were written to a stdout that a packaged app throws away. They now go to `kurlo.log` in Kurlo's app-data directory, capped and rotated with one previous generation. **Settings → Support** gained **Copy diagnostics** (version, platform, Go, Git, storage mode and credential store — no workspace paths, so it can be pasted into a public issue) and **Open log folder**.

### Fixed
- **An explicit save wrote the previously saved version of the request.** In manual-save mode the store deliberately keeps the last saved version of a request that has unsaved edits — that is what stops a half-typed change reaching disk. But the dirty mark was cleared only after the write finished, so a save the user asked for was still counted as dirty while the file was being assembled: it wrote the *previous* version of the whole request, reported success, and cleared the unsaved indicator. The edit was gone on the next load with nothing saying so. Autosave was never affected.
- **AWS Signature v4 signed a fixed list of headers.** AWS requires every `x-amz-*` header to be part of the signature, so DynamoDB (`X-Amz-Target`), Lambda (`X-Amz-Invocation-Type`) and S3 with any of its option headers rejected every request with `SignatureDoesNotMatch`. The signed set is now taken from the request, canonical values are joined and whitespace-collapsed as the specification asks, and the signature covers the `Host` that is actually sent — overriding the header used to sign a name the server never sees. Signing also stopped reading the whole body into memory: past 32 MB, above every service that requires a signed payload, a large upload streams as `UNSIGNED-PAYLOAD` instead of being buffered whole.
- **A raw body type dropped its `Content-Type` when the text was empty.** Choosing JSON and sending nothing is a deliberate choice — the default body type is "none" — and the servers that validate the header before reading the body answered 415. `GET` and `HEAD` are left alone.
- **Digest auth with no username did nothing at all.** The challenge-response transport is only attached when there is a username, so the request went out unauthenticated and came back 401 with nothing to explain it. It is now an error before the request leaves, like AWS auth with no region.
- **`pm.sendRequest` ignored the request's proxy and client certificate.** It built its own blank transport, so a script logging in from behind a corporate proxy — or against an mTLS endpoint — could not reach it while the request beside it worked. It also returned a partially read body as if it were the whole response.
- **Send-and-Download saved the compressed stream.** Go only undoes gzip, and only when it set `Accept-Encoding` itself, so a request that asked for an encoding explicitly wrote a gzip file under a name like `report.json`. The body is decompressed on the way to the file now, falling back to the raw bytes when the stream is not what it claimed to be.
- **Importing a Postman collection dropped `protocolProfileBehavior` and path-variable values.** A collection that turns off redirects or certificate checking imported as one that does neither, and a URL kept `:id` with the value that fills it discarded — leaving a request that could not be sent. Kurlo has no per-request path variables, so those values are substituted into the URL.
- **The header actions moved when the view changed.** Save and Revert exist only for a request, so opening the runner unmounted them and the buttons that stay — runner, cookies, settings — slid sideways while a gap opened at the right edge. The searchbar's last grid track now takes the slack instead of being sized to its contents.
- OAuth 2.0 built a fresh HTTP transport for every token request and stranded its idle sockets, which a collection run against an OAuth-protected API did once per send.
- **A Git-backed workspace looked like an ordinary folder on a machine without Git.** Kurlo drives Git by running it, and the failure to find the binary was discarded — so `git rev-parse` failing because there is no Git was reported the same way as "this is not a repository". On a stock Windows machine, or a Mac whose Command Line Tools are missing, opening a repository you had cloned elsewhere offered to initialise a new one over the top of it, and every button that followed failed with a raw `exec` error. Kurlo now says which of the two it is, names the fix for that platform, and disables the Git-dependent actions instead of inviting a click that cannot work. A workspace still opens in local mode without Git.
- **An unsaved edit could follow you onto another branch.** A branch checkout refuses to run against local changes, but it read `gitStatus`, which describes the files on disk — an edit made within the autosave debounce is not there yet. So the check passed, Git swapped the files underneath, and the debounce then wrote the pre-checkout editor state into the branch that had just been checked out: an uncommitted change on a branch it was never made on. The same window sat in front of creating a branch, applying a stash, pushing, and resolving, continuing or aborting a merge. Every operation that touches the worktree now settles the editor first — saving the pending write, or dropping it where the operation is what restores the files — through one helper, so this cannot be forgotten one operation at a time.
- **The repository root was reported in Git's shape, not the platform's.** `git rev-parse --show-toplevel` answers with forward slashes everywhere, including Windows, where that path is not comparable to one built with `filepath`.

### Changed
- **CI runs the Go tests on macOS and Windows, not only Linux.** Kurlo ships all three, and the Go side is where the platforms differ — it shells out to Git, resolves paths, and talks to each OS credential store. None of that was exercised until a user hit it. Three tests that assert Kurlo refuses to follow a symbolic link now skip on a machine that cannot create one, rather than failing for a reason that is not about Kurlo.
- **`latest.json` is tested against the code that reads it.** The manifest is written by a Python script during the release and parsed by the Go updater on every installed copy, with nothing connecting the two: a drift in field names or platform keys would stop auto-update everywhere at once, silently, and the release that would fix it is the one those copies could no longer see. The test runs the real script over a fake release and decodes the result with the real parser — including looking up the running platform's own key, which the cross-platform matrix now exercises on each OS.
- **The fatal-error guard is covered by tests.** It is the one part of Kurlo that has to behave correctly at the moment everything else already has not, which is exactly when a bug in it would go unnoticed. The classification — ignored noise, an immediately fatal render loop, and the burst threshold — is now a pure function with tests around it.
- **E2E covers the Git panel and collection import**, next to the existing walkthrough; committing from the Git panel is checked to write the editor's pending edit first, which is the regression above.
- **Durable writes survive a locked destination on Windows.** Every saved file lands through a temporary copy renamed over the target, which is what makes the write atomic. Unix always allows that rename; Windows refuses it while any other handle holds the destination — an antivirus scanner, a backup agent, the search indexer — and reports "Access is denied", so a save that hit that instant simply failed. The rename now retries over a short window, which is exactly the case the cross-platform matrix surfaced on its first run.
- **Kurlo's `.gitignore` entries follow the file's own line ending.** Git checks a workspace out with CRLF on Windows by default, and the managed entries were appended with LF — leaving a file with two kinds of line ending, which reads as a whole-file change the next time anything normalises it.
- **gRPC import paths are compared in the platform's own shape.** A workspace written on macOS and opened on Windows carried forward slashes, so the proto file's own directory was passed to protoc twice.
- **Tests no longer write into the real Kurlo profile on Windows.** They redirected the config directory with the Unix variables only, while `os.UserConfigDir` reads `%AppData%` there — so the suite shared one profile across tests (surfacing as decryption failures) and would have overwritten a developer's own workspace.
- **A manual release checklist** covers what no test can reach: the real installers, the first launch, the update from the previous version, and the uninstall. See `docs/RELEASE-CHECKLIST.md`.

---

## [1.4.0] - 2026-08-13

### Added
- **Request history keeps the response.** An entry used to record only the status line, so there was no way back to what an endpoint actually returned — and the documentation had been promising otherwise. Opening an entry now restores the response into the viewer alongside the request, and a row's ••• menu has **View response** for looking without reopening. Bodies live in their own encrypted files under `history/` rather than in the request store, which is rewritten in full on every save; they are capped at 2 MB, a binary response keeps no body (those bytes do not survive the trip to the interface), and a file is deleted when its entry expires, is deleted, or history is cleared.
- **Variables can be built from other variables.** `baseUrl = {{scheme}}://{{host}}` now resolves, up to a depth of 20, with a circular chain left alone rather than looping.
- **`kurlo run` obtains its own OAuth 2.0 tokens.** Client credentials and password grants are fetched from the token endpoint; Authorization Code and Device Code fall back to the stored refresh token, which is how they are meant to be renewed unattended. One token is shared by every request in a run that uses the same configuration, and a grant that genuinely needs a browser stops the run with an explanation instead of sending unauthenticated.
- **Authorization tab for WebSocket and Socket.IO.** The sender always applied auth to the handshake; the tab to configure it was missing, so the only route to a protected socket was a hand-written header.
- **SSE reconnection and WebSocket keep-alive are configurable.** All three settings were implemented in Go and had no field in the frontend model, so they sat unreachable for two releases.
- **The `Host` header works.** It was grouped with the framing headers and dropped. It now travels through `Request.Host`, which changes the header without changing where the connection goes. The headers Kurlo still refuses to send are named in the response panel instead of disappearing silently.

### Fixed
- **Saving a workspace dropped auth fields.** The workspace writer kept a hand-maintained list of which auth fields belong to which type, and it had not been updated since 1.0. A request set to **Inherit Auth** lost the setting entirely and reverted to sending none; AWS session tokens, the Device Code and Password grants, client-authentication methods, and the private-key-JWT configuration — every OAuth field added in 1.2.0 — were discarded on every save. The YAML is the only copy, so what the writer dropped was gone.
- **Any pre-request script corrupted repeated headers and query parameters.** A script's view of them is a map, which cannot hold two rows sharing a key, and the whole map was merged back afterwards. `?id=1&id=2` went out as `?id=2&id=2` and a disabled row came back enabled — for any request running any script, including one that only logged. Only keys a script actually writes are merged now, following Postman's upsert; rows it never names are left exactly as written.
- **OAuth 2.0 tokens were never refreshed for a request that was not on screen.** The refresh read the editor's own fields, so a collection run against an OAuth-protected API started returning 401 the moment the token expired, and a request set to **Inherit Auth** never refreshed at all. It now resolves the auth the request will actually send and writes the new token back where it came from.
- **Importing an OpenAPI spec produced requests that could not be sent.** Path parameters became `{{userId}}` with nothing defining them, the server was pasted into every URL, and declared security schemes were dropped so every request came in as No Auth. The server is now a `{{baseUrl}}` collection variable, path parameters become collection variables seeded from the spec, and `securitySchemes` map onto the request's auth.
- **Generated code dropped Basic, Digest, OAuth 2.0 and AWS auth.** Only Bearer and API keys reached the snippet, so a copied request came back 401 with nothing to say credentials had been left out. Basic and OAuth 2.0 are emitted in every language; cURL gained `--digest` and `--aws-sigv4`; Digest and SigV4 elsewhere open with a comment explaining what to reach for, rather than looking complete. Copying a request as cURL from the sidebar also resolves `{{variables}}` now.
- **The client-certificate passphrase was committed in plain text.** It lives in request settings, which the secret sweep did not cover, so a literal value went into the workspace YAML verbatim. It now becomes a local secret placeholder like every other credential, along with the OAuth password-grant password, the private key, and the AWS session token.
- **Collection variables written by a script were lost** when the script then called `pm.execution.skipRequest()` or failed.
- **A parallel collection run ignored variables written by earlier iterations.** The environment was read once at the start rather than between iterations, so a token fetched in iteration 1 was invisible in iteration 2.
- **SSE requests offered a Scripts tab** that never ran anything — the SSE path does not execute pre-request or test scripts.
- **The realtime panel's tab strip wrapped onto two lines** and the status summary spilled underneath it on a narrow panel — reachable at the minimum window size with the sidebar widened.

### Changed
- The frontend no longer restates the Go structs. Wire types are derived from the generated Wails bindings, which removed 45 hand-written duplicate type definitions and a hand-maintained copy of every bound method signature. CI regenerates the bindings and fails if they differ from what is committed, and `make bindings` is the way to update them. Four of the defects above were the same failure — a hand-maintained copy falling behind — and this is what closes that class.
- Request history now describes what it stores accurately in the README and the privacy page; it previously claimed responses were kept when they were not.

---

## [1.3.0] - 2026-08-01

### Added
- **`pm.request.body` — scripts can read and rewrite the body that is sent.** The pre-request sandbox had no access to the body at all, so the single most common reason to write a pre-request script — generating a payload, or signing one with HMAC — was impossible. `pm.request.body.raw` is readable and writable, `.json()` parses it, `.update(value)` replaces it (objects are stringified), and `.mode` reports the body type. A body written onto a request that had none is still sent — Kurlo picks `json` or `text` from the content — while a binary file body is left alone, since the script never saw those bytes. Test scripts see the body that actually went out.
- **JSON Schema assertions.** `pm.response.to.have.jsonSchema(schema)` validates the response against a draft-07 subset, and reports each failure with its path (`/items/1: missing required property "sku"`). `pm.response.to.have.jsonBody(path, value)` checks a single dotted path. The validator is shared with the `tv4` global and `require("ajv")`, so collections written against either report the same failures.
- **`require()` for the libraries imported Postman scripts expect.** `lodash` (also as the `_` global), `ajv`, `tv4`, `uuid`, `crypto-js`, and `chai` resolve to Kurlo implementations covering the calls that appear in test scripts; `atob`/`btoa` are globals now too. Anything else — including an unsupported lodash member — fails with a message naming what was asked for, instead of a downstream `undefined is not a function`. The sandbox globals are no longer `var`-declared, so a script can open with `const _ = require("lodash")` or `const expect = require("chai").expect` without a parse error.
- **Bulk edit for key/value tables.** Params, headers, and both form body types switch between the table and a `key:value` text form, `//` disabling a line — Postman's format, so a block of headers pastes straight across. Descriptions, secret flags, and attached files stay with their key across a round trip.
- **Insertable script snippets.** The Scripts tab's reference row is now a snippet library: clicking one appends working code — set a variable, add a header, edit or sign the body, assert a status, check a JSON schema — to the script being edited. The list follows the active engine.

### Fixed
- **A collection's script timeout and `pm.sendRequest` permission were ignored.** Both settings were left out of the list of defaults a request inherits, so a collection that raised the script cap or opened up `pm.sendRequest` changed nothing — while the request's Settings tab displayed *"Applied from collection"* next to the value it was not applying. They inherit now, they can be set from **Collection settings → Settings** (alongside the client certificate, which the documentation promised but the interface never offered), and `kurlo run` reads both from the workspace instead of only from `--script-timeout` / `--allow-send-request`, so a run behaves in CI the way it does in the app. The inherited set is now checked against the settings model by a test, so the next setting cannot quietly go missing.
- **Scripts could not edit a form or urlencoded body.** Those two modes are sent from their fields, and `pm.request.body.raw` writes went nowhere — no error, no log, just a request that ignored the script. `pm.request.body.urlencoded` and `pm.request.body.formdata` now expose Postman's field list (`add`, `upsert`, `remove`, `each`, `toObject`, …), a file field keeps its attachment when a script rewrites its value, and a raw write on a form body is reported in the script log instead of vanishing. `pm.request.body.update({ mode, urlencoded })` replaces every field at once. A **binary** request with no file chosen also keeps a body the script builds, rather than sending nothing.
- **`pm.request.body.mode` reported Kurlo's names, not Postman's.** It returned `json`, `text`, or `form`, so an imported `if (pm.request.body.mode === "raw")` never matched and the script took the wrong branch in silence. Every text body is `raw` now, form-data is `formdata`, a file body is `file` — Postman's vocabulary throughout.
- **A JSON Schema failure list stopped at 20 without saying so.** A response far off its schema reported exactly twenty problems as though they were all of them; the report now ends with how many more there were.
- **Importing a Postman collection dropped every script.** The importer never read `item.event`, so pre-request and test scripts — often the reason the collection exists — were silently discarded, and even a Kurlo → Postman → Kurlo round trip lost them. Scripts now import, along with request descriptions (which become the request's Docs tab). Folder-level scripts, which have no equivalent layer in Kurlo, are copied into each request the folder contains and labelled with their origin.
- **Importing a Postman collection dropped everything defined on the collection itself.** Collection variables, collection auth, and the collection's pre-request/test scripts were ignored; only `item` and the top-level `auth` were read. They now land in the collection's defaults, which is where Kurlo applies them for every request. A request that declared no auth of its own is marked **Inherit Auth** rather than getting a copy, so changing the collection's auth after the import works. Folders that hold no requests are preserved.
- **Postman OAuth 2.0 imports kept only the access token.** The grant type, authorization and token URLs, client id and secret, scope, audience, refresh token, and client authentication method were all discarded, so an imported request started failing with a 401 as soon as the stored token expired. The whole configuration now carries over. AWS SigV4 session tokens import too.
- **Postman environment and globals files could not be imported.** They export as separate JSON files that look nothing like a collection, so the import failed with "Expected a Postman collection JSON file" — leaving every `{{variable}}` in the freshly imported collection unresolved. The Postman importer now recognises them and imports an environment (made active) or merges into Globals, preserving secret flags.
- **Postman exports put `event` in the wrong place.** Scripts were written under `request.event`; the v2.1 schema hangs `event` off the item, which is where Postman looks. Exports also now carry the collection's variables, auth, and scripts, plus each request's documentation.

---

## [1.2.0] - 2026-07-26

### Added
- **Digest auth beyond MD5.** `SHA-256`, `SHA-512-256`, and the `-sess` session variants from RFC 7616, plus `qop=auth-int` and `userhash`. Previously any algorithm other than MD5 was rejected outright, so a modern Digest server failed before the request went out. When a server offers both `auth` and `auth-int`, plain `auth` is used so the body never has to be buffered.
- **Two more OAuth 2.0 grants.** **Device Code** (RFC 8628) shows the user code, opens the verification page, and polls the token endpoint — honouring the server's `interval` and backing off on `slow_down` — for machines where a loopback redirect cannot work. **Password** covers the RFC 6749 resource-owner grant.
- **Client authentication methods for OAuth 2.0.** Alongside HTTP Basic, the token endpoint can now be given `client_secret_post`, **client secret JWT** (HS256), or **private key JWT** (RSA/ECDSA, RFC 7523). The private key accepts a `{{variable}}` so it can live in workspace secrets. An `audience` parameter is also sent when set, which Auth0 and others require.
- **Scripting: `pm.sendRequest`.** Scripts can make their own HTTP calls — fetching a token before the send, or chaining setup — in both Postman's callback form and as a direct return value. It is off by default and enabled per request (**Allow pm.sendRequest** in Settings) or with `kurlo run --allow-send-request`; the sandbox otherwise stays network-free. The call carries its own 30 s timeout, 8 MB response cap and 5-redirect limit, and deliberately does not inherit the parent request's auth, client certificate, or cookie jar.
- **Scripting: the missing variable scopes.** `pm.collectionVariables` reads and writes the collection scope, and a write is saved back onto the collection after the send. `pm.globals` is available as an alias for the session scope. `pm.variables.get` now resolves across every scope in Postman's precedence order (data row → environment → collection → session) instead of only the session one.
- **Scripting: `pm.crypto` and a `CryptoJS` shim.** MD5/SHA-1/SHA-2 digests, HMAC, base64, random hex, and UUIDs, in hex, base64, or base64url. The `CryptoJS` global covers the digest and encoding calls that appear in real Postman collections, so imported request-signing scripts work unchanged.
- **Scripting: `pm.info`, `pm.cookies`, and `pm.execution.skipRequest()`.** `pm.info` exposes the request name, event name, and iteration counters; `pm.cookies` gives read-only access to the cookies the request would send; `skipRequest()` skips the send from a pre-request script and is reported as a skip rather than a failure, so a conditional request does not fail a run or a CI exit code.
- **Configurable script timeout.** The 2 s cap is now a per-request setting (**Script timeout**) and a `kurlo run --script-timeout` flag, with a 60 s ceiling so a runaway loop still cannot wedge a send or a CI job. Heavy assertion suites and signing steps no longer fail for want of time.
- **AWS Signature v4: session tokens.** Temporary credentials from STS, an assumed role, or AWS SSO now work: the token goes out as `x-amz-security-token` and is folded into `SignedHeaders`. Sending it without signing it is exactly what AWS rejects, so the signature changes accordingly.
- **A Preview tab in the response viewer.** Images render on a checkerboard with their dimensions, and an image response opens on the tab automatically — the text view only ever showed their bytes as mojibake. HTML renders in a fully sandboxed frame with scripts and network access blocked, so a page from any server is safe to look at. Images reach the viewer through their own lossless channel, because the response body crosses to the interface as text and binary would not survive the trip.
- **Global variables have a home.** They persist across restarts, are shared by every workspace, and are edited under **Environments → Globals**. Previously the scope `pm.globals` and `pm.variables.set` write to existed only in memory, with no way to see it and nothing left after a restart. A value a script writes now shows up in the editor after the send, and is saved.

### Fixed
- **`kurlo run` could not run a collection that used inherited auth.** A request set to **Inherit Auth** — the pattern the documentation recommends for a collection that talks to one API — aborted with `auth error: unsupported auth type "inherit"`. The CLI read only `defaults.variables` from a collection and ignored its auth, headers, scripts, and settings, so a workspace that worked in the app was unrunnable in CI. The runner now resolves collection defaults with the same rules the app uses.
- **A binary response no longer fills the Body tab with replacement characters.** Kurlo now detects a non-text body from the actual bytes and shows what it is (sniffed type and size) with a link to the preview and a save action, instead of rendering mojibake. Detection is byte-based, so a server that mislabels binary as `text/html` is handled too — and such a response no longer offers a broken HTML preview.

### Changed
- Collection variables are no longer folded into the session variable pool while a script runs. They live in their own scope, which is what lets `pm.collectionVariables` address them distinctly and removes an ambiguity where a collection variable could not be told apart from a session variable holding the same value.

---

## [1.1.1] - 2026-07-24

### Added
- A **What's new** screen on the first launch after an update, showing that release's notes. It appears once per version — a relaunch, a downgrade, and a first-ever install stay quiet. Reopen it any time from Settings → About → What's new. The notes are bundled with the build, so the screen works offline and always matches the version running.

---

## [1.1.0] - 2026-07-24

### Added
- Client certificates (mutual TLS): a request setting for a certificate, an optional separate key, and a passphrase (which accepts a `{{variable}}` so it can live in workspace secrets). Set it on a collection to reuse across requests. A bad path or wrong passphrase fails before dialing with a clear message.
- `kurlo run` — a CLI runner for CI and the terminal. It executes a YAML workspace's HTTP and GraphQL requests and their JavaScript test scripts, resolving environment, collection, global, and dynamic variables (the full dynamic set, matching the app), and reports as `cli`, `json`, or `junit`. Exit code is non-zero when any request errors or any assertion fails. Variables a test writes (`pm.environment.set`) carry into later requests in the run. Realtime request types are skipped.
  - **Data-driven runs** (`--data <file.csv|json>`): one iteration per row, columns exposed as variables and via `pm.iterationData.get()`.
  - **Multiple reporters** (`--reporters cli,json,junit`) with file export (`--reporter-json-export`, `--reporter-junit-export`).
  - **Variable scopes**: `--globals`/`--global-var`, and `--export-environment`/`--export-globals` (Postman-compatible) to write final values back after a run.
  - **`--verbose`** per-request request/response detail, **`--insecure`/`-k`**, **`--bail`**, and a failure list plus average-response-time and data-received totals in the summary.
- Scripting: `pm.iterationData.get(key)` reads the current data-file row (read-only) in both the app's Collection Runner and `kurlo run`.
- Dynamic variables: `{{$guid}}`, `{{$timestamp}}`, `{{$randomEmail}}` and around 50 more, generated at send time under Postman's names. Imported Postman collections that used them no longer fail with "unresolved variable". An environment value with the same name still wins.
- Import for `.http` / `.rest` files from the JetBrains HTTP Client and the VS Code REST Client, including `###` separators, `# @name` directives, and file variables (which become collection variables).
- Response **Timeline** tab: DNS, TCP, TLS and first-byte events on a millisecond scale; connection details (reused or new, addresses, TLS version, cipher, ALPN, SNI); and the request line and headers exactly as they went on the wire, one block per redirect hop. Secret values are masked. Failed requests keep their timeline.
- Response **Diff** tab comparing the current response body with the previous one for the same request, with collapsed unchanged runs.

### Changed
- Wails updated to 2.13, along with the Go dependency set (`golang.org/x/net`, `golang.org/x/crypto`, gRPC, minisign) and the frontend toolchain (Svelte 5.56, TypeScript 7, Vite plugin 6). No behaviour change is intended; the desktop app is otherwise identical to 1.0.0.
- Parallel collection runs take a **Max concurrent requests** setting (default 8, maximum 64).

### Fixed
- Query parameters kept their order on the wire. They were sorted alphabetically whenever automatic URL encoding was on (the default), which broke APIs that sign the query string verbatim. A bare `?flag` also survives instead of becoming `?flag=`.
- HTTP connections are reused between requests. Every send built its own transport, so each one paid a fresh TCP and TLS handshake, reported connect timings that never reflected a warm connection, and left its idle sockets behind until they timed out — a long collection run stranded one transport per request.
- A parallel collection run no longer fires the entire batch at once. A large collection opened one socket per request simultaneously, which could exhaust file descriptors and produce failures unrelated to the API under test.
- Documentation site: the theme toggle changed only its own label because the brand palette was applied to both themes. Light mode works again.
- Documentation site: hand-written links dropped the deploy base path and returned 404s.
- Release automation: release notes fell back to a placeholder instead of reading the annotated tag message.

---

## [1.0.0] - 2026-07-21

First public release. Kurlo had been developed privately up to this point; the
source is now open under the MIT license and every release is published from
this repository.

### Requests
- All HTTP methods, with query params, headers, and body editors (JSON, form-data, x-www-form-urlencoded, raw text/XML/HTML, binary file).
- GraphQL, Server-Sent Events, WebSocket, Socket.IO, and gRPC request types, each with a dedicated realtime panel.
- SSE streams reconnect like a browser `EventSource`: `Last-Event-ID` resume, server-provided `retry:` interval, and no loss of already-received events.
- cURL import by pasting a command into the URL field.
- Importers for Postman, Insomnia, Bruno/OpenCollection, OpenAPI/Swagger, HAR, cURL, and full-backup archives; exporters for Postman, OpenAPI, OpenCollection, and full backups.

### Authentication
- Bearer, Basic, Digest (full MD5 challenge-response), and API Key (header or query) schemes.
- OAuth 2.0 Client Credentials and Authorization Code with PKCE — loopback browser sign-in per RFC 8252, S256 for public clients, HTTP Basic for confidential ones, stored refresh tokens, and automatic refresh immediately before a request is sent.
- AWS Signature v4, with query-string canonicalization per the signing specification.
- Auth defaults inherited from collection and folder level.

### Scripting
- Sandboxed JavaScript pre-request and test scripts with a `pm.*` API. Imports, filesystem, process, and network access are disabled; execution is capped at 2 seconds.

### Workspaces
- Multiple workspaces, nested collections, drag-and-drop organization, and 14-day request history.
- Git-backed YAML workspaces with diagnostics, conflict helpers, and secrets that never leave the machine.
- Local profile and secrets encrypted at rest with AES-256-GCM; the key lives in the OS credential store when one is available, with a `0600` recovery file as a fallback.

### Response viewer
- Syntax highlighting, line numbers, full-text search with match navigation, headers table, test results, and script logs in a single panel.
- Paginated rendering for large bodies (512 KB pages past a 10 MB threshold) with accurate truncation reporting.
- Save to file and copy to clipboard, including a Send-and-Download path that writes binary responses byte-exact.

### Updates
- Signed auto-updates: `latest.json` is read from release assets rather than the GitHub API, and every downloaded binary must match both the manifest SHA-256 and a minisign signature before it is installed.

### Interface
- Dark and light themes with several built-in variations.
- Configurable keyboard shortcuts throughout, global search (`⌘K`), quick send (`⌘Enter`), and tab switching (`⌘1`–`⌘9`).
- Settings search and full keyboard navigation, theme previews, and onboarding empty states.

[Unreleased]: https://github.com/stormhop/kurlo/compare/v3.3.4...HEAD
[3.3.4]: https://github.com/stormhop/kurlo/compare/v3.3.3...v3.3.4
[3.3.3]: https://github.com/stormhop/kurlo/compare/v3.3.2...v3.3.3
[3.3.2]: https://github.com/stormhop/kurlo/compare/v3.3.1...v3.3.2
[3.3.1]: https://github.com/stormhop/kurlo/compare/v3.3.0...v3.3.1
[3.3.0]: https://github.com/stormhop/kurlo/compare/v3.2.0...v3.3.0
[3.2.0]: https://github.com/stormhop/kurlo/compare/v3.1.5...v3.2.0
[3.1.5]: https://github.com/stormhop/kurlo/compare/v3.1.4...v3.1.5
[3.1.4]: https://github.com/stormhop/kurlo/compare/v3.1.3...v3.1.4
[3.1.3]: https://github.com/stormhop/kurlo/compare/v3.1.2...v3.1.3
[3.1.2]: https://github.com/stormhop/kurlo/compare/v3.1.1...v3.1.2
[3.1.1]: https://github.com/stormhop/kurlo/compare/v3.1.0...v3.1.1
[3.1.0]: https://github.com/stormhop/kurlo/compare/v3.0.4...v3.1.0
[3.0.4]: https://github.com/stormhop/kurlo/compare/v3.0.3...v3.0.4
[3.0.3]: https://github.com/stormhop/kurlo/compare/v3.0.2...v3.0.3
[3.0.2]: https://github.com/stormhop/kurlo/compare/v3.0.1...v3.0.2
[3.0.1]: https://github.com/stormhop/kurlo/compare/v3.0.0...v3.0.1
[3.0.0]: https://github.com/stormhop/kurlo/compare/v2.6.1...v3.0.0
[2.6.1]: https://github.com/stormhop/kurlo/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/stormhop/kurlo/compare/v2.5.1...v2.6.0
[2.5.1]: https://github.com/stormhop/kurlo/compare/v2.5.0...v2.5.1
[2.5.0]: https://github.com/stormhop/kurlo/compare/v2.4.2...v2.5.0
[2.4.2]: https://github.com/stormhop/kurlo/compare/v2.4.1...v2.4.2
[2.4.1]: https://github.com/stormhop/kurlo/compare/v2.4.0...v2.4.1
[2.4.0]: https://github.com/stormhop/kurlo/compare/v2.3.2...v2.4.0
[2.3.2]: https://github.com/stormhop/kurlo/compare/v2.3.1...v2.3.2
[2.3.1]: https://github.com/stormhop/kurlo/compare/v2.3.0...v2.3.1
[2.3.0]: https://github.com/stormhop/kurlo/compare/v2.2.6...v2.3.0
[2.2.6]: https://github.com/stormhop/kurlo/compare/v2.2.5...v2.2.6
[2.2.5]: https://github.com/stormhop/kurlo/compare/v2.2.4...v2.2.5
[2.2.4]: https://github.com/stormhop/kurlo/compare/v2.2.3...v2.2.4
[2.2.3]: https://github.com/stormhop/kurlo/compare/v2.2.2...v2.2.3
[2.2.2]: https://github.com/stormhop/kurlo/compare/v2.2.1...v2.2.2
[2.2.1]: https://github.com/stormhop/kurlo/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/stormhop/kurlo/compare/v2.1.1...v2.2.0
[2.1.1]: https://github.com/stormhop/kurlo/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/stormhop/kurlo/compare/v2.0.3...v2.1.0
[2.0.3]: https://github.com/stormhop/kurlo/compare/v2.0.2...v2.0.3
[2.0.2]: https://github.com/stormhop/kurlo/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/stormhop/kurlo/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/stormhop/kurlo/compare/v1.8.1...v2.0.0
[1.8.1]: https://github.com/stormhop/kurlo/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/stormhop/kurlo/compare/v1.7.0...v1.8.0
[1.3.0]: https://github.com/stormhop/kurlo/compare/v1.2.0...v1.3.0
[1.0.0]: https://github.com/stormhop/kurlo/releases/tag/v1.0.0
