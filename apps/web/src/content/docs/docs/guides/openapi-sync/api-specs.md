---
title: "API specs and reference"
description: "List the OpenAPI specs a workspace depends on, read them from a Git repository by version, and browse each one as an API reference."
---

When your team writes the spec first and builds the server after it, the spec lives in its own repository and is the source of truth. List those specs in the workspace, read each one as an API reference next to your requests, and keep collections on the version you choose.

## Add specs from a Git repository

1. In the sidebar, click **+** next to **Specs**, under your collections.
2. Keep **Git repository** selected, enter the repository address, such as `ssh://git@bitbucket.example.com/arch/contracts.git` or `https://github.com/team/contracts.git`, and click **Find specs**.
3. Choose how versions are read with **Follow**: **Version**, **Tag** or **Branch**, and pick the branch or the tag. With **Tag**, Kurlo lists the specs in that tag.
4. Tick the specs to add. Kurlo lists every OpenAPI 3.x and Swagger 2.0 file on the branch by its `info.title`, with its path, version and number of operations or webhooks. In a long list, type in **Filter by path or title**, and use **Clear all** or **Select all** for the specs shown. Files that other specs `$ref`, such as `shared/components.yaml`, are fetched with them and cannot be added on their own, even when they have an `openapi` header of their own. Files with neither operations nor webhooks are listed under **No operations** and are not ticked: add one to read its schemas in the reference. Kurlo creates no collection for a spec without operations, including one with webhooks only; its reference opens on the first webhook or on **Schemas**.
5. Leave **Create a collection for each spec** ticked to get a request per operation, or clear it to only read the reference. Click **Add**.

![The Add specs dialog with a Bitbucket repository, Version selected and the specs found on main](../../../../../assets/screenshots/api-specs-add.png)

To keep a file out of the list, such as a template for new APIs or an old proof of concept, point at it and click **Ignore**. Ignored files move to **Ignored** at the end of the list and are saved with the source in the workspace, so the whole team skips them. **Restore** brings one back. To change the list later, open the source and click **Add spec**; with nothing ticked, the button saves the list as **Save**.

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

Both changes appear as a yellow dot next to the spec in the sidebar and a note on the source page. Click the arrow next to a source to collapse it. The dot stays visible on the source, and on the **Specs** header when the group is collapsed or further down the list.

The sidebar names each spec by its `info.title`. When several specs from one source share a title, Kurlo adds the folder that tells them apart, such as **Profile API** `user-profile`. Hover over a spec to see its full path. **Filter requests and specs** at the top of the sidebar finds specs by path, name, version or source, together with your requests.

**Specs** scrolls with your collections. While the list of collections is longer than the sidebar, the **Specs** header stays at the bottom edge: click it to go to the specs. Click the header again to collapse the group.

The **•••** button of a source or spec, or a right-click on it, opens its actions: fetch, review a new version, create a collection, copy the path or remove it. Hover over a linked spec and click the collection icon to jump to its collection; the book icon on a collection takes you back to the spec. **•••** next to **Specs** fetches every source at once and collapses or expands them all.

<span id="specs-from-a-url-or-a-file"></span>

## Specs from a URL, a file or a folder

A spec that is not in a repository you can read, such as a partner's API, can be added by URL or by file path. Choose **URL** or **File system** in the same dialog. For a file, click **Choose file…**, drop the file onto the dialog or type its path; **Name** suggests the spec's `info.title`.

For a folder of specs, click **Choose folder…**, drop the folder onto the dialog or type its path. Kurlo searches the folder and its subfolders the same way it searches a repository: it lists every OpenAPI and Swagger file by its `info.title`, ticks the specs with operations, and shows files that other specs `$ref` as shared. Each spec you tick is added as a file of its own, so it reads the latest content and is checked for changes on its own. The folder is read once: to pick up a spec added to it later, open the dialog with the folder again. Specs that are already in the workspace are marked **Already added**.

![The Add specs dialog listing the specs found in a local folder](../../../../../assets/screenshots/api-specs-add-folder.png)

You can also drop an OpenAPI or Swagger file, or a folder of specs, from your file manager:

- **Onto Specs in the sidebar**, its header or its list: the dialog opens with the file or folder filled in, so you decide which specs to add and whether to create collections.
- **Anywhere else** in the window: Kurlo adds the spec and creates a collection linked to it at once. A file that is already in Specs opens its reference instead. These specs have no versions to pick: Kurlo reads the latest content. Files the spec `$ref`s are read too.

A URL or a file path may use `{{variables}}` from the active environment.

A file path is read from the workspace folder, so the same path works for everyone who clones the workspace. When the workspace lives inside a service's repository, the path can step out of it with `../`, for example `../../profile/api/profile-specification.yaml`. Under the field Kurlo shows the file it will read. If you paste an absolute path inside the same Git repository, Kurlo saves it relative to the workspace folder.

For a spec outside the repository, whose folder differs from one machine to the next, use a variable such as `{{specsDir}}/profile/api/profile-specification.yaml`. Then set `specsDir` in each person's environment. In CI, pass it to `kurlo openapi check` with `--var specsDir=...`.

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

A collection created from a spec is linked to it already. To link an existing collection, open its settings, choose the **OpenAPI** tab, pick the spec under **Workspace spec** and click **Link**. Requests are matched to operations by method and path, as with any [OpenAPI source](/docs/guides/openapi-sync/connect/).

![The source page of a Git repository with a newer version of a spec and its pinned version](../../../../../assets/screenshots/api-specs-source.png)

## Limits and details

- The list of sources and specs is saved in `workspace.yml` under `apiSpecs`, and a linked collection has `openapi.spec`. Both go to Git with the workspace. The fields are in the [YAML format reference](/docs/reference/kurlo-yaml-format/workspace/#api-specs).
- Kurlo keeps a partial copy of each repository in its own data folder, not in the workspace. Files over 1 MB are downloaded only when a spec needs them.
- Spec search looks at the first 400 YAML and JSON files and 5,000 `.proto` files of a branch or a local folder and skips folders such as `node_modules`, `vendor`, `build` and those starting with a dot.
- A `$ref` must stay inside the repository. A `$ref` to a URL is kept as it is and is not followed.
- The version history covers the latest 1000 commits that touch the spec and the files it `$ref`s.
- `.proto` and AsyncAPI files from the same repository are described in [gRPC and AsyncAPI specs](/docs/guides/openapi-sync/proto-asyncapi/).
- `kurlo openapi check` fetches the repository and compares the collection with the pinned version, so it works in CI too. See [OpenAPI sync in CI and teams](/docs/guides/openapi-sync/automation/).

## See also

- [gRPC and AsyncAPI specs](/docs/guides/openapi-sync/proto-asyncapi/)
- [Review OpenAPI changes](/docs/guides/openapi-sync/review/)
- [Connect an OpenAPI spec](/docs/guides/openapi-sync/connect/)
- [Git workspaces](/docs/guides/git-workspaces/)
