---
title: "Basic Auth"
description: "Send a username and password with HTTP Basic authentication."
---

Use Basic auth when the API takes a username and password with every request.

1. In **Authorization**, choose **Basic auth**.
2. Enter the username and the password, or `{{variables}}` that hold them.

Kurlo base64-encodes them and sends `Authorization: Basic …`. Basic auth sends the password with every request, so use it only over HTTPS.

## See also

- [Digest Auth](/docs/guides/authentication/digest/)
- [Inheriting auth](/docs/guides/authentication/inheritance/)
- [Secret variables and environment safety](/docs/guides/environments/secrets/)
