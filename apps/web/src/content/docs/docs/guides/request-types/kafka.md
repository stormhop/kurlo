---
title: Kafka requests
description: Produce a record, stream from selected partitions and inspect Kafka values and metadata.
---

A Kafka request either produces a record to a topic or reads records from topics, so you can check what a service publishes or feed it test data without writing a client.

## Connect to the brokers

Choose **Kafka** in the protocol picker and enter one or more comma-separated bootstrap brokers, such as `localhost:9092`. **Test connection** lists the topics your credentials can see. Broker addresses, the topic and message fields accept workspace variables.

For encrypted or protected brokers, see [Connections, schemas and scripts](#connections-schemas-and-scripts).

## Produce a record

1. Choose **Produce** and enter a topic.
2. Write the value and pick its format: JSON, text, hex or base64, or [a registry schema](#produce-with-a-schema). **Beautify** formats a JSON value. Choose **tombstone** to send a null value.
3. Optionally add a key (text, JSON, hex or base64), a partition and record headers in **Headers**.
4. Click **Produce**.

The records list shows the record's time, topic, partition, offset, key and value. Next to it, **Value**, **Key**, **Headers** and **Metadata** show each part of the selected record; **Metadata** holds the topic, partition, offset and timestamp.

![Kafka producer with a JSON order message and the broker receipt](../../../../../assets/screenshots/request-kafka-producer.png)

A key lets the broker client pick a partition consistently; an explicit partition overrides it. **Acknowledgements** controls whether the producer waits for the leader or all in-sync replicas. **Compression** in **Settings** picks the codec for produced batches: none, gzip, snappy, lz4 or zstd.

**Saved** keeps records you produce often: a name, the topic, the key with its format, and the value with its format. Load one, or produce it straight away.

## Consume records

1. Choose **Consume**, test the connection and select topics. You can also type a topic, or a regular expression beginning with `^`.
2. Choose where to start: **Earliest** for existing records, **Latest** for new arrivals, or an offset or timestamp.
3. Choose when to stop: after a record count, a duration, an idle period, or at a timestamp.
4. Click **Consume**, then select a record to inspect its value or metadata. **Stop** keeps the records already received.

![Kafka consumer with a selected orders topic and its record value](../../../../../assets/screenshots/request-kafka.png)

Click a selected topic to read only some partitions, or to set a starting offset or an exclusive end offset. Kurlo reads those partitions directly and does not commit consumer-group offsets.

The header above the records counts them and their size, filters them by topic, searches keys, values and offsets, and clears the list or restores it, as in the WebSocket [message log](/docs/guides/request-types/websocket/#the-message-log).

### Wait for one record

On a shared broker, set **Stop after** to **Matching record** to pick your record out of other traffic:

1. In **Field**, enter where to look: a field of the JSON value such as `value.orderId`, `key`, or a header such as `headers.trace`. Leave it empty to search the whole record.
2. In **Equals**, enter the value, usually a variable such as `{{orderId}}` that an earlier request saved.

Kurlo skips other records, keeps only the first match and stops. If none arrives within **Request timeout**, the request fails and says how many others it read, so you need no test for that. To find a record sent before this request starts, set **Start from** to **Timestamp** with a time saved earlier, or to **Earliest**.

## Decode Avro, Protobuf and JSON Schema

Connect a Schema Registry and a consumer shows Avro and Protobuf records as JSON.

1. Open **Settings** on the Kafka request, or **Proxy** in the collection settings to share the registry between requests.
2. Under **Schema Registry**, enter the **URL** and choose the authentication: a username and password (an API key and secret in Confluent Cloud) or a bearer token. The fields accept `{{variables}}`.
3. In a request, click **Test registry** to check the connection.
4. Click **Consume**. The **Schema** column shows the type and version, such as `Avro · v3`, and **Metadata** adds the schema ID, subject and message name.

Kurlo finds the schema by the ID inside each record, so one topic can mix versions and types. Keys and values are decoded separately. Any registry with the Confluent API should work.

A record that cannot be decoded stays in the list as **Not decoded**, with the reason above its base64 value. The consumer carries on with the next records.

A request with its own registry settings uses none of the collection's: the collection password is never sent to another registry. Kurlo only reads from the registry.

| Type | Shown as |
|---|---|
| Avro `decimal` | A string, such as `"12.34"` |
| Avro dates and timestamps | ISO 8601 strings |
| Avro `bytes` and `fixed` | base64 |
| Avro union of several types | The type and the value, such as `{"long": 5}` |
| Protobuf | [ProtoJSON](https://protobuf.dev/programming-guides/json/) with default values; 64-bit integers are strings |

### Produce with a schema

1. Connect the registry as above, choose **Produce** and enter the topic.
2. Pick **Avro**, **Protobuf** or **JSON Schema** as the message format, the key format, or both.
3. Leave the subject empty to use `<topic>-value` or `<topic>-key`, or choose another one. Choose a version to send with an older schema; otherwise Kurlo takes the latest.
4. For Protobuf, choose the message type. The first one in the schema is the default.
5. Click **Insert example** for a message with every field, edit the JSON and click **Produce**.

Write values the way the table shows them: a decoded record can be copied into the message and sent again. Avro also accepts numbers for decimals and timestamps, and fills a missing field from its default in the schema. A key with a plain Avro `string` schema needs no quotes.

A message that breaks the schema is not sent, and the error names the field. Kurlo never registers schemas: add new versions with your own tools.

### Use schema files without a registry

Many topics carry plain Avro or Protobuf with no schema ID. Link the schema file instead:

- **Consume.** Choose an `.avsc` or `.proto` file in the **Schema** column of the topic. Click the topic to choose the Protobuf **Message type** or to link a **Key schema**.
- **Produce.** Pick **Avro** or **Protobuf** as the format, switch the schema source from **Registry** to **File** and choose the file. The message is sent as plain bytes, without a schema ID.

When the schema is in a Git repository, add it to **Specs** and choose it in the same field: see [gRPC and AsyncAPI specs](/docs/guides/openapi-sync/proto-asyncapi/).

Kurlo looks for `.proto` imports from the folder of the file upwards, so `import "shop/money.proto"` works from inside `shop/`. An Avro type that the file does not define is taken from the other `.avsc` files in the same folder. Keep the files in the workspace folder to share them through Git.

Plain Protobuf does not say which message it holds. When the file has several types, choose one; fields that the type does not define are reported on the record.

A topic can use both: records with a schema ID go to the registry, and the file covers the rest and any ID the registry does not have.

## Connections, schemas and scripts

**TLS and auth.** Enable TLS in **Settings** for encrypted brokers, and select a client certificate for mutual TLS. In **Auth**, choose SASL credentials for PLAIN or SCRAM, a bearer or OAuth 2.0 access token for OAUTHBEARER, or AWS credentials for MSK IAM.

**AsyncAPI.** To start from a spec, [import an AsyncAPI document](/docs/guides/import-export/asyncapi/): Kurlo builds producers and consumers with example messages and links the document as their schema.

**JSON validation.** Link a local JSON Schema or an AsyncAPI JSON or YAML file to the producer message or to a single subscription. For AsyncAPI, Kurlo matches the topic to the channel and validates the JSON value against its message payload. A producer checks the message before sending it and does not send a message that breaks the schema; unlink the schema to send such a message on purpose. Received records are checked as they arrive and are kept even when they do not match. **Metadata** shows the validation details.

**Scripts.** Use **Scripts** to prepare a request and assert on the result. A consumer's on-message script runs for each record:

```js
pm.test("order has an id", () => pm.expect(pm.message.value.id).to.exist)
```

A record decoded with a registry schema arrives as an object, and `pm.message.schema` holds its `id`, `subject`, `version`, `type` and `message`. JavaScript rounds integers above 2^53, so compare large Avro `long` values with care.

After consuming, `pm.response.messages` contains the received records. Save the request to reuse the same settings in the Collection Runner or with `kurlo run`.

## Limits and details

- **Acknowledgements: None.** The broker does not return an offset.
- **Binary data** that cannot be displayed as UTF-8 appears as base64.
- **Formats.** Durations are in milliseconds. Timestamps accept RFC 3339 or Unix milliseconds.
- **Timeout.** The request timeout in **Settings** covers connecting to the brokers and looking up partitions. After that the consumer can wait for new records until its stop condition.
- **Runs without a Stop button.** In the Collection Runner, `kurlo run` and MCP tools, a consumer that stops after a record count also stops when no record arrives within the request timeout, and keeps what arrived.
- **Early errors.** Kurlo checks the brokers and the sign-in first, so a wrong address, TLS setting or SASL password is reported at once.
- **Run size.** A run holds up to 10,000 records and 16 MiB of record data, counted after decoding. The details show the first 256 KB of a larger record; **Copy** takes all of it.
- **Storage.** Saved records are stored in the request's `kafka` block.
