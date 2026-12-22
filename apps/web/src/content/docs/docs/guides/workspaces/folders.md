---
title: "Folders and defaults"
description: "Group a collection's requests into nested folders and give a folder its own defaults."
---

<span id="folders"></span>

Folders split a large collection by feature, version or test scenario, and can give their requests shared auth, headers and scripts. They are optional.

## Creating a folder

- Collection `⋯` menu → **Add folder**
- Inside a folder, the folder's `⋯` menu → **Add subfolder**

Empty folders are kept, so you can create the structure before the requests.

## Collection defaults

Open a collection workspace to configure reusable headers, variables, auth, scripts, tests, and transport settings. Requests can override headers and settings per field; auth is inherited only when the request uses **Inherit auth**. Active environment values override collection variables with the same key.

To set headers, authentication, a pre-request script, or tests for a folder and its subfolders, click the folder's name in the sidebar, or open its **⋯** menu and choose **Settings**. The arrow next to the name expands or collapses the folder. See [Folder defaults](/docs/guides/collection-defaults/folders/) for inheritance and storage.

## Folder menu

The `⋯` next to a folder offers:

- **Add request** — drops a new request inside this folder
- **Add subfolder** — creates a child folder
- **Run folder** — Collection Runner scoped to just this folder's requests
- **Settings** — edit the folder's defaults
- **Rename** — inline rename
- **Delete folder** — asks for confirmation before removing the folder and its contents.

## Limits and details

- **Depth.** Folders nest up to 4 levels deep.
- **Size.** Once a folder holds 100 requests, **Add request** is turned off in its menu, and moving, duplicating or pasting more requests into it is refused. Each folder has its own limit: requests in subfolders and at the collection root do not count toward it.
