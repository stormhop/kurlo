---
title: "Timing and iterations"
description: "Set iterations, delays and parallel runs, and control the order requests run in."
---

Control the pace of a run: how many times it repeats, how long it waits between requests, and whether requests run one at a time or in parallel.

## Timing and parallelism

The header sums up the run before you start it: selected requests, iterations, the total number of calls and the order. Use **Delay between requests** when a server rate-limits or when order matters. Sequential runs wait between each request. Parallel runs execute one iteration at a time and wait between iterations.

Choose **In parallel** under **Order & pacing** only for independent requests. If a test mutates shared environment values, keep the run sequential so each request sees the latest values from the previous request.

**Max concurrent requests** caps how many run at the same time (default 8, maximum 64). Raise it for fast, independent read-only endpoints; lower it when the server rate-limits or when a large collection would otherwise open more sockets than the machine is happy with.

## Iterations

Set **Iterations** to run the selected set multiple times. Each request gets a result row per iteration, so flaky endpoints are easier to spot.

Iterations are ignored when a data file is loaded; the number of rows in the file becomes the iteration count.

## See also

- [Data-driven runs](/docs/guides/collection-runner/data/)
- [Rules and reports](/docs/guides/collection-runner/reports/)
- [Load testing with k6](/docs/guides/load-testing/)
