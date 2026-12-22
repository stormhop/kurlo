---
title: "Inheriting auth"
description: "Set collection or folder defaults and understand request overrides."
---

Set auth once on a collection or folder and let its requests inherit it, instead of repeating the same credentials on every request.

## Inherit auth from a folder or collection

1. Open the collection's **⋯** menu, choose **Settings** and set the auth in **Auth**. For part of a collection, do the same in a folder's **Settings**.
2. On each request, set **Authorization** to **Inherit auth**.

![Folder settings with a default header and Bearer auth](../../../../../assets/screenshots/folder-settings.png)

For OAuth 2.0, get the token in the same **Auth** tab; see [Share one token between requests](/docs/guides/authentication/oauth2/#share-one-token-between-requests). To switch between several users, use [OAuth 2.0 profiles](/docs/guides/authentication/oauth2/#oauth-20-profiles).

A request set to **Inherit auth** uses the auth of the nearest enclosing folder that sets one, or the collection's when none does. A request with its own auth type overrides it. See [Folder defaults](/docs/guides/collection-defaults/folders/) and [Precedence](/docs/guides/collection-defaults/precedence/).

## The Auth tab wins over a hand-written header

Auth is applied after your header rows. A request that has bearer auth configured **and** an `Authorization` header typed by hand sends the one from the Auth tab, and the same goes for whatever header name an API key is configured under. The response panel names the header that was replaced. To send your own header, set Auth to **No auth**.

## Imported folder auth

Postman and Bruno folders that have their own auth keep it as folder auth. Insomnia v5 folder auth is kept too; from a v4 export it is flattened into request-level or collection-level settings where Kurlo can represent it. After a large import, spot-check the Auth tab of the most sensitive requests.

## Secrets and storage

Never paste secrets into request URLs or committed YAML. Use secret environment variables or the auth fields themselves:

- Auth fields in Kurlo's local profile are encrypted at rest with AES-256-GCM. Kurlo writes the key to the operating system's credential store when it can and keeps a `0600` recovery-key file in its app-data directory.
- In Git-backed workspaces, the shared YAML gets `{{kurloSecret:...}}` placeholders, while the real values stay in the encrypted local profile.
