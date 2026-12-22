---
title: Choose a request type
description: Find the protocol picker and compare what each request type supports.
---

A new request always starts as HTTP — the `+` in the tab bar, `Cmd/Ctrl N`, and **Add request** in the sidebar open it straight away, with no dialog. To use another protocol, pick it from the menu at the start of the address bar, or run **New GraphQL request**, **New WebSocket request**, **New Socket.IO request**, **New gRPC request**, **New Kafka request**, **New MQTT request**, **New NATS request**, **New RabbitMQ request**, **New MCP request**, or **New AI request** from the command palette.

In the sidebar, the tab bar, search and the Collection Runner, HTTP requests show their method. Every other protocol shows its own icon, so a Kafka or Socket.IO request is easy to tell apart. The protocol picker shows the same icons.

![Method and protocol picker in the address bar](../../../../../assets/screenshots/request-protocol-picker.png)

The picker lists HTTP methods and `SSE` at the top and groups the other protocols below: **API**, **Realtime**, **Messaging** and **AI & tools**. Move with the arrow keys and press `Enter` to choose. A draft can switch protocol at any time: choosing `POST` on a GraphQL draft makes it an HTTP request. A saved request can switch until it has a URL. After that its protocol is fixed, and so is the protocol of a saved AI request that uses a Kurlo AI connection, so settings that belong to one protocol are never dropped by a misclick. The picker still changes an HTTP request's method. To use another protocol, create a new request. Stop an active request or disconnect its session before changing protocols. In **File**, you can still change `requestType` in the YAML yourself.

## At a glance

| Type | Use it for | Main tabs | Response surface | Desktop Collection Runner |
|------|------------|-----------|------------------|----------------|
| [HTTP](/docs/guides/request-types/http/) | REST, JSON APIs, forms, files, regular request/response flows | Params, Auth, Headers, Vars, Body, Scripts, Settings | Body, Headers, Scripts | Yes |
| [GraphQL](/docs/guides/request-types/graphql/) | Queries, mutations, variables, schema exploration | Query, Auth, Headers, Vars, Schema, Scripts, Examples | Body, Headers, Scripts | Yes |
| [SSE](/docs/guides/request-types/sse/) | `text/event-stream` subscriptions over HTTP | Params, Auth, Headers, Body, Settings | SSE event stream | No |
| [WebSocket](/docs/guides/request-types/websocket/) | Raw `ws://` / `wss://` sessions | Params, Auth, Headers, Message, Settings | Frames, handshake, logs | No |
| [Socket.IO](/docs/guides/request-types/socket-io/) | Socket.IO servers with namespaces/events | Params, Auth, Headers, Events, Message, Settings | Events, handshake, logs | No |
| [gRPC](/docs/guides/request-types/grpc/) | Protobuf RPCs with metadata/reflection/proto files | Message, Auth, Metadata, Vars, Service definition, Scripts, Settings | Messages, metadata, trailers, scripts | Yes |
| [Kafka](/docs/guides/request-types/kafka/) | Produce records and consume from broker topics | Message or Topics, Auth, Scripts, Settings | Stream, record value and metadata, test results | Yes |
| [MQTT](/docs/guides/request-types/mqtt/) | Publish and subscribe on MQTT brokers | Message, Topics, Auth, Properties, Last Will, Settings | Live messages, details per message | No |
| [NATS](/docs/guides/request-types/nats/) | Call services, publish, and read subjects or JetStream streams | Message or Subjects, Auth, Headers, Scripts, Settings | Reply body and headers, or a message list | Yes |
| [RabbitMQ](/docs/guides/request-types/rabbitmq/) | Publish, call RPC services, and read exchanges or queues | Message or Source, Properties, Auth, Headers, Scripts, Settings | Reply body and headers, or a message list | Yes |
| [MCP](/docs/guides/request-types/mcp/) | Model Context Protocol servers — list their tools and call one by hand | Arguments, Auth, Headers, Scripts, Settings | Result, raw exchange, notifications | No |
| [AI](/docs/guides/request-types/ai/) | Prompts to OpenAI, Anthropic and OpenAI-compatible models, with MCP tools | Prompt, Auth, Headers, Tools, Scripts, Settings (model) | Conversation, raw stream, tests | No |

The [CLI runner](/docs/guides/cli-runner/run/#what-it-runs) handles HTTP, GraphQL, Kafka, NATS and RabbitMQ. Use the desktop Collection Runner to include gRPC.
