---
title: "gRPC and AsyncAPI specs"
description: "Add .proto and AsyncAPI files from your contracts repository, read them as a reference, and let gRPC, Kafka and NATS requests take their schemas from them."
---

When a team keeps its contracts in one Git repository, the `.proto` files of gRPC services and the AsyncAPI documents of Kafka, NATS, RabbitMQ or MQTT channels can sit in **Specs** next to OpenAPI. Requests then read the schema from the pinned version of the spec, so nobody copies `.proto` files or sets import paths by hand.

## Add the specs

1. In the sidebar, click **+** next to **Specs**, under your collections.
2. Enter the repository address and click **Find specs**. Kurlo lists OpenAPI, `.proto` and AsyncAPI files together. Choose **gRPC** or **Events** above the list to see one kind.
3. Tick the specs to add. One `.proto` spec is one file with everything it imports. A file with messages but no services is listed under **No operations**: tick it when you need it as a schema for Kafka or NATS.
4. Leave **Create a collection for each spec** ticked and click **Add**.

![The Add specs dialog listing AsyncAPI documents and .proto files from one repository](../../../../../assets/screenshots/specs-add-kinds.png)

A `.proto` or AsyncAPI file can also come from a URL, a file or a folder, as described in [API specs and reference](/docs/guides/openapi-sync/api-specs/#specs-from-a-url-or-a-file). A `.proto` file read from a URL cannot import other files of yours.

What the collection gets:

| Spec | Requests |
|---|---|
| `.proto` | One gRPC request per method with an example message. All of them call `{{grpcTarget}}`: set your server's address in the collection's **Vars**. |
| AsyncAPI | Kafka, NATS, RabbitMQ or MQTT requests, the same as from [AsyncAPI import](/docs/guides/import-export/asyncapi/), linked to the spec. |

An AsyncAPI document for another protocol, such as Redis, is marked **reference only**: you can read it, but Kurlo has no requests for it.

## Read the reference

Click a spec in the sidebar. A `.proto` spec lists the methods of each service with their request and response fields, field numbers and the comments from the file. An AsyncAPI spec lists the operations of each channel with their messages, headers and examples.

![The reference of a gRPC service with the fields of a request](../../../../../assets/screenshots/specs-reference-grpc.png)

AsyncAPI describes what the service does, and Kurlo plays the other side. Each operation says both, for example: "The service sends this message. In Kurlo you consume it."

**Try it** opens a draft request for the operation.

## Use a spec in your own requests

- **gRPC**: open **Service definition** and choose the spec under **Spec from this workspace**. Server reflection is not needed.
- **Kafka**: choose the spec in the **Schema** field of a message or a topic. An AsyncAPI spec checks JSON messages against the channel's schema. A `.proto` spec encodes and decodes Protobuf.
- **NATS**: choose **Protobuf** as the message format, then the spec in the schema field.

When an AsyncAPI channel describes its message in Avro or Protobuf, Kurlo takes that schema for the topic. If the channel has several such messages, choose one in the message type field.

In YAML, the request holds `spec:` and the id of the spec instead of a file path, for example `grpcProtoFilePath: spec:payments`. The version is not in the request: it is pinned once, on the spec. The [MCP server](/docs/guides/mcp-server/) and `kurlo run` read the same specs, so the machine that runs them needs read access to the repository. `kurlo run` [skips gRPC requests](/docs/guides/cli-runner/run/#what-it-runs), so there this covers Kafka and NATS.

## Versions

An AsyncAPI document has `info.version`, so it works like an OpenAPI spec. A `.proto` file has no version of its own. With **Follow** set to **Version**, each commit that changed the file or its imports is a version, shown as a short commit hash with the commit message. **Tag** and **Branch** work as for other specs. For a repository with only `.proto` files and version tags, Kurlo suggests **Tag**.

When a newer version appears, click **Review** on the source page. Kurlo shows the operations that were removed, changed or added, and the requests that use them.

![The review of a new version of a gRPC spec: a removed, a changed and an added method](../../../../../assets/screenshots/specs-review.png)

Click **Move to** to switch to it. Your requests are not rewritten; from then on they use the new schema. Tick **Add a request** to create requests for new operations in the linked collection.

## Proto imports

Kurlo finds imports by itself: next to the file and in its parent folders, in the modules of `buf.yaml` and `buf.work.yaml`, and anywhere else in the repository when only one file, or one nearest file, matches. The common `google/type` and `google/rpc` types are built in.

- If several files match, Kurlo asks you to set **Proto import paths**. You find them in the dialog and on the source page.
- If an import is missing and the file only takes options from it, such as `buf/validate/validate.proto`, Kurlo ignores those options and says so above the reference. They do not change the messages.
- If a missing file defines a type that a message uses, the spec cannot be read until you add its folder to **Proto import paths**. Dependencies from the Buf Schema Registry are not downloaded.

## See also

- [API specs and reference](/docs/guides/openapi-sync/api-specs/)
- [gRPC requests](/docs/guides/request-types/grpc/)
- [Kafka requests](/docs/guides/request-types/kafka/)
- [Workspace YAML: API specs](/docs/reference/kurlo-yaml-format/workspace/#api-specs)
