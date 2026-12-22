---
title: "From Insomnia"
description: "Export a collection from Insomnia and import it into Kurlo with its folders and environments."
---

Kurlo reads Insomnia's own export, so requests, folders, environments and scripts move in one step.

## Export from Insomnia

Export the collection as **Insomnia v5**, a YAML file. A v4 JSON file from an older Insomnia works too, with the limits listed below.

## Import into Kurlo

In the Collections sidebar, choose **⋯ → Import collection…**. Select **Insomnia export**, click **Import**, then select the file. You can also drop the file into the Kurlo window.

## What carries over

- HTTP, GraphQL, gRPC, WebSocket and Socket.IO requests, in the same folders and order.
- Headers, auth and scripts of the collection and its folders. Requests keep inheriting them.
- Environments. The base environment becomes a Kurlo environment named after the collection, and each sub-environment inherits from it. Confidential values are marked secret. A nested value such as `host.url` becomes a variable with that name.
- Folder variables, which become entries in the request's [Vars tab](/docs/guides/environments/request-variables/). Inner folders override outer folders.
- References such as `{{ _.base_url }}`, which become `{{base_url}}`.
- The tags `{% uuid %}` and `{% now %}`, which become [dynamic variables](/docs/guides/environments/dynamic-variables/), and `{% prompt %}`, which [asks for the value on send](/docs/guides/environments/ask-on-send/).
- Scripts. `insomnia.` becomes `pm.`.

A file with only environments adds them to the workspace.

<span id="insomnia-specific-gotchas"></span>

## Limits and details

- **Other template tags**, such as `{% response %}`, stay as text. Replace them with a [Post Response variable](/docs/guides/environments/request-variables/) or a script.
- **Not imported:** cookies, certificates, test suites, response examples, mock servers and MCP clients.
- **Vault secrets** are encrypted in the export. Add their values in Kurlo.
- **v4 JSON:** environments are not created, folder headers, auth and scripts are skipped, and `{{ _.name }}` references stay as written.

## See also

- [After import, verify](/docs/getting-started/migrating/verify/)
- [Import and export](/docs/guides/import-export/)
- [Manage and switch environments](/docs/guides/environments/manage/)
