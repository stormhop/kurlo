---
title: "Log in once, reuse the token"
description: "Save the token a login request returns and send it with every other request in the collection."
---

Many APIs hand out an access token from a login endpoint and expect it on every later call. In this tutorial you send the login request once, Kurlo stores the token, and every other request in the collection picks it up on its own. It takes about ten minutes.

The examples use an API with `POST /login`, which returns `{"access_token": "…"}`, and a protected `GET /orders`. Replace the paths and field names with your API's.

If your API uses OAuth 2.0, skip this tutorial: the [OAuth 2.0 auth type](/docs/guides/authentication/oauth2/) fetches and refreshes the token for you.

## 1. Keep the credentials in an environment

1. Open **Environments** in the activity rail and click **New environment** (`+`). Name it `Local`.
2. Add `baseUrl`, `username` and `password`.
3. Mark `password` as **secret**, so it is masked on screen and kept out of exports.
4. Select `Local` in the environment switcher.

## 2. Create the login request

1. In a collection, add a request named `Log in`.
2. Set it to `POST {{baseUrl}}/login`.
3. In **Body**, choose JSON and enter:

   ```json
   {
     "username": "{{username}}",
     "password": "{{password}}"
   }
   ```

4. In **Authorization**, choose **No auth**. This request is how you get a token, so it must not send one.

## 3. Save the token from the response

Open **Scripts** on `Log in` and add a test script:

```js
pm.test("logged in", () => pm.response.to.have.status(200))

pm.environment.set("authToken", pm.response.json().access_token)
```

Send `Log in`. The **Scripts** tab of the response shows the test passing, and the `Local` environment now has an `authToken` variable. Mark it **secret** as well.

## 4. Send the token with every request

Set the auth once on the collection rather than on each request:

1. Open the collection's **⋯** menu, choose **Settings** and go to **Auth**.
2. Choose **Bearer token** and enter `{{authToken}}` as the token.
3. On the other requests in the collection, set **Authorization** to **Inherit auth**.

Send `GET {{baseUrl}}/orders`. It goes out with `Authorization: Bearer <token>`.

To check where a value comes from, hover `{{authToken}}` in the collection's Auth tab: the card shows its value and its scope, **Environment · Local**.

![Hover card for the host variable with its value from the Staging environment](../../../../../assets/screenshots/variable-hover.png)

## 5. Run the whole collection

Put `Log in` first in the collection, then click the collection name and press **Run**. The [Collection Runner](/docs/guides/collection-runner/) sends `Log in`, the script stores a fresh token, and every later request uses it. Keep the run sequential: in a parallel run, requests do not wait for the login.

`kurlo run` works the same way, so the collection also runs in CI. Pass the password from the CI environment with `--var password="$API_PASSWORD"`; see [Test an API in CI](/docs/getting-started/tutorials/test-in-ci/).

## When the token expires

Send `Log in` again. To refresh the token without leaving the request you are working on, turn on **Allow pm.sendRequest** in the request's Settings tab and fetch the token from a pre-request script with [`pm.sendRequest`](/docs/reference/scripting-api/send-request/). [Script patterns](/docs/guides/scripting/patterns/) shows both ways.

## Next steps

- [Folder defaults](/docs/guides/collection-defaults/folders/): give part of a collection its own auth.
- [Variable scopes](/docs/guides/environments/scopes/): which value wins when the same name is set in several places.
- [Variables from scripts](/docs/guides/environments/scripts/): `pm.environment`, `pm.collectionVariables` and `pm.variables`.
