---
title: "API key"
description: "Attach a key to a request header or query parameter."
---

Use an API key when the API identifies you with a fixed key in a header or a query parameter.

1. In **Authorization**, choose **API key**.
2. Enter the parameter name the API expects, such as `X-API-Key` or `apikey`, and the key. Use a `{{variable}}`, such as `{{apiKey}}`, so the key can stay in a secret environment variable.
3. Choose where it goes:
   - **In header**: sent as a request header with that name.
   - **In query string**: appended to the URL when the request is sent, and not stored in the URL field.

## See also

- [Inheriting auth](/docs/guides/authentication/inheritance/)
- [Secret variables and environment safety](/docs/guides/environments/secrets/)
- [Bearer token](/docs/guides/authentication/bearer/)
