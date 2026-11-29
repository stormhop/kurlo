---
title: "Start the mock server"
description: "Serve a collection's saved examples on a local mock server and point your client at it."
---

The mock server answers requests with the examples saved in a collection, so a frontend or another client can work while the real API is unavailable, unfinished or hard to put into the state you need. For a walkthrough, see [Mock an API for your frontend](/docs/getting-started/tutorials/mock-for-frontend/).

## Starting it

Open the **Mock** tab from the server icon in the activity rail on the left, pick a collection, and press **Start server** at the top right. The status bar beside it shows whether the server runs and its base URL; click the URL to copy it. **Close tab** (`Cmd+W`, or `Ctrl+W` on Windows and Linux) closes the Mock tab like any other tab; a running server keeps running:

```
http://127.0.0.1:3100
```

Point your client at that instead of the real API and every request matching an example gets the recorded response back.

![The mock server panel: running on port 3100, one route from a saved example, and a request log with one matched and one unmatched call](../../../../../assets/screenshots/mock-server.png)

The **Start** button stays disabled until the selected collection has at least one example — there would be nothing to serve.
