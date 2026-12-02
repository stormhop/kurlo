---
title: "Startup and tabs"
description: "Browse requests in preview tabs, and choose what Kurlo opens on launch."
---

Choose how request tabs behave and what Kurlo shows when it starts.

## Preview tabs

Under **Editing**, enable **Preview tabs** to browse saved requests without accumulating tabs. Each newly opened request replaces the temporary tab, whose name is italic. Requests that already have an open tab switch to that tab.

Double-click the temporary tab to keep it open. Editing or running its request also keeps the tab automatically, including active WebSocket, Socket.IO, SSE and gRPC requests. New unsaved requests always have their own tabs.

The switch is off by default. Turning it on leaves existing tabs open; turning it off keeps the current preview as a regular tab. The preference and the preview tab are restored after a restart, and the preference is included in **Export all data**.

## Find the open request in the sidebar

**Unreleased.** This will be available in a future Kurlo release.

When you switch to another tab, Kurlo opens the collection and folders that hold its request and scrolls the tree to it. A folder you close afterwards stays closed until you switch again.

To find the open request at any other time, press `Cmd/Ctrl K` and choose **Show in sidebar**. It also clears the sidebar filter and shows a hidden sidebar.

## Two requests side by side

**Unreleased.** Split view will be available in a future Kurlo release.

Right-click a request in the sidebar or its tab and choose **Open to the side**. The second request appears next to the editor, dimmed, with the section and response you would see when editing it.

One request is edited at a time. Click the dimmed one to edit it; both keep their places, sections and edits. You can scroll the dimmed request without switching to it, and a response that arrives later appears there. Opening a third request replaces the one you are editing.

Drag the line between the requests to give either one up to 60% of the width.

Use the close button on the dimmed request to return to a single editor. Closing the tab of either request does the same. Split view is not restored after a restart.

## On launch

The **On launch** list chooses the screen Kurlo opens on; the row describes the current choice:

| Option | What you see |
|--------|--------------|
| **Request editor** *(default)* | Your open tabs on the request editor. With no requests yet, a new unsaved HTTP request. |
| **Where you left off** | The last screen of the previous session — Git, the runner, a collection, an environment or the overview. |
| **Workspace overview** | Collections, recent history and storage for the active workspace. |

Your open tabs come back in every mode; only the screen in front changes. A workspace that needs attention, such as a missing folder or broken YAML, opens where you can fix it whatever this is set to.

## See also

- [Manage saved requests](/docs/guides/workspaces/requests/)
- [Saving](/docs/guides/settings/saving/)
- [Request editor shortcuts](/docs/reference/keyboard-shortcuts/requests/)
