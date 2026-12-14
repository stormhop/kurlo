---
title: Record and inspect traffic
description: Route browser or app traffic through Capture proxy, search headers and bodies, and inspect timings and streams.
---

Start a capture session with the system proxy or a single client, then filter, search, and inspect every request and response.

## Use Kurlo as the system proxy

On macOS and Windows, **Settings → Routing → Use as system proxy while recording** is on by default. On Linux with GNOME, enable it in Routing to capture from applications using the system proxy. While recording, the option shows **On** or **Off**.

1. Click **Record**. Kurlo sets its automatic proxy configuration (PAC) URL in your system network settings. The header shows **System proxy** while it is active. On macOS, the system may ask for an administrator password.
2. Open or reload a site in Safari, Chrome, Edge or another app that uses the system settings. Browsers pick up the change without a restart. Connections that were already open may need a reload.
3. Click **Stop capture**. Kurlo restores your previous proxy settings. It also restores them when you quit Kurlo, and on the next launch if Kurlo did not close normally. Kurlo preserves manual changes made during recording. If two recorders set the system proxy, the most recent one controls it until it stops.

The PAC file allows a direct connection when Kurlo is not running, so the internet keeps working even if Kurlo stops unexpectedly.

![Capture settings with routing, HTTPS decryption and connection options while recording](../../../../../assets/screenshots/capture-proxy-system.png)

## Connect a single browser or device

Turn off **Use as system proxy while recording** to route only one client through Kurlo.

1. In **Settings → Routing**, click **Copy PAC URL**. While recording, the address in the header copies the same URL. The default is `http://127.0.0.1:9090/proxy.pac`.
2. Paste it into the automatic proxy configuration setting of that browser or device. Keep the listening port consistent across sessions.
3. Open or reload the site. HTTP requests appear with their responses. For HTTPS, **CONNECT** shows the destination and connection metadata. To see individual HTTPS requests and responses, [decrypt the host](/docs/guides/capture-proxy/https/#decrypt-https-for-selected-hosts).
4. Click **Stop capture** to stop listening and keep the recorded entries. The PAC file offers a direct connection if the proxy is unavailable. Browser retry and PAC caching behavior can affect how quickly routing changes.

To start a separate Chrome window that uses Kurlo without changing system settings:

```sh
open -na "Google Chrome" --args --user-data-dir=/tmp/kurlo-chrome --proxy-server=http://127.0.0.1:9090
```

For manual configuration, point both the HTTP and HTTPS proxy settings to the host and port shown in Kurlo. Disable a manual proxy when you stop Kurlo.

![Capture traffic list with a selected order request and its JSON response](../../../../../assets/screenshots/capture-proxy.png)

## Inspect traffic

**Timeline** shows requests in capture order. **By host** adds a list of hosts with their request counts. Filter by method or status. **Failed** shows requests that did not get a response, and **Tunnels** shows HTTPS connections that Kurlo did not decrypt.

The search field matches the URL including its query string, the app name, headers, bodies and WebSocket or SSE messages. Kurlo searches the first 16 KiB of each body, after removing gzip, Brotli or zstd compression. A row found by its content shows where the text was found, such as **in response body**. Search ignores letter case.

**Clear** removes the recorded entries and their temporary files. Recording continues.

Select a row, or move through the list with the arrow keys. The details below the list show the **Response** and **Request**, each with its headers and a formatted body. Drag the line between the list and the details to resize them. For HTTP/1.1 WebSocket upgrades and SSE responses, open **Messages** or **Events** while the stream is running. **Events** also shows events from gzip, Brotli and zstd streams. Previews keep the first 16 KiB per direction.

The line under the path shows the duration and the protocol the client used, such as **HTTP/2**. Hover over the duration to see where the time went: preparing the request, waiting for a connection, DNS lookup, TCP and TLS handshakes with the server, waiting for the first byte and downloading the response. A request that reused an open connection has no handshake time. Responses from a **Map local** rule never reach the network, so they show only the total.

On macOS, **Settings → Connection → Show which app sent each request** adds the app name to each row.

## Platform support

Recording, HTTPS decryption, local responses and HAR export work on macOS, Windows and Linux. A few options depend on the system. When an option is not available, Kurlo disables it in **Settings** and explains why, so recording still works.

| Option | macOS | Windows | Linux |
|---|---|---|---|
| Use as system proxy while recording | Yes | Yes | GNOME only. Elsewhere, paste the PAC URL into your network or browser settings. |
| Trust Kurlo certificate | Yes, in the login keychain | Yes, in your user certificate store | No. Use **Export certificate…** and add it to your system and browser trust stores. |
| Show which app sent each request | Yes | No | No |

## See also

- [Decrypt HTTPS traffic](/docs/guides/capture-proxy/https/)
- [Map local and rewrite rules](/docs/guides/capture-proxy/rules/)
- [Reuse traffic, HAR, and CLI](/docs/guides/capture-proxy/reuse-and-cli/)
