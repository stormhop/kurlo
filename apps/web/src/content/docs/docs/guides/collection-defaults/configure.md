---
title: "Configure collection defaults"
description: "Set the headers, variables, auth, scripts and settings every request in a collection inherits."
---

Collection defaults are the settings every request in a collection shares: the base headers, the auth, common variables and scripts. Set them once here instead of on each request.

1. Open the collection's **⋯** menu and choose **Settings**.
2. Pick the tab for what you want to share, such as **Headers** or **Auth**, and fill it in.
3. With manual saving, click **Save**.

![Collection settings with reusable default HTTP headers](../../../../../assets/screenshots/collection-defaults.png)

Requests pick the defaults up when they are sent. A request can still override a header or a setting, and uses the collection's auth when its own is set to **Inherit auth**.

## Available defaults

| Tab | What it defines |
|-----|-----------------|
| Overview | Documentation, pinned environments, and a summary of every default below. |
| Headers | Header rows merged into child requests. |
| Vars | Collection variables, including values marked secret. |
| Auth | Default authentication scheme and credentials. See [Authentication](/docs/guides/authentication/) for supported schemes. |
| Script | Collection JavaScript that runs before each request. |
| Tests | Collection JavaScript that runs after each response. |
| Proxy | Transport defaults such as HTTP version, TLS verification, client certificates, redirects, and proxy URL. |

## Overview

The **Overview** tab shows what the collection applies to its requests at a glance:

- **Applied to every request** lists Headers, Variables, Auth, Pre-request script, Tests, and Proxy and settings with what each one sets (for example *2 headers*, *Bearer token*, *12 lines* or *None*). Click a row to open its tab.
- **Documentation** shows the collection notes as rendered Markdown; **Edit** switches to the text, and **Done** or **Esc** back. Long documentation is folded under **Show all**; documentation over 256 KB is saved but not previewed.
- **Environments** pins the environments the switcher lists while you work in the collection and picks the default one.

Click the collection name at the top to rename it in place (**Enter** saves, **Esc** cancels). **Run** opens the collection runner and **New request** adds a request to the collection. The **•••** menu holds **Export…**, **Reset defaults**, and **Delete collection**.
