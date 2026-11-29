---
title: "Export all data"
description: "Export every workspace, history entry, cookie and preference to one JSON backup, and see what it leaves out."
---

Export all data before an upgrade, a move to another computer, or anything else you would not want to undo by hand. The backup is one JSON file.

Open **Settings -> General -> Data -> Export all data**.

![Export confirmation warning that the backup contains secrets and excludes unsaved changes](../../../../../assets/screenshots/backup-export-warning.png)

The JSON backup includes:

- Workspaces, collections, folders, environments, and saved requests.
- Request history and workspace cookie jars.
- Collection defaults and request settings.
- Theme, autosave mode, shortcut overrides, and request-default preferences.
- Global proxy configuration except its password.

It does not include:

- Unsaved request edits in manual-save mode.
- The global proxy password.
- External folder or Git repository contents and Git history.
- Other local UI preferences, including the default workspace location and automatic-update preference.

:::caution
The exported JSON is not encrypted. It can contain auth tokens, OAuth credentials, AWS keys, cookies, and environment values marked secret. Store it like a password file and never commit it to a public repository.
:::

## See also

- [Restore an all-data export](/docs/guides/backup-recovery/restore/)
- [Export and share](/docs/guides/import-export/export/)
- [Filesystem backup](/docs/guides/backup-recovery/filesystem/)
