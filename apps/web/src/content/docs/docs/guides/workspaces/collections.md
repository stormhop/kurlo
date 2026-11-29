---
title: "Manage collections"
description: "Create collections, use the collection menu, and reorder collections by drag and drop."
---

<span id="collections"></span>

A collection groups the requests of one API or service, such as `Stripe` or `Internal billing`, and holds the defaults they share: auth, headers, variables and scripts. A workspace can hold any number of collections.

## Creating a collection

- Sidebar header → **+** (the plus button)
- Workspace overview → *Start* → **New collection**
- Right-click anywhere in the empty sidebar area → *New collection*
- Empty-state CTA when a workspace has no collections yet

To rename a collection, double-click its title in the sidebar. Folders work the same way: double-click a folder name, type the new name and press `Enter`, or `Escape` to keep the old one. **Rename** in the folder menu opens a dialog instead.

## Collection menu

The `⋯` button next to a collection reveals:

- **Add request** / **Add folder** — quick creators that drop new items into this collection
- **Settings** — opens the collection overview and its defaults. Click **Run** at the top of that page to open the [Collection Runner](/docs/guides/collection-runner/) for this collection.
- **Rename** — opens the same inline editor as double-click.
- **Build documentation** — choose which requests to include in an HTML reference. Kurlo opens the saved file in your browser. See [Build collection documentation](/docs/guides/cli-runner/docs/).
- **Export…** — opens the format picker for [collection exports](/docs/guides/import-export/export/#export), including files and folders.
- **Show in Finder** / **Show in Explorer** — shows the collection's folder in the workspace on disk, so you can see its YAML files or open them in another editor. On Linux it is **Show in file manager**.
- **Delete collection** — asks for confirmation before removing the collection and its contents. You can restore it from **Recently deleted** until you quit Kurlo.

## Drag-and-drop reorder

Hover the `⋮⋮` handle on the left of a collection row to grab it. Drag onto another collection — drop above (top half) or below (bottom half) to set the new position. Order persists between sessions.

Clear the sidebar search to enable drag-and-drop. For the **Collections → ⋯** menu and dragging requests within a collection, see [Reordering requests](/docs/guides/workspaces/requests/#reordering-requests).

## Limits and details

- **File names.** Each collection also has a filesystem name, derived from its name, which names its folder in a [Git workspace](/docs/guides/git-workspaces/).
- **Folder names.** A folder cannot take the name of another folder at the same level.
