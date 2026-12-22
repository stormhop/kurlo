---
title: NATS requests
description: Call a service over NATS, publish to a subject or JetStream, and read live or stored messages.
---

A NATS request calls a service and shows its reply, publishes a message, or reads messages from subjects and JetStream streams.

## Connect to a server

Choose **NATS** in the request picker and enter the server URL, such as `nats://localhost:4222`. Use `tls://` for a server that requires TLS and `ws://` or `wss://` for WebSocket. Separate the servers of a cluster with commas.

**Test connection** finds the subjects of services built with the NATS services API and the JetStream streams your account can list. They appear as suggestions when you click a subject or stream field. You can always type a name yourself.

### Use a nats CLI context

If you use the `nats` command-line tool, Kurlo can fill in the connection from one of its saved contexts. While the server URL is empty, pick one in **Choose a context**. Later, the same list is in **Settings → nats CLI context** of the request.

Kurlo takes the server, sign-in, client certificate, inbox prefix and TLS handshake setting, and replaces the ones in the request. It tells you what it could not take, such as a CA certificate to add in [**Settings → Certificates**](/docs/guides/settings/certificates/). The context is copied: changing it later does not change the request.

## Send a request

1. Choose **Request** and enter the subject.
2. Write the message and pick its format: JSON, text, hex or base64. Leave it empty to send no data.
3. Add headers in **Headers** if the service needs them.
4. Click **Send**.

The reply opens like an HTTP response, with its body, headers and time. If no service listens on the subject, Kurlo says so at once instead of waiting for the timeout.

![NATS request to orders.get with the JSON reply of the service](../../../../../assets/screenshots/request-nats.png)

A normal reply has the code `200`. When a service answers with an error, Kurlo shows the code and text from its `Nats-Service-Error-Code` and `Nats-Service-Error` headers.

To hear from every instance of a service, set **Replies** to **All replies** and choose how many milliseconds to collect them.

## Publish a message

1. Choose **Publish** and enter the subject and message.
2. Turn on **Wait for JetStream ack** if a stream should store the message.
3. Click **Publish**.

**Stored** means that JetStream confirmed the message; the response shows the stream and sequence. With a **Message ID**, JetStream marks a repeated message as a duplicate. **Sent** means that the server accepted the message, not that anyone received it.

**Saved** keeps messages you send often, with their subject and format.

## Use Protobuf messages

1. Choose **Protobuf** as the message format and link the `.proto` file, or choose a [spec of the workspace](/docs/guides/openapi-sync/proto-asyncapi/).
2. Choose the **Message type** if the file has several.
3. Write the message as JSON. **Insert example** adds one with every field.
4. For a request, choose the **Reply type** to see the reply as JSON. With **Not decoded**, Kurlo shows the reply as it arrived.

A message that does not fit the type is not sent. Tests read a decoded reply like any JSON body, for example with `pm.response.json()`.

In **Subscribe**, link the file under **Decode Protobuf with** and choose the message type. A message that does not fit stays in base64, with the reason above its data.

## Read messages

Choose **Subscribe** and where to read from:

- **Live subjects** shows messages published while you listen. Add one or more subjects; `*` matches one part and `>` matches the rest, as in `orders.>`.
- **JetStream stream** reads stored messages. Enter the stream, choose where to start, and add subjects to filter it.

Choose when to stop, then click **Subscribe**. **Stop** keeps the messages already received. Select a message to see its data, headers and metadata.

![NATS subscription reading the ORDERS stream, with one message selected](../../../../../assets/screenshots/request-nats-stream.png)

Reading a stream does not acknowledge or remove messages, and other consumers keep their position. This includes work queue streams.

A **Queue group** makes Kurlo a member of that group, so it takes some of the messages away from your services. Leave it empty to only watch.

### Wait for one message

On a shared broker, set **Stop after** to **Matching message** to pick your message out of other traffic:

1. In **Field**, enter where to look: a field of the JSON value such as `value.orderId`, `subject`, or a header such as `headers.trace`. Leave it empty to search the whole message.
2. In **Equals**, enter the value, usually a variable such as `{{orderId}}` that an earlier request saved.

Kurlo skips other messages, keeps only the first match and stops. If none arrives within **Request timeout**, the request fails and says how many others it read, so you need no test for that. Live subjects show only messages published after the request starts. To find an earlier one, read a JetStream stream and set **Start from**.

## Sign in

In **Auth**, choose a username and password, a token, an **NKey** or a **Credentials file**. An NKey seed signs the server's challenge and is never sent. For a credentials file, choose the `.creds` file, or enter a secret variable that holds its contents, which suits CI.

For mutual TLS, add a client certificate in **Settings**.

## Test replies and messages

**Scripts** work as in HTTP requests. In **Subscribe**, the **On message** script runs for each message:

```js
pm.test("order has an id", () => pm.expect(pm.message.value.id).to.exist)
```

`pm.message` also has `subject`, `headers`, `stream` and `sequence`. After a subscription, `pm.response.messages` holds every message and `pm.response.reason` tells why it stopped. A pre-request script can change `pm.request.subject`.

Save the request to run it in the Collection Runner or with [`kurlo run`](/docs/guides/cli-runner/run/).

## Limits and details

- **Inbox prefix.** If the account may not use `_INBOX`, set the allowed prefix in **Settings**. Kurlo names this setting when a reply is refused.
- **TLS handshake first.** Turn it on in **Settings** only for servers configured with `handshake_first`.
- **Lost connection.** Kurlo does not reconnect a subscription, because live messages sent in between would be missing. It keeps what arrived and shows the error.
- **Cluster addresses.** Kurlo connects only to the servers you list, not to the addresses a cluster announces.
- **Runs without a Stop button.** In the Collection Runner, `kurlo run` and MCP tools, a subscription that stops after a message count or at the end of a stream also stops when no message arrives within the request timeout.
- **Last messages** counts from the end of the whole stream, so a subject filter can return fewer.
- **Work queue streams** cannot start from the last message per subject.
- **Protobuf imports** are searched for next to the `.proto` file and in its parent folders. A subscription decodes every message with one type.
- **64-bit integers** in Protobuf messages are shown as strings, as in the standard Protobuf JSON format.
- **Contexts** are read from `~/.config/nats/context`, or from `$XDG_CONFIG_HOME/nats/context`. Credentials kept in `nsc` or 1Password are not read.
- **Proxy.** NATS uses a proxy set in Kurlo, not the system proxy.
- **Run size.** A run holds up to 10,000 messages and 16 MiB. The details show the first 256 KB of a larger message; **Copy** takes all of it.
- **Not supported:** key-value and object stores, managing streams and consumers, and acknowledging messages.

## See also

- [Import AsyncAPI](/docs/guides/import-export/asyncapi/#nats-requests) to build NATS requests from a document.
- [Kafka requests](/docs/guides/request-types/kafka/) and [MQTT requests](/docs/guides/request-types/mqtt/).
