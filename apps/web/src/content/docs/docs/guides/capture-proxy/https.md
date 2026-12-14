---
title: Decrypt HTTPS traffic
description: Decrypt HTTPS for chosen hosts with the local Kurlo CA, inspect a dev service with its own certificate, or capture from a LAN device.
---

By default, Capture proxy leaves HTTPS traffic as encrypted tunnels. Decrypt only the hosts you list, or inspect a development service with its own certificate.

## Decrypt HTTPS for selected hosts

Kurlo can decrypt HTTPS for the hosts you list, the way Charles or Proxyman do. Every other HTTPS destination stays an encrypted tunnel.

1. Open **Settings** and find **HTTPS decryption**. Enter a host such as `api.example.com` and click **Add host**. You can also select a **TLS** row and click **Decrypt** with its host name. The list applies to new connections immediately, also while recording, and Kurlo remembers it for the next session.
2. Click **Trust Kurlo certificate…** once. Kurlo creates a certificate authority for this computer and adds it to your login keychain on macOS or your user certificate store on Windows. The system asks you to confirm. On Linux, click **Export certificate…** and add the file to your system and browser trust stores.
3. Reload the page in your browser. Requests to the listed hosts appear with their headers and bodies.

Kurlo offers HTTP/2 and HTTP/1.1 to the client on decrypted connections and on a service inspected with its own certificate, so browsers keep the protocol they would use without the proxy. Kurlo talks to the server over HTTP/1.1.

![An HTTPS tunnel that the client rejected, with the Decrypt button for its host](../../../../../assets/screenshots/capture-proxy-https.png)

Host patterns:

- `api.example.com` matches that host on port 443.
- `*.example.com` matches its subdomains on port 443, but not `example.com` itself.
- `local.test:8443` matches one port. `local.test:*` matches every port.

Kurlo verifies the real server's certificate with your system's trusted authorities. If verification fails, the request is recorded with **Upstream connection failed** and nothing is sent.

Some apps accept only their own certificate (certificate pinning) and refuse the connection. Kurlo records a **TLS** row marked **Failed** that says the client rejected the Kurlo certificate. Remove that host from the list to let the app work through the tunnel again. Firefox follows the system proxy by default, but it uses its own certificate store unless `security.enterprise_roots.enabled` is on. In that case, import the exported certificate in Firefox settings.

The certificate and its private key are stored in Kurlo's configuration folder, in `capture-ca`. Anyone with the key could intercept HTTPS traffic on a computer that trusts the certificate. Do not share the key file. Use **Remove trust…** when you no longer need decryption.

## Inspect an HTTPS development service

If you do not want to trust a Kurlo certificate, you can decrypt one development service with its own certificate instead.

1. Stop recording and open **Settings → Inspect a service with its own certificate**. Enter the service hostname and port, including `:443` when it uses the default HTTPS port.
2. Choose the PEM certificate and private key that your development server uses. The certificate must be current, cover that hostname and match the certificate the upstream server presents.
3. Start capture and connect with a client that already trusts the development service. The client can negotiate HTTP/2 or HTTP/1.1. Other HTTPS destinations appear as CONNECT tunnels with connection metadata.

For a second device, choose your computer's private LAN interface address in **Settings → Connection → Listen address** and enter it in **Allowed device**. Then enter the device's private IPv4 address. Set the device's proxy to the displayed address and port. The QR code contains the proxy address. Clients supporting automatic configuration can use `http://<address>:<port>/proxy.pac`.

## See also

- [Record and inspect traffic](/docs/guides/capture-proxy/record/)
- [Map local and rewrite rules](/docs/guides/capture-proxy/rules/)
- [Privacy & security](/privacy/)
