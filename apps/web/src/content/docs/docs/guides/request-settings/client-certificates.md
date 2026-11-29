---
title: "Client certificates (mTLS)"
description: "Use PEM or PKCS#12 client certificates with HTTP and gRPC."
---

Use a client certificate when the server requires mutual TLS: it checks your certificate as well as you checking its.

## Client certificate (mutual TLS)

1. Open **Settings → Client certificate (mTLS)** on an HTTP, SSE, MCP or gRPC request.
2. Choose the **Certificate (PEM/PFX/P12)**: a PEM certificate, or a PKCS#12 container (`.pfx` or `.p12`) that holds the private key and possibly the certificate chain.
3. For a PEM certificate with a separate key file, choose it in **Private key (optional)**. Leave the field empty for PFX/P12, or when the key is in the same PEM file as the certificate.
4. Enter the **Passphrase** of the PFX/P12 container or the encrypted PEM key. It accepts a `{{variable}}`, so it can point at a workspace secret instead of being stored in the YAML.
5. Send the request.

![gRPC client certificate settings with a PFX file, an empty separate key, and a passphrase variable](../../../../../assets/screenshots/client-certificate-pfx.png)

After you replace a certificate or key file, send the request again to use it; there is no need to restart Kurlo.

## Share a certificate across a collection

Open the collection's **⋯ → Settings**, select the **Proxy** tab and set **Client certificate (mTLS)**. Requests in the collection use it unless they set their own. With manual saving, click **Save** after editing. GraphQL requests take their certificate from the collection.

## Limits and details

- **Errors.** A missing file, a certificate and key that do not belong together, or a wrong passphrase fails the request before it connects, with a message that says which.
- **Supported formats.** Password-protected and unprotected PFX/P12 containers, and PEM keys including the legacy OpenSSL encrypted format. PKCS#8-encrypted keys need converting first: `openssl pkcs8 -in key.pem -out key.dec.pem`.
- **gRPC** sends the certificate only when the call uses TLS.

## See also

- [HTTP transport](/docs/guides/request-settings/http-transport/)
- [Configure collection defaults](/docs/guides/collection-defaults/configure/)
- [Connectivity](/docs/troubleshooting/connectivity/)
