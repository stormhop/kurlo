---
title: "Manage saved requests"
description: "Create requests, work with tabs, and duplicate, move or delete requests from their menu."
---

<span id="requests"></span>

A request is one saved call, with its own URL, method, headers, body, auth, scripts, settings and notes. This page covers creating requests, organizing them in the sidebar, and working with their tabs.

## Creating a request

- Collection or folder `⋯` menu → **Add request**
- Workspace overview → *Start* → **New request**
- Drafts: **+** after the open tabs opens an unsaved HTTP request. Untitled drafts are numbered, such as **New Request 2**, and a draft gets a dot on its tab once you change it; an untouched draft closes without asking. Use the method and protocol picker at the start of the URL bar to switch request types before saving.

With manual saving, a request added from a collection or folder starts as a draft too. It already uses the headers, auth, scripts and variables of that collection and folder, and **Save** puts it there without asking where. With autosave on, it is saved straight away.

Closing a draft asks whether to save it only when you have changed it since it opened. An untouched draft, like an empty tab from **+**, closes without asking.

## The request `⋯` menu

Right-click (or click the `⋯` button on hover) on any request to reveal:

- **Rename** — inline rename; double-click the title also works. The new name is saved at once, also with manual save; other unsaved edits of the request still wait for **Save**
- **Duplicate** — clones the request, including auth/headers/body/scripts
- **Duplicate as…** — asks for a new name and HTTP method first, for example to turn `Get user` into `Update user` with `PUT`. It is offered for HTTP requests and also opens with `Shift+Cmd/Ctrl+D`.
- **Star** / **Unstar** — adds the request to the *Starred* group at the top of the sidebar, or removes it.
- **Copy as cURL** — copies a `curl` command for a supported request. Review the command before sharing it.
- **Show in Finder** / **Show in Explorer** — opens the folder that holds the request's YAML file with the file selected. On Linux it is **Show in file manager**: file managers that support it, such as Files (Nautilus), Dolphin, Thunar, Nemo and Caja, select the file too, and others open its folder. Unsaved drafts have no file yet, so they do not offer it.
- **Delete** — asks for confirmation before removing the request. You can restore it from **Recently deleted** until you quit Kurlo.

## Reordering requests

Open **•••** next to the **Collections** and **Specs** tabs. Under **Sort requests**, choose how requests appear at the collection root and inside each folder. **Manual** is the default and shows the saved order. **By name** lists requests alphabetically within each group. Kurlo remembers your choice across workspaces and restarts on this device. The Collection Runner uses the saved order in either view.

To change the saved order, choose **Manual** and clear the sidebar search. Hover a request to reveal its `⋮⋮` handle, then drag it onto the top or bottom half of another request in the same folder or at the collection root. A line shows where it will land. Kurlo saves this order in `collection.yml`.

In either view, you can move a request by clearing the search and dropping it onto a folder header, an empty folder or a collection header, in this collection or another one of the workspace. Nested and collapsed folders accept drops too. With **By name**, dropping onto another request moves it into that request's folder. Empty source folders are kept. A place that cannot take the request shows the not-allowed cursor.

A request moved to another collection inherits that collection's and folder's auth, headers, variables and scripts from then on, and its examples move with it. A request linked to an OpenAPI source loses the link, because the source belongs to the old collection.

## Working with several requests

Select requests in the collection tree without opening them:

- **Cmd-click** on macOS or **Ctrl-click** on Windows and Linux adds a request to the selection or removes it. The first one also keeps the request you have open.
- **Shift-click** selects every visible request between the last one you clicked and this one.
- **Cmd/Ctrl+A** with the focus in the tree selects every visible request. Requests inside collapsed folders are left out.
- **Escape**, a plain click or the `×` in the *N selected* bar clears the selection. The bar takes the place of the **Collections** header while requests are selected.

Drag any selected request to move the whole selection. Dropping onto a folder header, an empty folder or a collection header moves every selected request there, from any folders and collections of the workspace. With **Manual** order, dropping onto another request places them above or below it, in their current order, in that request's folder. With **By name**, the drop moves them into that folder. A folder holds at most 100 requests, so a move that would overflow it is refused. Dragging a request that is not selected moves only that request and keeps the selection. After a selection moves, it is cleared.

Right-click a selected request to **Duplicate**, **Star** or **Unstar**, **Load test selected** (requests of one collection) or **Delete** the whole selection. **Backspace** and the duplicate shortcut work on the selection too. Kurlo asks once before deleting, and **Recently deleted** keeps the requests as one entry that restores them in place.

## Pin request tabs

Right-click a saved request tab and choose **Pin tab**. It stays on the left while the other tabs scroll. Pinning a preview keeps it open. Save a draft before pinning it.

Pins and their order are shared across workspaces in the same storage location on this device. They survive a restart and stay out of Git. When space runs out, click **+N** to see all pins. In a very narrow window, the menu after **+** lists both pinned and ordinary tabs.

Click the pin to move a tab to the front of the ordinary tabs. To close it directly, right-click and choose **Unpin and close**. If you cancel the prompt to save your edits, the tab stays pinned. Middle-click, close shortcuts and bulk close actions skip pinned tabs.

Deleting the request removes its pin. Restoring it with **Undo** or **Recently deleted** brings the pin back.

## Reorder tabs

Drag a request tab left or right along the tab bar. The other tabs slide aside to show where it will land, and it settles there when you let go. The order is saved with your open tabs and comes back after a restart. Reorder pinned and ordinary requests within their own groups. Runner, Mock and other tool tabs sit between the two groups.

When the open tabs do not fit, use the arrows on both sides of the tab row to scroll it, or the menu after **+** to jump to any tab.

## Tab menu

Right-click a request tab to close it, close the other tabs, close the tabs to its right or close all tabs. Tabs with unsaved changes still ask before closing. The same menu duplicates the request, copies its URL or a cURL command, and shows its file in Finder or File Explorer.

## Encoding selected text

Select text in the URL, a param, a header or another field and right-click it to **Encode URI component**, **Decode URI component**, **Encode Base64** or **Decode Base64**. Kurlo replaces the selection and keeps the result selected, so you can undo it with `⌘Z` or `Ctrl+Z`. Base64 decoding also reads the URL-safe alphabet used in JWTs. Actions that would not change the text, or cannot decode it, are dimmed.

## Docs

The **Docs** tab of a request is written in Markdown: headings, **bold**, `code`, lists, task lists, tables, quotes, links and images. **Edit** shows the text on the left and a live preview on the right; **Preview** shows the rendered page, followed by a reference Kurlo builds from the request itself: the method and URL, the auth type, and the enabled path variables, query params, headers and body, with the description you gave each row. Links open in your browser, and secret values are masked. A request without docs opens in **Edit**; `Esc` goes back to the preview.

![Docs tab of a request rendered as Markdown with a table and a link](../../../../../assets/screenshots/request-docs.png)

## See also

- [Folders and defaults](/docs/guides/workspaces/folders/)
- [Starred and deleted items](/docs/guides/workspaces/starred/)
- [Request editor shortcuts](/docs/reference/keyboard-shortcuts/requests/)
