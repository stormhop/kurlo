---
title: "Set up and link variables"
description: "Add a secret provider, trust providers from Git, link variables or import whole secrets, and manage the in-memory cache."
---

Add a provider once in `workspace.yml`, link individual variables or import every key of a secret, and let Kurlo fetch values on demand without writing them to Git.

## Set it up

1. [Add a provider](#add-a-provider) for your vault and test the connection.
2. [Link a variable](#link-a-variable) to a path in it.
3. Send a request. Kurlo fetches the value on the first use.

## Add a provider

1. Open **Environments** in the sidebar and click **+** next to **Secret providers**.
2. Choose the provider type and fill in its address, account, region or project.
3. Click **Save**, then **Test connection**.

Provider settings are saved in `workspace.yml`, so a Git workspace shares them with your team. Tokens and keys you enter under **On this device** are stored only on this computer, encrypted like other local secrets. Each person signs in on their own device.

![Secret providers: Vault, 1Password and AWS connected, and a Google Cloud provider from workspace.yml waiting to be trusted](../../../../../../assets/screenshots/secret-managers-providers.png)

## Link a variable

Hover a variable row in an environment and click the link icon next to its value. Choose the provider and enter the path:

- Vault: the API path, for example `secret/data/app` for KV v2, and the key in **Field**.
- 1Password: `op://Vault/Item/field`, or `op://Vault/Item` with the field label in **Field**. When several sections use the same label, choose the section-qualified field in **Browse**.
- AWS: the secret name or ARN, or the parameter name. For a JSON secret, put the key in **Field**. AWS Secrets Manager accepts a version ID or staging label such as `blue-green` in **Version**.
- Google Secret Manager: the secret name, or `projects/<project>/secrets/<name>` for another project. **Version** is a version number; without it Kurlo reads `latest`.
- Azure Key Vault: the secret name. **Version** is a version id.
- Bitwarden: the secret id or its name. For `projects/<project id>`, put the secret name in **Field**.
- For [Passwork](/docs/guides/environments/secret-managers/providers/#passwork), type the item name and click **Search**. Check the folder and ID if names match. Select the item, then pick the password, login or a custom field. **Test** lists the available fields. To link offline or without search permission, choose **Enter ID** and paste just the item ID. (unreleased)
- Doppler: `project/config` with the secret name in **Field**, or `project/config/NAME`.
- Infisical: the environment slug and an optional folder, such as `prod/backend`, with the secret name in **Field**.
- KeePassXC: the URL saved in the entry, such as `https://api.example.com`. Without a field, Kurlo uses the password; **Field** can be `username`, `password`, `totp`, `title` or the name of a `KPH:` attribute. If several entries match the URL, put the entry title or UUID in **Entry**.
- Command: the path the command receives as `{path}`.
- Environment variables: the variable name.

The Passwork link keeps the item ID and the original field key, so renaming the item does not break the link. Kurlo remembers names of linked items encrypted on this device. Existing links show their ID until you search for or read the item. For Russian accounts, the app displays **Логин** for `login` and **Пароль** for `password`. The app uses the device language until you check the connection. Custom field names are case-sensitive. (unreleased)

For providers that read JSON objects, put the key in **Field**.

You can also paste a reference copied from the provider into **Path**. Kurlo recognizes it, picks the matching provider and fills in the path, field and version:

| Paste | Becomes |
|---|---|
| `op://Payments/Stripe/credential` | 1Password reference |
| `arn:aws:secretsmanager:eu-central-1:123456789012:secret:prod/db-AbCdEf` | AWS Secrets Manager secret, on the provider in that region |
| `arn:aws:ssm:eu-central-1:123456789012:parameter/prod/api-key` | Parameter `/prod/api-key` |
| `projects/my-project/secrets/db/versions/3` | Google secret `projects/my-project/secrets/db`, version `3` |
| `https://team.vault.azure.net/secrets/db-password/0b1c…` | Azure secret `db-password` and its version, on the provider for that vault |
| `https://vault.example.com/v1/secret/data/app` or a Vault UI link | Vault path `secret/data/app`, on the provider with that address |

Add `#key` to the end of any of them to fill **Field**. If no provider matches, Kurlo says which one to add.

**Browse** lists what the provider can show you: Vault mounts, folders and secrets, 1Password vaults, items and fields, AWS secrets and parameters, Google and Azure secrets, Bitwarden projects and secrets, Doppler projects, configs and secret names, and Infisical environments, folders and secret names. KeePassXC cannot list entries, so type the URL. Click an entry to use it, or **Open** to go inside. Browsing shows names only, and needs the provider to be trusted. Vault lists the paths its policy permits. Google Cloud and Azure check the permission to list secrets when you click **Test connection**. If listing is forbidden, enter a known path and click **Test** on the link to check read access.

Click **Test** to fetch the secret without showing it. Kurlo reports its length and the fields it has. **Reveal** shows the value for 30 seconds. **Link** replaces the value with the reference and saves the environment right away.

![Linking apiToken to a Vault secret picked with Browse and checked with Test](../../../../../../assets/screenshots/secret-managers-link.png)

A linked row shows **Linked** and the reference instead of a value. Click the reference to change or unlink it. Inherited environments and `{{name}}` suggestions show where the value comes from.

## Import a whole secret

To turn every key of a secret into variables, open the environment and click **Add source** under **Imported from secret managers**. Choose the provider and the secret: a Vault KV secret, a 1Password item (`op://Vault/Item`), a JSON secret in AWS, Google Cloud or Azure, a Bitwarden project (`projects/<project id>`), a Doppler config (`project/config`), an Infisical folder (`prod/backend`) or a KeePassXC entry by its URL. **Browse** helps you find it. **Prefix** is added before each key, so `db_` turns `password` into `db_password`. **Load keys** reads the current field names from the provider each time you click it.

The source lists each key and the variable it becomes. Clear a key's checkbox to skip it. A key is marked when something else wins:

- **The variable row wins:** the environment, or one it inherits from, has a row with that name.
- **… wins:** a later source in the same environment imports the same name.
- **Not in the secret:** the key is listed in the file but the secret no longer has it.

Kurlo keeps the key names, not the values, on this device so `{{name}}` suggestions and sends work before you open the provider again. Another person sees **Keys are not loaded on this device yet** until they click **Load keys**. Sources are saved in the environment file as `secretSources`; see the [environment reference](/docs/reference/kurlo-yaml-format/environment/).

A value a script sets for an imported variable lasts for the session and is not saved.

## Trust on this device

A provider from a cloned or pulled workspace is not trusted until you review it. Until then, Kurlo sends no credentials to it, and requests that use its variables are not sent. Kurlo asks again when the address, namespace, account, region, profile, project, command or sign-in method changes. Providers you add or edit in Kurlo are trusted on your device right away.

Open the provider and click **Review and trust**, or **Revoke trust** to stop using it on this device.

## When a value cannot be fetched

Kurlo never sends a request with an empty secret. If a linked variable the request uses cannot be resolved, the response area lists each one with the reason and a button that fixes it: **Sign in**, **Review**, **Open provider** or **Edit link**. **Retry** clears the cache and sends again. Linked variables the request does not use do not block it.

The **Response time** breakdown shows how long Kurlo spent fetching linked secrets.

## Cache

Fetched values stay in memory for five minutes by default. Change it per provider under **Cache**: 1 minute, 5 minutes, 15 minutes, the whole session, or **Custom** with any duration up to 24 hours, such as `2h`. A longer time means fewer calls to the provider; it does not use more memory, because Kurlo keeps one copy of each value either way. Vault dynamic secrets expire earlier when their lease ends. **Refresh secrets** on the providers page or in the command palette clears the cache.

## See also

- [Providers and permissions](/docs/guides/environments/secret-managers/providers/)
- [CLI, CI, Runner, and load tests](/docs/guides/environments/secret-managers/ci-and-automation/)
- [Scripts, AI agents, and Postman Vault](/docs/guides/environments/secret-managers/scripts-and-agents/)
