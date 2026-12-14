---
title: "Capture browser traffic and save a collection"
description: "Record live HTTP and decrypted HTTPS requests from a browser, test an override rule, and save the exchanges as Kurlo requests."
---

By the end of this tutorial, you will inspect real API calls made by a web app in your browser, test a local response override without touching backend code, and turn the captured calls into reusable requests and examples. It takes about ten minutes.

## 1. Start recording

1. Open **Capture proxy** in the activity rail.
2. On macOS and Windows, **Settings → Routing → Use as system proxy while recording** is enabled by default. On Linux, turn it on under GNOME or copy the PAC URL into a browser.
3. Click **Record**.
4. Open your web app in the browser and perform the flow you want to inspect.

HTTP calls appear immediately in **Timeline**. HTTPS calls appear as `CONNECT` tunnels until you opt in to decrypt a host. See [Record and inspect traffic](/docs/guides/capture-proxy/record/).

## 2. Decrypt one HTTPS host

1. Select a `TLS` row for your API host and click **Decrypt** (or add the host under **Settings → HTTPS decryption**, such as `api.example.test`).
2. Click **Trust Kurlo certificate…** once on macOS or Windows (or **Export certificate…** on Linux and import it into your browser trust store).
3. Reload the page. Individual requests, headers, JSON bodies, timings, and SSE/WebSocket messages for that host now appear in the list.

Every other HTTPS host remains an encrypted tunnel. See [Decrypt HTTPS traffic](/docs/guides/capture-proxy/https/).

## 3. Override a response with a rule

To test how your frontend handles an error or a new payload without changing the server:

1. Select a captured request and click **Map local**.
2. Edit the status code (for example `503`) or JSON body, or add latency under **Network conditions**.
3. Save the rule and trigger the call again in the browser — Kurlo answers directly and marks the row **Map local**.
4. Toggle the rule off in **Rules** when you are done.

See [Map local and rewrite rules](/docs/guides/capture-proxy/rules/) for URL patterns and **Rewrite** rules.

## 4. Save requests, examples, or a HAR session

1. Filter the list by host or search for a response field.
2. Select one exchange and click **Save as request** to save both the request and its response [example](/docs/guides/examples/) into a collection, or select several rows (or click **Create collection**) to generate a collection at once.
3. Click **Export HAR** if you want to share the session or pass it to an assistant with `kurlo mcp --capture-har`.
4. Click **Stop capture** — Kurlo restores your previous system proxy settings automatically.

## Next steps

- Capture from the terminal with [`kurlo proxy`](/docs/guides/cli-runner/proxy/).
- Serve saved response examples locally with the [Mock server](/docs/guides/mock-server/).
- Review how Capture CA keys and rules are stored in [Privacy & security](/privacy/).
