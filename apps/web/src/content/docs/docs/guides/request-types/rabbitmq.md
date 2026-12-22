---
title: RabbitMQ requests
description: Publish messages over AMQP and see whether a queue got them, call RPC services, and read exchanges and queues.
---

A RabbitMQ request publishes a message, calls a service that answers through `reply-to`, or reads messages from an exchange or a queue.

## Connect to a broker

Choose **RabbitMQ** in the request picker and enter the broker URL, such as `amqp://localhost:5672`. Use `amqps://` for TLS; its default port is 5671. Add a virtual host as the path, as in `amqp://localhost/shop`. Without one, Kurlo uses `/`.

**Test connection** checks the address and sign-in.

## Publish a message

1. Choose **Publish** and enter the exchange and routing key. Leave the exchange empty to send straight to a queue: the routing key is then the queue name.
2. Write the message and pick its format: JSON, text, hex or base64.
3. Add headers in **Headers**, and fields such as the message ID, type, expiration or priority in **Properties**.
4. Click **Publish**.

**Accepted** means that the broker took the message and at least one queue received it, not that a service has handled it. If no queue is bound for the routing key, the request fails and says so.

**Saved** keeps messages you send often, with their exchange, routing key and format.

## Call a service

Choose **Request** to send a message and wait for the answer. Enter the queue of the service as the routing key, or an exchange and a routing key, then click **Send**.

![RabbitMQ request to the orders.get queue with the JSON reply of the service](../../../../../assets/screenshots/request-rabbitmq.png)

The reply opens like an HTTP response with the code `200`. Its message properties, such as `content-type`, are in **Headers** next to the headers of the reply. RabbitMQ has no standard way to report a service error, so check the body in your tests.

If no queue exists for the message, Kurlo says so at once instead of waiting for the timeout. The service must send its answer to the `reply-to` address of the message and copy its `correlation-id`.

## Watch an exchange

Choose **Consume** and **Exchange** to see messages as they are published:

1. Enter the exchange.
2. Add binding keys to narrow the messages. In a topic exchange, `*` matches one word and `#` any number of them, as in `order.*`. A direct exchange needs the exact key. With no keys, you see every message of a topic or fanout exchange.
3. Choose when to stop and click **Consume**. **Stop** keeps the messages already received.

![RabbitMQ request watching the orders exchange, with one message selected](../../../../../assets/screenshots/request-rabbitmq-exchange.png)

Kurlo gets copies through a temporary queue, so your services still receive every message. Messages published before you start are not shown.

## Read a queue

Choose **Consume** and **Queue**, enter the queue name, and choose how to read it:

- **Browse and return** shows the messages and puts them back. It stops after a message count or at the end of the queue.
- **Take and remove** removes the messages it shows, so your services will not get them.

Browsing is not invisible. The messages come back marked as redelivered, and while Kurlo reads them, other consumers cannot get them. If consumers are reading the queue at the same time, the order can change. On a quorum queue, RabbitMQ before 4.3 counts each read as a delivery attempt and by default drops or dead-letters a message after about 20 of them. Watch the exchange instead when you can.

### Wait for one message

On a shared broker, set **Stop after** to **Matching message** to pick your message out of other traffic:

1. In **Field**, enter where to look: a field of the JSON value such as `value.orderId`, `routingKey`, or a header such as `headers.trace`. Leave it empty to search the whole message.
2. In **Equals**, enter the value, usually a variable such as `{{orderId}}` that an earlier request saved.

Kurlo skips other messages, keeps only the first match and stops. If none arrives within **Request timeout**, the request fails and says how many others it read, so you need no test for that. An exchange shows only messages published after the request starts. To find an earlier one, read a queue that receives them. In a queue, the other messages go back to it, also with **Take and remove**, and Kurlo looks through up to 1,000 of them.

## Sign in

In **Auth**, choose one of these:

- **Username and password**.
- **Access token** or **OAuth 2.0**, for brokers with the OAuth 2 plugin.
- **Client certificate**, which signs in as the user named in the certificate. Add the certificate in **Settings** and use an `amqps://` address. The broker needs the `EXTERNAL` mechanism.

With **No auth**, Kurlo uses the name and password in the URL, or `guest`. RabbitMQ usually accepts `guest` only from its own machine.

## Test replies and messages

**Scripts** work as in HTTP requests. In **Consume**, the **On message** script runs for each message:

```js
pm.test("order has an id", () => pm.expect(pm.message.value.id).to.exist)
```

`pm.message` also has `exchange`, `routingKey`, `headers`, `properties` and `redelivered`. After reading, `pm.response.messages` holds every message and `pm.response.reason` tells why it stopped. A pre-request script can change `pm.request.exchange` and `pm.request.routingKey`.

Save the request to run it in the Collection Runner or with [`kurlo run`](/docs/guides/cli-runner/run/).

## Limits and details

- **Temporary queue prefix.** Watching an exchange needs permission to create a queue. If the account may use only certain queue names, set the allowed prefix in **Settings**.
- **Default exchange.** It cannot be watched. To see messages sent straight to a queue, read the queue.
- **Headers** are sent as strings, so a headers exchange that compares numbers does not match them.
- **Runs without a Stop button.** In the Collection Runner, `kurlo run` and MCP tools, reading that stops after a message count also stops when no message arrives within the request timeout.
- **Lost connection.** Kurlo does not reconnect, because messages published in between would be missing. It keeps what arrived and shows the error.
- **Proxy.** RabbitMQ uses a proxy set in Kurlo, not the system proxy.
- **Run size.** A run holds up to 10,000 messages and 16 MiB. Browsing reads up to 1,000 messages at once. The details show the first 256 KB of a larger message; **Copy** takes all of it. If an exchange sends faster than Kurlo can read, the run stops and says so: narrow the binding keys.
- **Not supported:** AMQP 1.0, RabbitMQ streams, and creating, purging or deleting queues and exchanges.

## See also

- [Import AsyncAPI](/docs/guides/import-export/asyncapi/#rabbitmq-requests) to build RabbitMQ requests from a document.
- [Kafka requests](/docs/guides/request-types/kafka/) and [NATS requests](/docs/guides/request-types/nats/).
