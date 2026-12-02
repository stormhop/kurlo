---
title: "Restore an all-data export"
description: "Replace the local profile with an all-data export, and what to reconnect afterwards."
---

Restore an all-data export to move to a new computer or roll back to a backup. Restoring replaces everything in the current profile.

1. Export the current profile first if it is still usable.
2. Open **Settings -> General -> Data -> Import all data**.
3. Select a JSON file saved with **Export all data**. Kurlo refuses any other file (unreleased).
4. Compare the number of saved requests you have with the number in the backup (unreleased), and confirm the replacement.
5. Re-enter the global proxy password and reconnect any external workspace paths if needed.

Import replaces the local workspaces, collections, requests, environments, history, and cookies in the current profile. It is not a merge operation.

For cross-machine migration, the all-data export is usually safer than copying encrypted files because it does not depend on an OS credential-store entry.

## Undo an import

**Unreleased.** The copy made before an import will be available in a future Kurlo release.

Before replacing anything, Kurlo copies the current data to the `import-backups` folder in its [data directory](/docs/guides/backup-recovery/filesystem/) and keeps the three latest copies. If the copy cannot be made, nothing is imported. To go back:

1. Quit Kurlo and open the newest folder in `import-backups`.
2. Copy `requests.json`, `history` and `request-view.json`, if present, back to the data directory, replacing what is there.
3. Replace `kurlo.yml` and the `workspaces` folder in your workspace location with the copies. By default, the location is the `workspaces` folder inside the data directory.

A copy has the same protection as the originals: `requests.json` is encrypted with the key on this computer, and workspace files are plain YAML.

## See also

- [Export all data](/docs/guides/backup-recovery/export/)
- [Recover an encrypted profile](/docs/guides/backup-recovery/recover/)
- [Default location and data](/docs/guides/settings/storage/)
