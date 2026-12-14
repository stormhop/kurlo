---
title: "API specs and reference"
description: "List the OpenAPI specs a workspace depends on, read them from a Git repository by version, and browse each one as an API reference."
---

**Unreleased.** API specs from Git and the API reference will be available in a future Kurlo release.

When your team writes the spec first and builds the server after it, the spec lives in its own repository and is the source of truth. List those specs in the workspace, read each one as an API reference next to your requests, and keep collections on the version you choose.

## Add specs from a Git repository

1. In the sidebar, under **API specs**, click **+**.
2. Keep **Git repository** selected, enter the repository address, such as `ssh://git@bitbucket.example.com/arch/contracts.git` or `https://github.com/team/contracts.git`, and click **Find specs**.
3. Choose how versions are read with **Follow**: **Version**, **Tag** or **Branch**, and pick the branch.
4. Tick the specs to add. Kurlo lists every OpenAPI 3.x and Swagger 2.0 file on the branch with its title, version and number of operations. Files that other specs `$ref`, such as `shared/components.yaml`, are fetched with them and are not listed as specs.
5. Leave **Create a collection for each spec** ticked to get a request per operation, or clear it to only read the reference. Click **Add**.

![The Add API specs dialog with a Bitbucket repository, Version selected and the specs found on main](../../../../../assets/screenshots/api-specs-add.png)

Kurlo uses the `git` on your computer, so any host works: Bitbucket, GitHub, GitLab, GitVerse, Gitea or your own server. Access is whatever your git already has: an SSH key, a token saved in Kurlo's [Git sign-in](/docs/guides/git-workspaces/), or your credential helper. Read access is enough. Kurlo only fetches from the repository and never pushes to it.

## Versions

How a spec's version is chosen depends on **Follow**, set for the whole source:

- **Version** reads `info.version` from the spec itself. Kurlo walks the history of the spec file on the branch, and a version is the newest commit with that number. Each spec has its own version, so a repository with a folder per service works as it is. This is the default.
- **Tag** pins each spec to a git tag. Tags are sorted as versions, so `v1.10.0` comes after `v1.9.0`.
- **Branch** follows every commit on the branch.

Each spec is pinned to the version it had when you added it. To move it, pick another version in the **Pinned** column of the source page, or in the version menu of the reference. A collection linked to the spec opens the [review of changes](/docs/guides/openapi-sync/review/) and keeps its requests until you apply them.

Kurlo fetches the repository every 30 minutes while the app is open, and when you click **Fetch now** on the source page. It then tells you about two things:

- **A newer version.** `info.version` on the branch went up, or a newer tag appeared. The spec gets a dot in the sidebar and the source page offers **Review**.
- **A contract that changed while its version did not.** The newest version on the branch changed its files, or files it `$ref`s, but `info.version` stayed the same. This usually means someone forgot to raise the version. Kurlo checks the branch even when the spec is pinned to an older version. **Mark as seen** hides the warning until the next change.

Both show as a yellow dot next to the spec in the sidebar and a note on the source page. Click the arrow next to a source, or **API specs** itself, to fold it; a folded one keeps the dot. Drag the line above **API specs** to share the sidebar between specs and collections; Kurlo remembers the height. The filter at the top of the sidebar finds specs too, by path, name, version or source.

## Specs from a URL or a file

A spec that is not in a repository you can read, such as a partner's API, can be added by URL or by file path. Choose **URL** or **File** in the same dialog. A URL may use `{{variables}}` from the active environment. A file path is relative to the workspace folder, and files the spec `$ref`s are read too. These specs have no versions to pick: Kurlo reads the latest content.

## Read the API reference

Click a spec in the sidebar, or choose **API reference** in the menu of a collection that is linked to a spec.

![The API reference of a spec from Git, with the operations of the Invoices tag and the body fields of Create invoice](../../../../../assets/screenshots/api-specs-reference.png)

- **Operations** lists operations by tag, with a filter. Each operation shows its path, parameters, request body and responses. Schemas are shown as a tree of fields with types, required fields, enums and limits. Click a type to open the schema.
- **Schemas** lists the spec's schemas, each with an example built from it and **Used in**, the operations that use it.
- Webhooks of OpenAPI 3.1 are listed after the operations.
- Drag the edges of the list on the left and the panel on the right to resize them. Kurlo remembers both widths.

When the spec has a collection, a dot next to each operation shows whether a request calls it, and the panel on the right lists those requests. **Try it**, next to the operation's path, opens a draft request built from the spec's example in that collection. Save the draft to keep it.

The version menu in the header lets you read another version or branch without changing the pin. A banner shows which version you are reading, with **Pin** to move the workspace to it.

## Link a collection to a spec

A collection created from a spec is linked to it already. To link an existing collection, open its settings, choose the **OpenAPI** tab, pick the spec under **Workspace API spec** and click **Link**. Requests are matched to operations by method and path, as with any [OpenAPI source](/docs/guides/openapi-sync/connect/).

![The source page of a Git repository with a newer version of a spec and its pinned version](../../../../../assets/screenshots/api-specs-source.png)

## Limits and details

- The list of sources and specs is saved in `workspace.yml` under `apiSpecs`, and a linked collection has `openapi.spec`. Both go to Git with the workspace. The fields are in the [YAML format reference](/docs/reference/kurlo-yaml-format/workspace/#api-specs).
- Kurlo keeps a partial copy of each repository in its own data folder, not in the workspace. Files over 1 MB are downloaded only when a spec needs them.
- Spec search looks at the first 400 YAML and JSON files of a branch and skips folders such as `node_modules`, `vendor`, `build` and those starting with a dot.
- A `$ref` must stay inside the repository. A `$ref` to a URL is kept as it is and is not followed.
- The version history covers the latest 1000 commits that touch the spec and the files it `$ref`s.
- AsyncAPI files are listed but not added; [import them](/docs/guides/import-export/asyncapi/) instead.
- `kurlo openapi check` fetches the repository and compares the collection with the pinned version, so it works in CI too. See [OpenAPI sync in CI and teams](/docs/guides/openapi-sync/automation/).

## See also

- [Review OpenAPI changes](/docs/guides/openapi-sync/review/)
- [Connect an OpenAPI spec](/docs/guides/openapi-sync/connect/)
- [Git workspaces](/docs/guides/git-workspaces/)
