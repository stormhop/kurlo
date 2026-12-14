---
title: "Performance"
description: "Fix slow typing in the URL bar and huge responses that slow Kurlo down."
---

Fix editor lag during typing and keep Kurlo responsive when working with very large payloads.

## "App feels sluggish when typing in the URL"

Open **Settings → General → Editing** and find the **Saving** row. With **Autosave** enabled, Kurlo saves after the configured delay, which defaults to 1,200 ms. If this interrupts editing, increase the delay or choose **Manual save**. Save edits with **Save** or `Cmd/Ctrl S`.

To remove stored history, open **History** in the activity rail and choose **⋯ → Clear all**. This clears history across workspaces in the current profile.

## Huge response slows everything down

Responses over 100 MB are truncated while being read; bytes beyond the cap are not kept in memory and cannot be recovered with **Save to file**. For very large downloads, use a dedicated download tool until Kurlo supports uncapped streaming-to-file.

## See also

- [Saving](/docs/guides/settings/saving/)
- [Large responses](/docs/guides/response-viewer/large-responses/)
- [Performance dock](/docs/reference/performance/)
