---
title: "Request fields"
description: "Every field a request file can hold, grouped by protocol, authentication, scripts, and settings."
---

Every field Kurlo reads and writes in a request YAML file, grouped by where it applies. Fields that keep their default value are omitted when Kurlo saves the file.

## Common fields

| Field | Contract |
|-------|----------|
| `requestType` | `http`, `graphql`, `ws`, `socketio`, `grpc`, `kafka`, `mqtt`, `nats`, `amqp`, `mcp`, or `ai` |
| `method` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`, or `SSE` |
| `folderPath` | Display names only. Request files are stored flat; `folderPath` is the UI source of truth. |
| `params`, `pathParams`, `vars`, `postResponseVars`, `headers`, `formRows`, `sioEvents`, `grpcMetadata` | Arrays of row objects: `id`, `enabled`, `key`, `value`, `description`, optional `secret`, `isFile`, `fileName`, and optional part `contentType` (for multipart form rows). An omitted `enabled` means true. Disabled rows keep `enabled: false`. An omitted `description` means an empty string. A row with `secret: true` keeps its value in the encrypted local store, with a `{{kurloSecret:...}}` placeholder in the file. |
| `vars` | [Request variables](/docs/guides/environments/request-variables/) set before the send, as rows. They win over environment, collection and global values. Omitted when empty. |
| `postResponseVars` | Post-response variables, as rows whose `value` is a JavaScript expression over `res`, such as `res.body.token`. HTTP and GraphQL only. Omitted when empty. |
| `pathParams` | Values of the `:name` path variables in `url`. The names come from the URL; a row whose name the URL no longer has is dropped. |
| `openapi` | The OpenAPI operation this request was imported from, as the method and path template, for example `GET /users/{id}`. [OpenAPI sync](/docs/guides/openapi-sync/) uses it to match the request to the spec. Left out for requests that are not linked. |
| `nameAuto`, `isDraft`, `isPinned` | Legacy optional UI flags accepted by the schema when reading older files; Kurlo omits them when saving. |

## HTTP and GraphQL

| Field | Contract |
|-------|----------|
| `bodyType` | `none`, `json`, `text`, `xml`, `html`, `form`, `urlencoded`, `binary`, or `graphql`. |
| `rawBodyType` | `text`, `json`, `html`, or `xml`. |
| `bodyContent` (GraphQL) | A JSON string with `query`, `variables`, an optional `operationName` and an optional `connectionPayload` object that a [subscription](/docs/guides/request-types/graphql/#subscriptions) sends in `connection_init`. |
| `activeBodyVariant`, `bodyVariants` | HTTP only. `activeBodyVariant` names the body in the ordinary request fields. When present, `bodyVariants` requires an active name and holds up to four other bodies. Each entry has a `name` and can include `bodyType`, `rawBodyType`, `bodyContent`, `bodyFilePath`, `bodyFileName` and `formRows`. All names must be nonblank and unique within the request. Omit both fields for an unnamed body. |

## Streaming and messaging

| Field | Contract |
|-------|----------|
| `sioEventName`, `sioAck`, `sioArgs` | Socket.IO emit fields: the event name, whether to wait for an acknowledgement (`sioAck`), and argument entries with optional `encoding`. |
| `savedMessages` | WebSocket, Socket.IO and gRPC only. Messages kept in the **Saved** menu, each with a `name`. A WebSocket message has `content` and `bodyType` (`text`, the default, `json`, `html`, `xml` or `binary`); a gRPC message has `content` with the JSON message; a Socket.IO message has `event`, `args` (the same shape as `sioArgs`) and `ack: true` when it waits for an acknowledgement. Omitted when empty. |
| `grpcMethod`, `grpcUseReflection`, `grpcProtoFilePath`, `grpcProtoFileName`, `grpcProtoImportPaths` | gRPC method and service-definition source metadata. |
| `kafka` | Producer or consumer configuration. `url` lists the bootstrap brokers and `bodyContent` is the producer value. Common fields: `tls`, SASL `mechanism`, `schemaPath`, `onMessage`, producer `acks`, `compression`, `partition`, consumer `startFrom`, `startValue`, `stopAfter`, `stopValue`, and `topics` (each with `partitions`, `schemaPath`, `startOffset`, `endOffset`). With the `avro`, `protobuf` or `jsonschema` value of `format` or `keyFormat`, `schemaSubject`, `schemaVersion` and `schemaMessage` (the Protobuf type) choose the registry schema of the value, and `keySchemaSubject`, `keySchemaVersion` and `keySchemaMessage` that of the key; empty means the topic's subject, the latest version and the first type. `schemaSource: file` takes the schema from the `.avsc` or `.proto` file in `schemaPath` instead, and `keySchemaSource: file` from `keySchemaPath`. A consumer topic also accepts `schemaMessage`, `keySchemaPath` and `keySchemaMessage`. `kafka.savedMessages` holds the records kept in **Saved**, each with `name`, `topic`, `key`, `keyFormat`, `value`, `format` and the schema fields. See [Kafka requests](/docs/guides/request-types/kafka/). `stopAfter: match` waits for the message whose `stopField` (such as `value.orderId`; empty for anywhere) equals `stopValue`. |
| `mqtt` | Connection, subscriptions, last will and saved messages. `url` is the broker URL and `bodyContent` is the message to publish. Connection fields: `cleanSession`, `keepAliveSec`, `connectTimeoutMs`, `autoReconnect`, and MQTT 5 `connectProperties` (`sessionExpiryInterval`, `receiveMaximum`, `maximumPacketSize`, `topicAliasMaximum`, `requestResponseInformation`, `requestProblemInformation`, `userProperties`). Publish fields: `qos`, `retain`, and `properties` (`contentType`, `responseTopic`, `correlationData`, `messageExpiryInterval`, `topicAlias`, `payloadFormatIndicator`, `userProperties`). Subscriptions live in `topics` (`qos`, `noLocal`, `retainAsPublished`). Last will uses `will` (`payload`, `qos`, `retain`, `delayInterval`, `properties`). See [MQTT requests](/docs/guides/request-types/mqtt/). |
| `nats` | Request, publisher or subscription, chosen by `mode` (`request`, `publish` or `subscribe`). `url` lists the servers and `bodyContent` is the message. To send: `subject`, `format` (`json`, `text`, `hex`, `base64` or `protobuf`), `schemaPath` (a `.proto` file), `schemaMessage`, `replyMessage` (the type that decodes replies), `replies` (`first` or `all`), `replyWaitMs`, `jetstream`, `messageId`. To subscribe: `source` (`live` or `stream`), `subjects`, `queueGroup`, `stream`, `startFrom` (`all`, `new`, `last`, `lastPerSubject`, `sequence` or `time`), `startValue`, `stopAfter` (`records`, `duration`, `idle` or `end`), `stopValue`, `onMessage`, and `schemaPath` with `schemaMessage` to decode Protobuf. Connection: `inboxPrefix`, `handshakeFirst`. `nats.savedMessages` holds the messages kept in **Saved**. See [NATS requests](/docs/guides/request-types/nats/). `stopAfter: match` waits for the message whose `stopField` (such as `value.orderId`; empty for anywhere) equals `stopValue`. |
| `amqp` | RabbitMQ request, chosen by `mode` (`publish`, `request` or `consume`). `url` is the broker with its virtual host and `bodyContent` is the message. To send: `exchange` (empty for the default exchange), `routingKey`, `format` (`json`, `text`, `hex` or `base64`), `contentType`, `messageId`, `correlationId`, `messageType`, `expiration`, `priority`, `appId`, `transient`. To consume: `source` (`exchange` or `queue`), `exchange` with `bindingKeys`, or `queue` with `read` (`browse` or `take`), `stopAfter` (`records`, `duration`, `idle` or, for browsing, `end`), `stopValue`, `queuePrefix`, `onMessage`. `savedMessages` keeps messages to send again. `stopAfter: match` waits for the message whose `stopField` (such as `value.orderId`; empty for anywhere) equals `stopValue`. |

## MCP and AI

| Field | Contract |
|-------|----------|
| `mcpMethod`, `mcpName`, `mcpArguments` | The MCP call: the method (`tools/list`, `tools/call` and the like), the tool, resource or prompt name, and the arguments as JSON text. |
| `mcpProtocolVersion` | Pins an MCP protocol revision, such as `2025-06-18`. Empty lets Kurlo find the one the server speaks. |
| `mcpTransport` | `stdio` starts the MCP server with `mcpCommand` instead of calling `url`. Empty means HTTP. |
| `mcpCommand` | The command line that starts a local MCP server, such as `npx -y @modelcontextprotocol/server-everything`. |
| `mcpEnv` | Environment variables for the local MCP server, as rows like `headers`. A secret row's value is kept out of the file. |
| `aiProvider` | `openai` (Chat Completions, also for OpenAI-compatible servers), `anthropic` (Messages), or `kurlo` (the default connection in Settings → AI on the machine that sends; `url` is empty). Otherwise `url` is the provider's base URL. |
| `aiModel`, `aiSystem`, `aiPrompt` | Model ID, system prompt (up to 50,000 characters) and prompt (up to 200,000); all accept `{{variables}}`. |
| `aiTemperature`, `aiTopP`, `aiMaxTokens`, `aiMaxSteps`, `aiIdleTimeoutSec` | Strings; empty means the default: the provider's, 8 steps for `aiMaxSteps`, 300 seconds of silence for `aiIdleTimeoutSec`. |
| `aiThinking` | Empty, or `summarized` to show an Anthropic model's thinking. |
| `aiStream` | `false` to wait for the whole answer; omitted when `true`. |
| `aiToolRequestIds` | IDs of saved MCP requests whose tools the model may call. |
| `aiKurloTools` | `true` to give the model Kurlo's read and run tools for the workspace; omitted when `false`. |
| `aiConnectionId` | With `aiProvider: kurlo`, the id of the AI connection from Settings → AI to use; omitted for the default connection. |

## Authentication

| Field | Contract |
|-------|----------|
| `auth.type` | `inherit`, `none`, `bearer`, `basic`, `apikey`, `jwt`, `oauth1`, `oauth2`, `aws`, `digest`, `ntlm`, `nkey`, `natscreds`, or `clientcert`. `clientcert` is for RabbitMQ and uses the client certificate from `settings`. NTLM uses `basicUser` and `basicPass`. |
| `auth.natsSeed`, `auth.natsCredentials` | NKey user seed for `nkey`; path to a `.creds` file, or a variable with its contents, for `natscreds`. NATS requests only. |
| `auth.jwtAlgorithm`, `auth.jwtSecretBase64`, `auth.jwtPayload`, `auth.jwtHeaders`, `auth.jwtExpiresIn`, `auth.jwtAddTo`, `auth.jwtHeaderPrefix`, `auth.jwtQueryParam` | JWT Bearer settings. `jwtAlgorithm` is `HS256` (default), `HS384`, `HS512`, `RS256`, `RS384`, `RS512`, `PS256`, `PS384`, `PS512`, `ES256`, `ES384` or `ES512`. `jwtPayload` and `jwtHeaders` are JSON objects written as strings. `jwtExpiresIn` is a number of seconds as a string and adds `iat` and `exp`. `jwtAddTo` is `header` (default) or `query`; `jwtHeaderPrefix` defaults to `Bearer` and `jwtQueryParam` to `token`. Defaults are left out of the file, so `auth: { type: jwt }` with nothing else is valid. The token is signed on every send and never stored. |
| `auth.oauth1ConsumerKey`, `auth.oauth1SignatureMethod`, `auth.oauth1AddTo`, `auth.oauth1Realm`, `auth.oauth1Callback`, `auth.oauth1Verifier`, `auth.oauth1Version`, `auth.oauth1Timestamp`, `auth.oauth1Nonce`, `auth.oauth1IncludeBodyHash`, `auth.oauth1AddEmptyParams` | OAuth 1.0 settings. `oauth1SignatureMethod` is `HMAC-SHA1` (default), `HMAC-SHA256`, `HMAC-SHA512`, `RSA-SHA1`, `RSA-SHA256`, `RSA-SHA512` or `PLAINTEXT`; `oauth1AddTo` is `header` (default), `query` or `body`. An empty timestamp or nonce is generated on every send. |
| `auth.oauth2ProfileId` | Id of an [OAuth 2.0 profile](/docs/reference/kurlo-yaml-format/workspace/#oauth-20-profiles) in `workspace.yml`. The other `oauth2*` fields then come from the profile and are left out. |
| `auth.oauth2GrantType`, `auth.oauth2AuthURL`, `auth.oauth2TokenURL`, `auth.oauth2DeviceAuthURL`, `auth.oauth2ClientID`, `auth.oauth2Scope`, `auth.oauth2Audience`, `auth.oauth2Username`, `auth.oauth2Password`, `auth.oauth2ClientAuth`, `auth.oauth2AssertionAlgorithm`, `auth.oauth2AssertionPrivateKey`, `auth.oauth2AssertionKeyID`, `auth.oauth2AssertionAudience`, `auth.oauth2TokenExpiry`, `auth.oauth2UsePKCE` | OAuth 2.0 grant metadata. `oauth2GrantType` is `client_credentials`, `authorization_code`, `password`, or `device_code`. Authorization Code can use PKCE; Device Code uses `oauth2DeviceAuthURL`; Password uses `oauth2Username` and `oauth2Password`; client authentication (`oauth2ClientAuth`) supports `client_secret_jwt` and `private_key_jwt` assertions via the `oauth2Assertion*` fields. |
| `auth.awsAccessKey`, `auth.awsSecretKey`, `auth.awsSessionToken`, `auth.awsRegion`, `auth.awsService` | AWS Signature v4 credentials, optional STS `awsSessionToken`, region, and service name. |

Secret-bearing auth fields (`bearerToken`, `basicPass`, `apiKeyValue`, `oauth2Secret`, `oauth2Token`, `oauth2RefreshToken`, `oauth2Password`, `oauth2AssertionPrivateKey`, `awsAccessKey`, `awsSecretKey`, `awsSessionToken`, `oauth1ConsumerSecret`, `oauth1Token`, `oauth1TokenSecret`, `oauth1PrivateKey`, `jwtSecret`, `jwtPrivateKey`, and `natsSeed`), `settings.clientKeyPassword` and `settings.schemaRegistryPassword` are replaced with `{{kurloSecret:...}}` placeholders in shared Git/YAML workspaces. Their plaintext values stay in Kurlo's encrypted local profile. A value that is only a variable reference, such as `{{apiToken}}`, holds no secret and is written as is.

## Scripts, assertions, and settings

| Field | Contract |
|-------|----------|
| `preRequestScriptJs`, `testScriptJs` | JavaScript pre-request/test scripts. |
| `assertions` | HTTP and GraphQL only. A list of [assertions](/docs/guides/scripting/assertions/), each with `enabled`, `target` (`status`, `responseTime`, `size`, `header.<Name>`, `body`, `body.<path>` or `$.<path>`), `operator` (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `notIn`, `contains`, `notContains`, `matches`, `exists`, `notExists`, `type`, `length`) and `value`, a string. Rows without a target are dropped on save. |
| `settings` | Request transport, security, scripting, and streaming settings, including `scriptTimeoutMs`, `allowSendRequest`, `compressRequestBody`, `hostOverrides`, `wsKeepAliveIntervalMs`, `sseDisableReconnect`, `sseReconnectIntervalMs`, and mTLS `clientCertPath`, `clientKeyPath`, and `clientKeyPassword`. Kafka requests also use `schemaRegistryUrl`, `schemaRegistryAuth` (`none`, `basic` or `bearer`), `schemaRegistryUser` and `schemaRegistryPassword` (the password or token); a request that sets any of the four takes none of them from the collection. Unknown settings must be preserved by third-party tools. |
| `settingsOverrides` | Per-request override markers for inherited collection defaults. |

## See also

- [Request file](/docs/reference/kurlo-yaml-format/request/)
- [Secrets and Git behavior](/docs/reference/kurlo-yaml-format/secrets/)
- [Request types](/docs/guides/request-types/)
