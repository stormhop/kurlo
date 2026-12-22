---
title: "Import AsyncAPI for Kafka, MQTT, NATS and RabbitMQ"
description: Build Kafka, NATS and RabbitMQ requests, or an MQTT session with subscriptions and saved messages, from an AsyncAPI 2.x or 3.x document.
---

An AsyncAPI document describes the topics and messages of an event-driven API. Import it to get ready-made Kafka producers and consumers, NATS and RabbitMQ requests, or an MQTT session, with example messages filled in.

Select **AsyncAPI** in **Import collection**, click **Import**, and choose a JSON or YAML AsyncAPI 2.x or 3.x document. Import copies the document once. To keep it in the workspace with its versions and read it as a reference, add it to [Specs](/docs/guides/openapi-sync/proto-asyncapi/) instead; a file dropped onto the window is added there with a linked collection. Kurlo builds a collection named after `info.title` with [Kafka requests](/docs/guides/request-types/kafka/) for Kafka servers, an [MQTT request](/docs/guides/request-types/mqtt/) for MQTT servers, [NATS requests](/docs/guides/request-types/nats/) for NATS servers and [RabbitMQ requests](/docs/guides/request-types/rabbitmq/) for AMQP servers.

Servers with the `kafka` or `kafka-secure` protocol make Kafka requests; `mqtt`, `mqtt5`, `secure-mqtt`, `ws` and `wss` make MQTT; `nats` makes NATS; `amqp` and `amqps` make RabbitMQ. When a document has several, each channel goes to the protocols of the servers it lists, or to all of them when it lists none. A document without servers follows its MQTT, NATS or AMQP bindings, and uses Kafka otherwise.

![Kafka collection imported from AsyncAPI, with a producer filled with the example message](../../../../../assets/screenshots/import-asyncapi.png)

## Kafka producers and consumers

Kafka requests get one folder per channel when the document has more than one. Kurlo takes the other side of each operation the document describes:

| Operation | Request |
|---|---|
| AsyncAPI 3 `action: receive` (the service reads the channel) | **Produce** to the topic |
| AsyncAPI 3 `action: send` (the service writes to the channel) | **Consume** the topic |
| AsyncAPI 2 `publish` | **Produce** |
| AsyncAPI 2 `subscribe` | **Consume** |
| A channel with no operation | One **Produce** and one **Consume** request |

An operation with several messages becomes one producer per message. A consumer starts at the latest offset and stops after 10 records; change it in **Topics**.

The topic is the channel `address` in AsyncAPI 3, the channel name in AsyncAPI 2, or the topic in the channel's Kafka binding. A parameter such as `orders.{region}` becomes `orders.{{region}}`, with a collection variable seeded from the parameter's default or first enum value.

## Example messages

Each producer is ready to send:

- **Value**: the message's first example, or a value built from its payload schema. JSON content types use the **JSON** format, others **Text**.
- **Key**: from the Kafka message binding's `key` schema.
- **Headers**: one row per property of the message's `headers` schema, with its example.
- **Docs**: the operation and message descriptions.

## Kafka brokers, TLS and sign-in

Servers with the `kafka` or `kafka-secure` protocol become a `brokers` collection variable, and every request connects to `{{brokers}}`. The first server is switched on; the others are switched-off rows named after their server, so you can switch clusters in the collection's **Vars**. Server variables use their defaults. A document without servers gets `localhost:9092`.

When a document has several Kafka servers and a channel lists the servers it lives on, that channel's requests connect to the first of them through its own variable, such as `{{brokers_east}}` for a server named `east`, and take TLS and sign-in from that server. When two server names give the same variable, such as `qa-east` and `qa_east`, the second gets a number: `{{brokers_qa_east_2}}`. Channels that list no servers keep `{{brokers}}`.

`kafka-secure` and X.509 security turn on TLS. SASL schemes become auth on each request: `plain` and `userPassword` use PLAIN, `scramSha256` and `scramSha512` use SCRAM, both reading `{{kafkaUsername}}` and `{{kafkaPassword}}`; `oauth2` sends `{{kafkaToken}}` as an OAUTHBEARER token. Fill these collection variables in before sending.

A document whose servers all use another protocol, such as Pulsar, is not imported.

## Kafka schema validation

When you import from a file on disk, Kurlo links that file as the [message schema](/docs/guides/request-types/kafka/#connections-schemas-and-scripts) of each producer and consumer whose topic matches a channel address. A producer then refuses a message that breaks the schema, and consumed records show whether they match. A file inside the workspace folder is linked by a relative path. Payloads in Avro or Protobuf (`schemaFormat`) get no generated example or validation.

## MQTT session

One MQTT connection both subscribes and publishes, so the MQTT part of a document becomes a single request: connect once and see every channel.

![MQTT session imported from AsyncAPI, with the publish topic, the example command and one subscription](../../../../../assets/screenshots/import-asyncapi-mqtt.png)

- **Topics**: a subscription for every channel the service writes to (AsyncAPI 3 `send`, AsyncAPI 2 `subscribe`). Each `{parameter}` level becomes the `+` wildcard, so `light/{id}/measured` subscribes to `light/+/measured`. The QoS comes from the operation's MQTT binding.
- **Message** and **Saved**: a saved message for every message of the channels the service reads (AsyncAPI 3 `receive`, AsyncAPI 2 `publish`), with its example or a value built from the payload schema, and the QoS and retain flag of the operation's binding. The first one is loaded into the editor. Parameters in a publish topic become `{{variables}}` seeded from their default, first enum value or example.
- **Broker**: each MQTT server becomes a `mqttBroker` collection variable with its scheme — `mqtt://`, `mqtts://` for `secure-mqtt`, `ws://` or `wss://` — and the first one switched on. `protocolVersion` picks MQTT 5, 3.1.1 or 3.1; without one Kurlo uses 3.1.1.
- **Settings and Last Will**: the server's MQTT binding sets the client ID, clean session, keep alive and last will.
- **Auth**: a `userPassword` security scheme sends `{{mqttUsername}}` and `{{mqttPassword}}`.
- **Docs** lists every publish topic and subscription with its description.

The request is named after the document, or **MQTT session** when the document also has Kafka requests.

## NATS requests

Each operation becomes a request that connects to `{{natsServer}}`, a collection variable with the server address:

- An operation the service receives becomes **Publish**, or **Request** when it declares a `reply` in AsyncAPI 3. It has the example message and headers, and parameters in the subject become `{{variables}}`.
- An operation the service sends becomes **Subscribe**, with `*` in place of each parameter. A queue group from the NATS binding is listed in **Docs** but not used, so watching does not take messages from the service.
- X.509 security uses `tls://`, and a `userPassword` scheme sends `{{natsUsername}}` and `{{natsPassword}}`.

## RabbitMQ requests

Each operation becomes a request that connects to `{{rabbitmq}}`, a collection variable with the server address and virtual host:

- An operation the service receives becomes **Publish**, or **Request** when it declares a `reply` in AsyncAPI 3. The exchange, queue, priority, expiration and message type come from the AMQP bindings, and the routing key from `cc` or the channel address. Parameters in the key become `{{variables}}`.
- An operation the service sends becomes **Consume**. It watches the exchange with `*` in place of each parameter. A channel that is a queue, or names no exchange, is read as a queue: Kurlo browses it, so its messages stay there. A queue bound to an exchange is listed in **Docs**.
- X.509 security uses `amqps://`, and a `userPassword` scheme sends `{{rabbitmqUsername}}` and `{{rabbitmqPassword}}`.
