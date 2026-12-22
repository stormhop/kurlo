---
title: "HTTP"
description: "Send REST requests with methods, parameters, headers, and bodies."
---

HTTP is the default request type and the one to use for REST APIs. It sends a request, waits for the whole response and shows it in the [response viewer](/docs/guides/response-viewer/).

## Send an HTTP request

1. Press `Cmd/Ctrl N` for a new HTTP request, or paste a [cURL command](/docs/guides/import-export/curl/) into the URL bar.
2. Pick the method and type the URL, for example `{{baseUrl}}/orders`.
3. Add query parameters in **Params** and headers in **Headers**. Both are editable rows.
4. Pick an [auth scheme](/docs/guides/authentication/) in **Authorization** if the API needs one.
5. For `POST`, `PUT` and `PATCH`, open **Body** and choose the body type.
6. Press **Send**, or `Cmd/Ctrl Enter`.

The method menu lists `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`, `QUERY` and `SSE` at the top and the other protocols below. For any other method, such as `PURGE` or `PROPFIND`, type it in the field under the list and press `Enter`. Use `SSE` only for an endpoint that keeps an [event stream](/docs/guides/request-types/sse/) open.

Body types are JSON, text, XML, HTML, form data, URL-encoded, a GraphQL-shaped body and a binary file. Every request also has scripts, notes and [per-request settings](/docs/guides/request-settings/). To copy the request as cURL or client code, open [Code snippets](/docs/guides/code-generation/).

## Path variables

A path segment that starts with a colon is a path variable. Type `{{baseUrl}}/users/:userId/posts/:postId` and the **Params** tab lists `userId` and `postId` under **Path variables**, below the query params. Fill in the values there. Kurlo puts them into the URL when it sends the request, so `/users/:userId` goes out as `/users/42`, while the URL field keeps showing `:userId`.

The rows follow the URL: adding `:name` to the path adds a row, and removing it removes the row. To rename a variable, edit the URL. A value can use `{{variables}}`, such as `{{userId}}` from the environment.

## Switch between body variants

A request can keep up to five named bodies, for example a minimal and a full payload for `POST /orders`.

1. Open **Body → Saved**, enter **Minimal** and choose **Save current**.
2. Enter **Full**, choose **Save current** again, then edit the body.
3. Click a name to load that body, or use the send icon in its row to load and send it at once.

The badge on **Saved** shows how many variants the request has, and a checkmark marks the body in the editor. The pencil renames a variant and the cross removes it. All variants share the request's URL, authorization, headers and tests.

![The Saved menu in the HTTP Body tab with three named payloads](../../../../../assets/screenshots/request-body-variants.png)

Saving the request writes every variant and the selection to its YAML file; with autosave on, this happens by itself. The Collection Runner and `kurlo run` send the selected variant. To keep a response for comparison or mocking, capture a [request example](/docs/guides/examples/).

## Send a file as the body

Choose **Body → Binary** to send a file byte for byte. Drop a file onto the panel, or choose **Choose file…**. The panel shows the file's size and type.

![The Binary body with a chosen image, its size and type, and the path relative to the workspace](../../../../../assets/screenshots/request-binary-body.png)

A file inside the workspace folder (the folder with `kurlo.yml`) is saved as a path relative to it, such as `fixtures/avatar.png`. Anyone who opens the workspace from Git sends the same file, and so do `kurlo run` and `kurlo mcp`. A file outside the folder keeps its absolute path and works only on your computer; Kurlo says so under the path.

Kurlo sends `application/octet-stream` unless the request has a `Content-Type` header. When the file has a known type, **Use image/png** (or whichever type Kurlo detected) adds that header for you.

Files in **Form data** are saved the same way: drop a file onto the value cell of a **File** row or click **Choose file…**, then edit the path there.

## Suggestions while you type

Kurlo finishes what you are typing in faded text. Press `Tab` to accept it, or `Escape` to hide it.

- **URL.** Kurlo offers the rest of a URL you have sent or saved in this workspace, newest history first. Typing the start of a request's name offers that request's URL instead, as in `create order → {{baseUrl}}/orders`. At the end of the URL field, `→` accepts too.
- **JSON body.** When the request has [saved examples](/docs/guides/examples/), Kurlo offers the next key where one can go: inside quotes you have opened, or on a new line after a comma. It follows the nested object you are in and skips keys that are already there. Examples an OpenAPI import created from the spec's schemas count too.

## Limits and details

- **Path variables.** Only a whole segment counts: `/users/:id` has a variable, while `/v1:beta` and `http://localhost:8080` do not, and the query string and fragment are left alone.
- **Path variable encoding.** Characters that would change the URL's structure, such as `/`, `?`, `#` and spaces, are percent-encoded. Sequences that are already encoded, like `%2F`, are kept as they are. A variable with an empty value stays in the URL as `:name`.
- **Path variables elsewhere.** They apply to HTTP, GraphQL and SSE requests. Pre-request scripts see the URL with `:name` in it, as Postman's do, and can read and change the values with [`pm.request.pathVariables`](/docs/reference/scripting-api/). Copy as cURL and generated code put the values into the URL. The mock server treats `:name` as any value when it matches requests against saved examples.
- **File paths.** The path field of a binary body accepts `{{variables}}`. Kurlo checks the file when it can resolve every variable, otherwise when you send. **File not found** means nothing is at the path on this computer; choose **Replace…** or fix the path. **Show in Finder** (or Explorer, or your file manager) opens the file's folder.
- **File size.** A file body can be up to 256 MB.
- **Managed framing headers.** You can set `Host` in the **Headers** tab to reach a virtual host or a service behind a load balancer while the connection still goes to the URL's address. Headers that control connection framing — `Content-Length`, `Transfer-Encoding`, `Connection`, `Upgrade`, `Keep-Alive`, `TE`, `Trailer`, and `Proxy-*` — are managed by Kurlo and omitted if you enable them manually; the response panel notes which headers were skipped.
- **URL suggestions** come from requests of the same kind, so an HTTP request does not offer WebSocket addresses.
