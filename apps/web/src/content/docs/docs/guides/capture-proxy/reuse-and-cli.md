---
title: Reuse traffic, HAR, and CLI
description: Turn captured traffic into saved requests and collections, reopen HAR sessions, and record or inspect captures from the CLI and MCP.
---

Captured traffic stays useful after you stop recording: save exchanges into collections, export or reopen HAR files, ask the agent about them, or record headlessly with `kurlo proxy`.

## Reuse a request

- **Save as request** saves the request and its response example in the collection and folder you choose. The default folder is **Captured**. Examples require a complete text response. For a binary or incomplete response, choose **Export HAR** to keep the captured bytes. **Open in editor** opens the request on its own. You can serve saved examples from the [mock server](/docs/guides/mock-server/).
- **Open in editor** opens an editable draft. Check its URL, environment and authentication before pressing **Send**.
- **Create collection** makes a collection from the filtered HTTP entries and groups repeated method and URL pairs into one request.
- **Export HAR** writes the filtered HTTP exchanges with their HTTP version and timings. Kurlo adds failed requests, the process, the rule that answered and stream messages as `_kurlo` fields, so **Open HAR** restores them. **Ask agent** opens a chat draft that lists the exchanges by id. The agent reads their headers, bodies and messages with `get_captured`, so it can suggest request bodies, variables and assertions on response fields. You review and send the draft.

Kurlo retains the latest 1,000 entries. Stopping preserves the session for inspection. Starting another session clears it. Body previews show up to 16 KiB. Larger HTTP bodies can be exported in full up to 8 MiB per body and 64 MiB of temporary file storage per session. When a limit is reached, the HAR marks the preview incomplete. Check bodies and paths before sharing a HAR. They can contain application data.

## Open a saved session

**Open HAR** loads a HAR file into the traffic list, so you can go back to a session you exported or inspect one recorded elsewhere. Kurlo reads HAR files from its own export and from browser developer tools, Charles and Proxyman. The header shows the file name. Search, filters, rules, **Save as request**, **Create collection** and **Export HAR** work as they do for a live recording. WebSocket messages open in **Messages** and server-sent events in **Events**. Multipart form fields, the HTTP version and the original status text are restored too. HAR keeps the transfer size and decoded response size separately, along with time spent sending the request and waiting for the response. Bodies marked incomplete in the archive stay marked when you export again.

Kurlo opens the latest 1,000 HTTP entries of a file up to 256 MiB. Encrypted tunnels have no requests to restore, so they are skipped. Stop recording before you open a file. **Record** starts a new session and replaces the opened one.

When the list is empty, **Recent sessions** shows the HAR files you opened or exported recently. Click a file to open it again. The list is stored on this device, not in the workspace.

## Work with several requests

Shift-click to select a range of rows, and Cmd-click on macOS or Ctrl-click to add or remove one row. Cmd+A or Ctrl+A selects every row that matches the filters, and Escape returns to one row. With several rows selected, save them as requests in one collection and folder, export them as HAR, send them to the agent, or delete them. Delete or Backspace removes the selected rows from the list.

## Record from a terminal

```sh
kurlo proxy --port 9090 --include api.dev.test --out session.har
```

Point the client at the proxy while the command runs, or add `--system-proxy` to set Kurlo as the system proxy until the command exits. Press Ctrl+C to stop and write the HAR. Add `--rules rules.json` to apply rules from a file with the same format Kurlo saves in its configuration folder as `capture-rules.json`. Add `--ssl-host api.dev.test` to decrypt HTTPS for a host with the Kurlo certificate. Repeat the flag or separate hosts with commas. `kurlo proxy ca` shows the certificate path, fingerprint and whether this system trusts it, and `kurlo proxy ca --pem` prints the certificate. Use `--service api.dev.test:443 --cert service.pem --key service-key.pem` to inspect a service with its own certificate instead. See [Capture proxy and diagnostics in the CLI](/docs/guides/cli-runner/proxy/) for every flag.

To share a recorded session with an MCP client, start `kurlo mcp /path/to/workspace --capture-har /path/to/session.har`. `list_captured` exposes method, host, path, status and duration, and `get_captured` adds headers and bodies of one exchange. Credential headers are left out, and secrets saved in Kurlo appear as `[secret]`. Share only a HAR you are ready to show the client. Use `check_captured_openapi` with a synced collection and host to compare observed methods and paths with its saved specification.

With write access, `create_captured_collection` accepts a collection name and host. It saves one request template per observed method and path, with a status assertion from the first matching response. Set the `baseUrl` environment variable to your development service before using those templates.

## See also

- [Capture proxy and diagnostics in the CLI](/docs/guides/cli-runner/proxy/)
- [MCP tools](/docs/guides/mcp-server/tools/#capture-metadata)
- [Response examples](/docs/guides/examples/)
