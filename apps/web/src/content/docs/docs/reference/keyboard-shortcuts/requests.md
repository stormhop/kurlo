---
title: "Request editor shortcuts"
description: "Keyboard shortcuts for sending requests, managing tabs and editing in the request editor."
---

Default keyboard shortcuts for sending requests, switching and saving tabs, and working inside the request editor.

Close shortcuts, including force close, skip [pinned request tabs](/docs/guides/workspaces/requests/#pin-request-tabs) (unreleased).

## Requests

| Shortcut | Action |
|----------|--------|
| `Cmd/Ctrl N` | New HTTP request |
| `Cmd/Ctrl L` | Focus the request URL |
| `Cmd/Ctrl W` | Close current tab |
| `Alt Cmd/Ctrl W` | Force close current tab |
| `Alt Shift Cmd/Ctrl W` | Close the other tabs |
| `Shift Cmd/Ctrl W` | Close all tabs |
| `Shift Cmd/Ctrl T` | Reopen last closed tab |
| `Cmd/Ctrl Enter` | Send request |
| `Escape` | Cancel the request that is running |
| `Cmd/Ctrl S` | Save request |
| `Shift Cmd/Ctrl S` | Save all requests |
| `Shift Cmd/Ctrl C` | Copy the request as cURL |
| `Shift Cmd/Ctrl F` | Find and replace in the request's collection or folder |
| `Cmd/Ctrl B` | Beautify the code in the focused editor (unreleased) |
| `Cmd/Ctrl 1` … `Cmd/Ctrl 8` | Switch to tab 1–8 |
| `Cmd/Ctrl 9` | Switch to the last tab, whichever number it is |
| `Shift Cmd/Ctrl [` / `Shift Cmd/Ctrl ]` | Previous / next tab |

`Cmd/Ctrl Enter` runs the open request. It sends HTTP, MCP and AI requests, runs a GraphQL query, invokes a gRPC method, and connects or disconnects an SSE stream.

For WebSocket and Socket.IO, press the same shortcut to connect. Once connected, press it in the Message editor to send the current message or event. Focus the URL field and press it to disconnect. On macOS both buttons show your configured shortcut when the workspace is wide enough; the one the shortcut does not trigger right now shows it dimmed.

`Escape` cancels only while the open request is running; otherwise it closes menus as before. Closing several tabs asks about unsaved changes and drafts one tab at a time, and stops if you cancel.

The `Alt` shortcuts other than the tab ones leave text fields alone, so `AltGr` combinations still type characters such as `€` there. On Windows and Linux a character typed with `AltGr`, such as `\` on a German keyboard, never triggers a shortcut, even one allowed in text fields.

The tab shortcuts follow the digit keys, not the characters they type, so `Cmd/Ctrl 1` … `Cmd/Ctrl 9` work on AZERTY keyboards too.

In the script editors and the **File** tab, `Cmd/Ctrl F` opens the editor's search box, and `Ctrl H` (`Cmd Option F` on macOS) opens it with the replace row. There and in the response search bar, `Alt C`, `Alt W` and `Alt R` turn match case, whole word and regular expression on or off, `Enter` and `Shift Enter` move between matches, as do `F3` and `Shift F3` or `Cmd/Ctrl G` and `Cmd/Ctrl Shift G`, also from the response body, and `Escape` closes the bar. These cannot be remapped.

`Cmd/Ctrl B` formats JavaScript scripts, JSON, XML, HTML, GraphQL and the YAML in the **File** tab. It works on the editor that has focus; with no editor focused it formats the only code editor on screen. Undo with `Cmd/Ctrl Z` (unreleased).

In the script editors, `Cmd/Ctrl` + click on a function or variable, or `F12` with the cursor on it, jumps to its [declaration](/docs/guides/scripting/#work-in-long-scripts), and `Ctrl -` on macOS or `Alt ←` on Windows and Linux goes back to where you jumped from. These cannot be remapped either (unreleased).

Two more work without a binding and cannot be remapped: `Enter` in the URL field sends the request — or connects a WebSocket, Socket.IO or SSE request — and a middle click on a tab closes it.

## See also

- [Remapping](/docs/reference/keyboard-shortcuts/remapping/)
- [Manage saved requests](/docs/guides/workspaces/requests/)
- [Sidebar shortcuts](/docs/reference/keyboard-shortcuts/sidebar/)
