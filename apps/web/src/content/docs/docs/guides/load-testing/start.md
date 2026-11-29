---
title: "Create your first test"
description: "Create a load test from a saved request or a whole collection and run a first smoke test."
---

Find out how an API holds up under load, starting from requests you already have. This page creates a first test and runs it.

1. Save an HTTP or GraphQL request in a collection.
2. Open its menu and choose **Load test this request**. Kurlo opens a one-step **Smoke** test named *New load test*: two virtual users for one minute.
3. Give the test a name and choose its environment. **Active · *name*** follows the workspace's current selection; choosing a named environment stores that choice with the test.
4. Review **Flow**, **Load & thresholds** and **Data & options**. The tabs show how many steps and pass criteria the test has, and the chips beside them sum up the peak load, total duration and test data; each chip opens the tab that sets it. When something needs fixing, the field is marked where it is and its tab gets a red dot.
5. Click **Save**. A new test is an **Unsaved draft**: even with autosave on, it reaches the collection only when you save it. Saved tests are listed in a **Load tests** group at the end of their collection; its **+** button starts another test.
6. Choose **Export k6 script** from the arrow beside **Run with k6**, or install k6 and click **Run with k6**.

To test several requests together, choose **New load test** in the collection menu, which starts the flow with every HTTP and GraphQL request in the collection, or **New load test from folder** in a folder menu; remove the steps you do not need. If the flow is empty, it lists the collection's requests: tick them in the order they should run, or use **Select all**, then click **Add requests to the flow**.

A test has one flow. Its steps can use saved HTTP and GraphQL requests from the same collection. Requests remain linked to the collection, so changes to a request are picked up by the next export or run. The collection's defaults, headers, auth and environment variables feed the generated script.

![Load-test flow with a login step that saves an access token and a request that lists orders](../../../../../assets/screenshots/load-testing-flow.png)

## Limits and details

- **Drafts and tabs.** The open test has its own tab, so you can switch to requests and come back without losing edits. Closing the tab, or opening another load test, asks whether to save a draft you have changed. A draft you have not touched closes without asking. Once saved, later edits follow your autosave setting.

## See also

- [Build a flow](/docs/guides/load-testing/flow/)
- [Choose the load](/docs/guides/load-testing/profiles/)
- [Install and run k6](/docs/guides/load-testing/run/)
