---
title: "Ask for a value on send"
description: "Type a one-time code, an order number or any other value that changes each time when you press Send."
---

Some values are different on every send, such as a one-time code or an order number. Write them as `{{?Name}}` and Kurlo asks for them when you press **Send**, so you do not edit the request or keep them in an environment.

## Ask for a value

1. Type `{{?One-time code}}` where the value belongs: in the URL, parameters, headers, body or **Auth**.
2. Press **Send**. Kurlo opens a form with one field per name.
3. Fill it in and press `Enter`. **Cancel** or `Esc` sends nothing.

![The Enter values form with an order number and a suggested page size](../../../../../assets/screenshots/ask-on-send.png)

To start with a suggested value, add it after `=`:

```
GET https://api.example.com/orders/{{?Order number}}?size={{?Page size=20}}
```

The next time you send, the fields hold your last answers. They stay in memory until you close Kurlo and are never written to the workspace. The sent URL and headers can still show them in [history](/docs/guides/history/).

A name used in several places is asked once. You can also put `{{?Name}}` in an environment variable, and every request that uses the variable asks for it.

## In a collection run

The Collection Runner asks once before the run starts and uses the answers for every request and iteration.

`kurlo run` and `kurlo mcp` cannot ask. Pass the value as a variable with the same name:

```bash
kurlo run --collection Shop --var "Order number=1042"
```

Without it, and without a suggested value, the request fails and names what is missing.

## Limits and details

- WebSocket and Socket.IO requests ask when you connect, and later messages use the same answers.
- A `{{?Name}}` inside a script is not asked for.
- Bruno's `{{?name}}` prompts and Insomnia's `{% prompt %}` tags keep working after import.

## See also

- [Variable scopes](/docs/guides/environments/scopes/)
- [Dynamic variables](/docs/guides/environments/dynamic-variables/)
- [Test data for a collection run](/docs/guides/collection-runner/data/)
