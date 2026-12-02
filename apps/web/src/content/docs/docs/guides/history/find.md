---
title: "Find a request in history"
description: "Open request history in the sidebar and browse entries grouped by day."
---

Every request you send is recorded in history, with its response. Use it to get back to a call you made earlier, including one you never saved.

## Opening history

In the sidebar, switch from *Collections* to *History* via the toggle at the top. The list groups entries by **day**:

```
Today
  10:42  GET    200  /v1/users
  10:41  POST   201  /v1/users
  10:38  GET    404  /v1/users/missing
Yesterday
  18:11  GET    500  /v1/billing
  …
```

Each row shows the time, method, status, and URL. The status is color-coded with the same palette as the response panel (green 2xx, orange 4xx, red 5xx).

Toggle a day open or closed with the chevron. Days collapse independently — you can keep "Today" open and the rest minimized.

![History panel with a successful request grouped under Today](../../../../../assets/screenshots/history.png)

## Filter the list

The filter at the top of the History panel matches URLs and request names, and the status buttons narrow the list to `2xx`, `3xx`, `4xx` or `5xx`. The command palette (`Cmd/Ctrl K`) searches saved requests, not history.

## Runs of one request

**Unreleased.** The runs list will be available in a future Kurlo release.

Click **Runs** next to the request name to see the last five sends of the open request, newest first, with status, time and duration. Older ones stay in the History panel. Choose one to open its entry, then follow the link under its title to return to the request. The button appears after the first send.

## See also

- [Inspect a recorded request](/docs/guides/history/inspect/)
- [Manage history](/docs/guides/history/manage/)
- [Retention and privacy](/docs/guides/history/retention/)
