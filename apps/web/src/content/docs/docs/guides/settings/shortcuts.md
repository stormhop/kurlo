---
title: "Shortcuts"
description: "Change any keyboard shortcut, resolve conflicts, and reset bindings to defaults in Settings."
---

Open **Settings → Shortcuts** to remap Kurlo's keyboard bindings to match your editor or previous API client.

![Shortcut settings with commands grouped by area](../../../../../assets/screenshots/settings-shortcuts.png)

## Rebind or reset shortcuts

1. Find the command under its group (**Global**, **Requests**, **Sidebar**, or **Agent**).
2. Click the current key combination — the line under the row shows that Kurlo is listening for a new shortcut.
3. Press the replacement combination (or `Escape` to cancel). If another command already uses that combination, Kurlo flags the conflict so you can adjust it.
4. Use the row reset control to restore a single command, or **Reset all** to return every binding to its default.

Custom bindings are saved per device and stay out of shared Git workspaces. On macOS, Kurlo displays `Cmd` (and shows hints on toolbar buttons); on Windows and Linux it displays `Ctrl`.

## See also

- [Keyboard shortcuts reference](/docs/reference/keyboard-shortcuts/) — complete list of commands and default bindings
- [Remapping shortcuts](/docs/reference/keyboard-shortcuts/remapping/) — rules and modifier notes
