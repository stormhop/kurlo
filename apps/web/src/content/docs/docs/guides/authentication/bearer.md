---
title: "Bearer token"
description: "Send an access token directly or read it from an environment."
---

Use a bearer token when the API gives you an access token to send in the `Authorization` header.

1. In **Authorization**, choose **Bearer token**.
2. Paste the token, or better, type `{{` and pick the variable that holds it, such as `{{authToken}}`.

Kurlo sends `Authorization: Bearer <token>`.

![Bearer authentication configured with a masked environment token](../../../../../assets/screenshots/auth-bearer.png)

To get the token from a login request automatically, see the tutorial [Log in once, reuse the token](/docs/getting-started/tutorials/login-token/). For OAuth 2.0 providers, use the [OAuth 2.0](/docs/guides/authentication/oauth2/) auth type instead.

## Variables in auth fields

Every field on the Auth tab, at request and collection level, takes `{{variables}}`: type `{{` to pick one from the active environment. An undefined variable is underlined in red. A secret field shows a value made only of variables, such as `{{token}}`, as plain text, and hides anything else behind dots.

## Limits and details

- **Token from another computer.** If a saved token is unavailable on this device, the Token field says so. Enter a replacement, or choose **Clear** to remove the reference. Editing other fields keeps the reference for devices that have the token.
