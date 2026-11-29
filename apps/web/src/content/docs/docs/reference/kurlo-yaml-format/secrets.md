---
title: "Secrets and Git behavior"
description: "How secret values become placeholders in YAML and stay out of Git."
---

## Secrets

Shared YAML files may contain placeholders in sensitive request auth fields and in rows marked `secret: true`.

```text
{{kurloSecret:<stable key>}}
```

Kurlo stores the actual values in its encrypted local `requests.json` profile. They are not part of the workspace directory or this shared public contract.

Secret-aware tools should preserve placeholders as-is. If a tool cannot resolve a placeholder, it should keep the placeholder instead of replacing it with an empty string.

## Git behavior

Kurlo treats these paths as managed Git content:

- `kurlo.yml`
- `.gitignore`
- `workspaces/**/*.yml`

Other files in the repository are intentionally left alone by commit, discard, stash, and conflict-resolution operations unless Kurlo explicitly adds support for them in a future format version.

## See also

- [Secret variables and environment safety](/docs/guides/environments/secrets/)
- [Set up a Git workspace](/docs/guides/git-workspaces/setup/)
- [Recover an encrypted profile](/docs/guides/backup-recovery/recover/)
