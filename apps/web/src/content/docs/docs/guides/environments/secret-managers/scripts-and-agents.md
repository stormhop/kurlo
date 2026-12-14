---
title: "Scripts, AI agents, and Postman Vault"
description: "Read linked secrets from pm.* scripts, keep values masked for AI agents and MCP, and run Postman Vault references unchanged."
---

Linked secrets stay masked across scripts, Agent mode, and MCP calls, and collections migrated from Postman Vault keep working with `{{vault:name}}` and `pm.vault.get()`.

## Scripts

Scripts read a linked value with `pm.environment.get("name")`. Kurlo fetches it only when the name appears in the script as a string. A linked value a script copies into another variable is stored as `[secret]`.

Scripts written for Postman Vault work too: `await pm.vault.get("name")` returns the value of the variable `name`, linked or not, and `await` can be used at the top level of a script. `pm.vault.set` and `pm.vault.unset` fail with a message, because Kurlo changes secrets only in the secret manager.

## AI agents and MCP

Requests that AI agents send through Kurlo use linked values and get `[secret]` in their place. `list_environments` shows a linked variable as `[secret from <provider>]` and lists imported secrets under `importedFrom`. Agents cannot add or change providers, links, sources or linked variables: `set_variable`, `patch_environment` and `apply_changes` refuse them.

`kurlo mcp` fetches linked values only for the workspace the app has open, with the trust and tokens you set up in the app. For any other workspace folder it stops with an error, and the agent can pass the value in `variables`.

## Postman Vault

Postman collections and environments can refer to Postman Vault as `{{vault:name}}`. Kurlo reads `{{vault:name}}` as the variable `name`, with any provider, everywhere a `{{variable}}` works: URL, params, headers, body, auth, scripts' `pm.variables.replaceIn`, the Collection Runner, `kurlo run`, load tests and AI agents. An imported collection keeps these references and lists them after the import: add a variable with each name to an environment and link it to a provider. Scripts that call `pm.vault.get("name")` keep working without changes.

Type `{{` and Kurlo offers `vault:` when the environment has secret variables. After `{{vault:`, the list shows only linked and secret variables, linked ones first, with the provider they come from. A `{{vault:name}}` that no variable matches is underlined like any undefined variable. If a variable is itself named `vault:name`, it wins.

Exported environments contain linked variables as secrets with empty values.

## See also

- [Set up and link variables](/docs/guides/environments/secret-managers/setup/)
- [Variable scopes in scripts](/docs/reference/scripting-api/variables/)
- [MCP permissions](/docs/guides/mcp-server/permissions/)
