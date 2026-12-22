---
title: "Run a collection"
description: "Open the Collection Runner, choose the requests to run, and start a run."
---

Run every request of a collection or folder in one go and get a pass or fail for each, for example as a smoke test after a deploy.

1. Click the collection name in the sidebar and click **Run**.
2. Check which requests are selected.
3. Press **Run N requests**.

![Collection Runner with four selected requests grouped by folder, ready to run](../../../../../assets/screenshots/collection-runner-setup.png)

The rest of this page lists every way to open the runner and choose its requests.

## Opening the runner

Open it from:

- Click a collection name in the sidebar to open its overview, then click **Run**.
- From a folder's **⋯** menu, choose **Run folder**.
- The play icon in the activity rail on the left.
- From the workspace overview, choose **Start → Run collection**.

Kurlo opens the runner workspace and selects runnable requests from the current collection. Realtime sessions (`SSE`, WebSocket, Socket.IO) are skipped because they do not naturally finish. HTTP, GraphQL, gRPC, Kafka, NATS and RabbitMQ requests can run. A Kafka or RabbitMQ consumer or a NATS subscription finishes at the stop condition saved with the request. One that stops after a record or message count also finishes when nothing arrives within the request timeout.

## Selecting requests

The runner list groups requests by folder and shows each request's method/transport, name, URL and tags. You can:

- Select/deselect individual requests.
- Select all or deselect all.
- Filter with **Only requests tagged** and **Skip requests tagged**.
- Run just a folder by launching from that folder's menu.

Tags are inferred from folder path, transport label, and request type. For example, `Billing / Refunds / POST / http` gives you useful filters without adding a separate tagging UI.

## See also

- [Timing and iterations](/docs/guides/collection-runner/execution/)
- [Data-driven runs](/docs/guides/collection-runner/data/)
- [Run a collection with kurlo run](/docs/guides/cli-runner/run/)
