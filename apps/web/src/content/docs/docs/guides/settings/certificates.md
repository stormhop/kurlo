---
title: "Certificates"
description: "Trust internal servers signed by a corporate certificate authority without installing its root in the operating system."
---

**Unreleased.** Extra CA certificates will be available in a future Kurlo release.

Kurlo trusts the certificates in your operating system's store. When an internal API, Vault server, AI gateway or update mirror is signed by a corporate certificate authority that your system does not trust, add its root certificate in **Settings → Certificates** instead of turning off certificate verification.

![Certificates settings with a certificate managed by system policy and two added by the user](../../../../../assets/screenshots/settings-certificates.png)

## Add a certificate

1. Open **Settings → Certificates**.
2. Select **Add certificate** and choose the CA file. PEM (`.pem`, `.crt`) and DER (`.cer`) files work, and a PEM file can hold several certificates.
3. Check the row: it shows the certificate name and when it expires. An expired certificate or a file Kurlo cannot read is shown in red.

The change applies to the next connection, without a restart. Select **Remove** to stop trusting a certificate.

Kurlo keeps the path to the file, not a copy, so replace the file in place when your organization renews its CA.

## What uses these certificates

Added certificates are trusted in addition to the system store for:

- HTTP, GraphQL, gRPC, WebSocket, Socket.IO, SSE, MQTT and Kafka requests, `pm.sendRequest` and OAuth 2.0 token requests;
- AI connections and the Kurlo agent;
- secret managers such as Vault and Passwork (a Vault **CA certificate** set on the provider still takes precedence);
- API specs fetched from a URL, and MCP sign-in;
- update checks, including an internal [update mirror](/docs/getting-started/installation/air-gapped/#use-an-internal-update-mirror).

A request with **SSL verification** turned off skips verification entirely and does not need the certificate.

## Managed certificates

Administrators can add certificates for every user with `caCertificates` in `policy.json` or the `KURLO_EXTRA_CA_CERTS` environment variable. They appear under **Managed by your organization** and cannot be removed in the app. See [Air-gapped & restricted networks](/docs/getting-started/installation/air-gapped/#trust-an-internal-certificate-authority).

## Limits and details

- Git-backed workspaces and API specs from Git use your system `git`, which reads its own settings such as `http.sslCAInfo`.
- Claude Code and Codex run as separate programs with their own certificate settings.
- The list of certificates stays on this device and is not included in **Export all data**.

## See also

- [Proxy](/docs/guides/settings/proxy/)
- [Client certificates (mTLS)](/docs/guides/request-settings/client-certificates/)
- [Air-gapped & restricted networks](/docs/getting-started/installation/air-gapped/)
