---
title: "Manage collections"
description: "Create, duplicate and reorder collections, and use the collection and folder menus."
---

<span id="collections"></span>

A collection groups the requests of one API or service, such as `Stripe` or `Internal billing`, and holds the defaults they share: auth, headers, variables and scripts. A workspace can hold any number of collections.

## Creating a collection

- Sidebar header → **+** (the plus button)
- Workspace overview → *Start* → **New collection**
- Right-click anywhere in the empty sidebar area → *New collection*
- Empty-state CTA when a workspace has no collections yet

Click a collection or folder name in the sidebar to open its settings. To rename a collection, double-click its title in the sidebar. Folders work the same way: double-click a folder name, type the new name and press `Enter`, or `Escape` to keep the old one. **Rename** in the folder menu opens a dialog instead.

## Collection menu

The `⋯` button next to a collection reveals:

- **Add request** / **Add folder** — quick creators that drop new items into this collection
- **Settings** — opens the collection overview and its defaults. Click **Run** at the top of that page to open the [Collection Runner](/docs/guides/collection-runner/) for this collection.
- **Change icon and color…** (unreleased) — preview an icon and color for a collection or folder. Choose **Done** to keep them on this device or press `Esc` to cancel. Shared workspace files stay unchanged.
- **Rename** — opens the same inline editor as double-click.
- **Duplicate** (unreleased) — copies the collection with all its folders and requests. See [Duplicate a collection or folder](#duplicate-a-collection-or-folder).
- **Build documentation** — choose which requests to include in an HTML reference. Kurlo opens the saved file in your browser. See [Build collection documentation](/docs/guides/cli-runner/docs/).
- **Export…** — opens the format picker for [collection exports](/docs/guides/import-export/export/#export), including files and folders.
- **Show in Finder** / **Show in Explorer** — shows the collection's folder in the workspace on disk, so you can see its YAML files or open them in another editor. On Linux it is **Show in file manager**.
- **Delete collection** — asks for confirmation before removing the collection and its contents. You can restore it from **Recently deleted** until you quit Kurlo.

Once you customize a collection, the others in that workspace show gray folders. For a folder, only its siblings show gray icons. Click any icon to change it. Choose **Reset to default** and then **Done** to remove a customization. Reset the last one at that level to hide those icons again.

Renaming a folder in Kurlo keeps its icon and those of its subfolders. **Undo** and **Recently deleted** restore the icons too. If you have already assigned a new icon at the same path, Kurlo keeps your newer choice.

## Duplicate a collection or folder

**Unreleased.** Duplicating collections and folders will be available in a future Kurlo release.

Use it to start a variant of an existing API, such as a new version that changes only a few paths.

1. Open the `⋯` menu of a collection or folder, or right-click it.
2. Choose **Duplicate**.
3. Type a new name: the copy's name is already selected in the sidebar. Press `Enter` to keep it, or `Escape` to leave it as it is.

The copy is named `Orders Copy`, then `Orders Copy 2` and so on. A folder copy appears next to the original, at the same level. A collection copy appears right below the original.

The copy includes every request with its examples, every subfolder, the collection and folder settings (auth, headers, variables and scripts), the environments pinned to the collection and the icons you chose. Requests keep their names. Edits you have not saved yet go into the copy as they are and stay unsaved on the original.

A script in the copy that calls [`setNextRequest`](/docs/guides/collection-runner/execution/#choose-the-next-request) with the ID of a copied request now points at the copy of that request. A name stays as it is. If a folder copy leaves that name on more than one request, Kurlo lists those scripts, because a run goes to the first request with the name; use the request ID there.

## Drag-and-drop reorder

Hover the `⋮⋮` handle on the left of a collection row to grab it. Drag onto another collection — drop above (top half) or below (bottom half) to set the new position. Order persists between sessions.

Clear the sidebar search to enable drag-and-drop. For the **Collections → ⋯** menu and dragging requests within a collection, see [Reordering requests](/docs/guides/workspaces/requests/#reordering-requests).

## Limits and details

- **File names.** Each collection also has a filesystem name, derived from its name, which names its folder in a [Git workspace](/docs/guides/git-workspaces/).
- **Folder names.** A folder cannot take the name of another folder at the same level.
- **What a copy leaves out** (unreleased). A collection copy has no OpenAPI sync source and no load tests. New requests you have never saved are not copied.
