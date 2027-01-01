import type { CookieJarEntry, KeyValue, ResponseTimings, ScriptResult } from '../backend';
import type { LoadTest } from '../wire';

export type { CookieJarEntry, KeyValue, ResponseTimings, ScriptResult };

export type RequestType = 'kafka' | 'mqtt' | 'nats' | 'amqp' | 'http' | 'graphql' | 'ws' | 'socketio' | 'grpc' | 'mcp' | 'ai';
export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS' | 'QUERY' | 'SSE' | (string & {});

export type SSEStatus = 'idle' | 'connecting' | 'reconnecting' | 'connected' | 'error';
export type WebSocketStatus = 'idle' | 'connecting' | 'reconnecting' | 'connected' | 'error';
export type SocketIOStatus = 'idle' | 'connecting' | 'reconnecting' | 'connected' | 'disconnected' | 'error';
export type SocketIOClientVersion = 'v2' | 'v3';
export type SIOArgEncoding = 'base64' | 'hex';
export type SIOArg = {
  id: string;
  content: string;
  bodyType: RawBodyType | 'binary';
  encoding: SIOArgEncoding;
};

export type SavedRealtimeMessage = {
  id: string;
  name: string;
  content?: string;
  bodyType?: RawBodyType | 'binary';
  event?: string;
  args?: SIOArg[];
  ack?: boolean;
};

export type SocketIOHandshake = {
  url: string;
  method: string;
  statusCode?: number;
  statusText?: string;
  requestHeaders?: { key: string; value: string }[];
  responseHeaders?: { key: string; value: string }[];
};

export type WebSocketHandshake = {
  url: string;
  method: string;
  statusCode?: number;
  statusText?: string;
  protocol?: string;
  requestHeaders?: { key: string; value: string }[];
  responseHeaders?: { key: string; value: string }[];
};

export type SocketIOMessageEntry = {
  id: string;
  direction: 'incoming' | 'outgoing' | 'system';
  eventName: string;
  args: string[];
  namespace: string;
  timestamp: number;
  isSystem: boolean;
  isError: boolean;
  message?: string;
  expanded?: boolean;
  handshake?: SocketIOHandshake;
  details?: Record<string, string | number | boolean | undefined>;
};

export type SocketIOSession = {
  status: SocketIOStatus;
  connectedUrl: string;
  namespace: string;
  connectedAt: number;
  messages: SocketIOMessageEntry[];
  clearedMessages: SocketIOMessageEntry[];
  received?: number;
  clearedReceived?: number;
  headers: { key: string; value: string }[];
  error: string;
};

export type SSEEventEntry = {
  id: string;
  event: string;
  data: string;
  timestamp: number;
  entryId?: number;
  isSystem?: boolean;
  isError?: boolean;
  message?: string;
  expanded?: boolean;
};

export type SSESession = {
  status: SSEStatus;
  connectedUrl: string;
  statusText: string;
  statusCode: number;
  connectedAt: number;
  duration: number;
  timings?: ResponseTimings | null;
  events: SSEEventEntry[];
  clearedEvents: SSEEventEntry[];
  received?: number;
  clearedReceived?: number;
  headers: KeyValue[];
  error: string;
};
export type WebSocketMessageType = 'text' | 'binary' | 'ping' | 'pong' | 'close' | 'error' | 'connected' | 'reconnecting' | 'disconnected';
export type WebSocketMessageEntry = {
  id: string;
  direction: 'incoming' | 'outgoing' | 'system';
  type: WebSocketMessageType;
  data: string;
  encoding?: 'plain' | 'base64' | '';
  size: number;
  code?: number;
  timestamp: number;
  isSystem?: boolean;
  isError?: boolean;
  message?: string;
  expanded?: boolean;
  handshake?: WebSocketHandshake;
};
export type WebSocketSession = {
  status: WebSocketStatus;
  connectedUrl: string;
  statusText: string;
  connectedAt: number;
  messages: WebSocketMessageEntry[];
  clearedMessages: WebSocketMessageEntry[];
  received?: number;
  clearedReceived?: number;
  headers: KeyValue[];
  protocol: string;
  error: string;
};
export type BodyType = 'none' | 'json' | 'text' | 'xml' | 'html' | 'form' | 'urlencoded' | 'binary' | 'graphql';
export type BodyMode = 'none' | 'form' | 'urlencoded' | 'raw' | 'binary' | 'graphql';
export type RawBodyType = 'text' | 'json' | 'html' | 'xml';
export type HttpVersion = 'auto' | '1.1' | '2';
export type RequestTab = 'docs' | 'params' | 'query' | 'auth' | 'headers' | 'vars' | 'metadata' | 'environment' | 'body' | 'schema' | 'service' | 'events' | 'scripts' | 'settings' | 'examples' | 'tools' | 'properties' | 'will';
export type ScriptTab = 'pre-request' | 'tests' | 'assertions';
export type ResponseTab = 'body' | 'preview' | 'headers' | 'cookies' | 'test-results' | 'timeline' | 'diff';
export type GrpcResponseTab = 'messages' | 'metadata' | 'trailers' | 'scripts';
export type AuthType = 'inherit' | 'none' | 'bearer' | 'basic' | 'apikey' | 'jwt' | 'oauth2' | 'oauth1' | 'aws' | 'digest' | 'ntlm' | 'nkey' | 'natscreds' | 'clientcert';
export type SidebarView = 'collections' | 'environments' | 'history' | 'agent';
export type RequestSortMode = 'manual' | 'name';
export type ShortcutId =
  | 'close-tab' | 'force-close-tab' | 'next-tab' | 'previous-tab'
  | 'tab-1' | 'tab-2' | 'tab-3' | 'tab-4' | 'tab-5' | 'tab-6' | 'tab-7' | 'tab-8' | 'last-tab'
  | 'reopen-tab' | 'new-request' | 'request-url' | 'send-request'
  | 'search-sidebar' | 'duplicate-item' | 'duplicate-item-as' | 'rename-item' | 'copy-item' | 'paste-item' | 'delete-item'
  | 'next-item' | 'previous-item' | 'expand-item' | 'collapse-item' | 'expand-all' | 'collapse-all'
  | 'settings' | 'shortcut-help' | 'search' | 'toggle-left-sidebar' | 'toggle-right-sidebar'
  | 'zoom-in' | 'zoom-out' | 'zoom-reset'
  | 'save-request' | 'save-all-requests' | 'cancel-request' | 'copy-curl' | 'find-replace' | 'beautify-code'
  | 'close-other-tabs' | 'close-all-tabs'
  | 'go-collections' | 'go-environments' | 'go-history' | 'go-agent' | 'choose-environment'
  | 'go-mock' | 'go-capture' | 'go-cookies' | 'go-git' | 'choose-theme' | 'open-updates' | 'toggle-chat-details'
  | 'new-collection' | 'import-collection' | 'collection-runner' | 'toggle-response-layout' | 'toggle-performance-dock';

export type ShortcutDefinition = { id: ShortcutId; group: string; label: string; defaultCombo: string };
export type SecretRef = { provider: string; path: string; field?: string; version?: string };
export type KVRow = { id: number; enabled: boolean; key: string; value: string; description: string; isFile?: boolean; fileName?: string; contentType?: string; secret?: boolean; secretRef?: SecretRef };
export type PreviewHeader = { key: string; value: string; note: string; overridden?: boolean };
export type ResponseLine = { number: number; html: string; hasCurrentMatch?: boolean };
export type WorkspaceDiagnostic = import('../backend').WorkspaceDiagnostic;

export type ApiSpecFollow = 'version' | 'tag' | 'branch';
export type ApiSpecKind = 'openapi' | 'proto' | 'asyncapi';
export type ApiSpecSource = {
  id: string; name: string;
  git?: string; url?: string; file?: string;
  follow?: ApiSpecFollow; branch?: string;
  headers?: KVRow[]; skipTlsVerification?: boolean;
  ignore?: string[];
  protoPaths?: string[];
};
export type ApiSpec = { id: string; name: string; kind?: Exclude<ApiSpecKind, 'openapi'>; source: string; path?: string; version?: string };
export type WorkspaceApiSpecs = { sources: ApiSpecSource[]; specs: ApiSpec[] };
export type Workspace = {
  id: string; name: string; filesystemName: string; description: string;
  apiSpecs?: WorkspaceApiSpecs;
  oauth2Profiles?: OAuth2Profile[];
  readmeIssue?: string;
  workspaceDiagnostics?: WorkspaceDiagnostic[];
  isInvalid?: boolean;
};
export type OAuth2GrantType = 'client_credentials' | 'authorization_code' | 'password' | 'device_code';
export type OAuth2ClientAuth = 'basic' | 'body' | 'client_secret_jwt' | 'private_key_jwt';
export type OAuth1SignatureMethod = 'HMAC-SHA1' | 'HMAC-SHA256' | 'HMAC-SHA512' | 'RSA-SHA1' | 'RSA-SHA256' | 'RSA-SHA512' | 'PLAINTEXT';
export type OAuth1AddTo = 'header' | 'query' | 'body';
export type JwtAlgorithm = 'HS256' | 'HS384' | 'HS512' | 'RS256' | 'RS384' | 'RS512' | 'PS256' | 'PS384' | 'PS512' | 'ES256' | 'ES384' | 'ES512';
export type JwtAddTo = 'header' | 'query';
export type AuthState = {
  type: AuthType; bearerToken: string; basicUser: string; basicPass: string;
  apiKeyName: string; apiKeyValue: string; apiKeyIn: 'header' | 'query';
  oauth2TokenURL: string; oauth2ClientID: string; oauth2Secret: string;
  oauth2Scope: string; oauth2Token: string;
  oauth2ProfileId?: string;
  oauth2GrantType?: OAuth2GrantType; oauth2AuthURL?: string; oauth2DeviceAuthURL?: string;
  oauth2RefreshToken?: string; oauth2TokenExpiry?: number; oauth2UsePKCE?: boolean;
  oauth2Audience?: string;
  oauth2Username?: string; oauth2Password?: string;
  oauth2ClientAuth?: OAuth2ClientAuth;
  oauth2AssertionAlgorithm?: string; oauth2AssertionPrivateKey?: string;
  oauth2AssertionKeyID?: string; oauth2AssertionAudience?: string;
  awsAccessKey: string; awsSecretKey: string; awsSessionToken?: string; awsRegion: string; awsService: string;
  oauth1ConsumerKey?: string; oauth1ConsumerSecret?: string; oauth1Token?: string; oauth1TokenSecret?: string;
  oauth1SignatureMethod?: OAuth1SignatureMethod; oauth1PrivateKey?: string;
  oauth1Realm?: string; oauth1Callback?: string; oauth1Verifier?: string;
  oauth1Timestamp?: string; oauth1Nonce?: string; oauth1Version?: string;
  oauth1AddTo?: OAuth1AddTo; oauth1IncludeBodyHash?: boolean; oauth1AddEmptyParams?: boolean;
  jwtAlgorithm?: JwtAlgorithm; jwtSecret?: string; jwtSecretBase64?: boolean; jwtPrivateKey?: string;
  jwtPayload?: string; jwtHeaders?: string; jwtExpiresIn?: string;
  jwtAddTo?: JwtAddTo; jwtHeaderPrefix?: string; jwtQueryParam?: string;
  natsSeed?: string; natsCredentials?: string;
};
export type OAuth2Profile = { id: string; name: string; auth: AuthState };
export type OAuth2ProfileToken = { accessToken: string; refreshToken: string; expiresAt: number };
export type OAuth2ProfileTokens = Record<string, Record<string, OAuth2ProfileToken>>;
export type OAuth2FormFields = Required<Pick<AuthState,
  | 'oauth2GrantType' | 'oauth2AuthURL' | 'oauth2DeviceAuthURL' | 'oauth2TokenURL'
  | 'oauth2Username' | 'oauth2Password' | 'oauth2ClientID' | 'oauth2Secret' | 'oauth2ClientAuth'
  | 'oauth2AssertionPrivateKey' | 'oauth2AssertionKeyID' | 'oauth2AssertionAlgorithm' | 'oauth2AssertionAudience'
  | 'oauth2Scope' | 'oauth2Audience' | 'oauth2UsePKCE'
  | 'oauth2ProfileId' | 'oauth2Token' | 'oauth2RefreshToken' | 'oauth2TokenExpiry'
>>;
export type CollectionDefaults = {
  headers: KVRow[];
  variables: KVRow[];
  auth: AuthState;
  preRequestScriptJs: string;
  testScriptJs: string;
  settings: RequestSettings;
};
export type FolderDefaults = {
  id: string;
  path: string[];
  headers: KVRow[];
  auth: AuthState;
  preRequestScriptJs: string;
  testScriptJs: string;
};
export type Collection = {
  id: string; workspaceId: string; name: string; filesystemName: string; description: string;
  collapsed: boolean;
  folderPaths?: string[][];
  defaults: CollectionDefaults;
  folderDefaults?: FolderDefaults[];
  environmentIds?: string[];
  defaultEnvironmentId?: string;
  loadTests?: LoadTest[];
  openapi?: OpenApiSource;
  specs?: string[];
  workspaceDiagnostics?: WorkspaceDiagnostic[];
  isInvalid?: boolean;
};
export type OpenApiSource = {
  source: string;
  spec?: string;
  headers?: KVRow[];
  intervalMinutes?: number;
  skipTlsVerification?: boolean;
  ignored?: string[];
};
export type EnvironmentColor = 'red' | 'amber' | 'green' | 'blue' | 'gray';
export type SecretSource = { provider: string; path: string; version?: string; prefix?: string; keys?: string[] };
export type Environment = {
  id: string; workspaceId: string; name: string; filesystemName: string; values: KVRow[];
  secretSources?: SecretSource[];
  protected?: boolean;
  sandbox?: boolean;
  confirmSend?: boolean;
  parentId?: string;
  color?: EnvironmentColor;
};
export type SchemaRegistryAuth = 'none' | 'basic' | 'bearer';
export type RequestSettings = {
  schemaRegistryUrl: string; schemaRegistryAuth: SchemaRegistryAuth; schemaRegistryUser: string; schemaRegistryPassword: string;
  httpVersion: HttpVersion; enableSSLVerification: boolean; followRedirects: boolean;
  followOriginalMethod: boolean; followAuthorizationHeader: boolean; removeRefererHeader: boolean;
  encodeUrlAutomatically: boolean; disableCookieJar: boolean; maxRedirects: number; timeoutMs: number;
  scriptTimeoutMs: number; allowSendRequest: boolean;
  compressRequestBody: boolean; hostOverrides: string;
  proxyUrl: string; clientCertPath: string; clientKeyPath: string; clientKeyPassword: string;
  browserEmulation: boolean; browserOrigin: string; browserWithCredentials: boolean;
  browserEnforceCORS: boolean; browserEnforceCSP: boolean; browserCSP: string;
  wsHandshakeTimeoutMs: number; wsReconnectAttempts: number; wsReconnectIntervalMs: number; wsMaxMessageSizeMb: number;
  wsKeepAliveIntervalMs: number;
  sseDisableReconnect: boolean; sseReconnectIntervalMs: number;
  sioClientVersion: SocketIOClientVersion; sioPath: string; sioNamespace: string;
  grpcUseTls: boolean; grpcUseReflection: boolean; grpcServerName: string; grpcIncludeDefaultValues: boolean; grpcMaxResponseMessageSizeMb: number;
};
export type RequestSettingsOverrides = Partial<Record<keyof RequestSettings, boolean>>;
export type ProxyMode = 'off' | 'on' | 'system';
export type ProxyProtocol = 'http' | 'https' | 'socks5';
export type ProxyAuth = { enabled: boolean; username: string; password: string };
export type ProxyConfig = {
  mode: ProxyMode;
  protocol: ProxyProtocol;
  hostname: string;
  port: number;
  auth: ProxyAuth;
  bypass: string;
};
export type RequestExampleSnapshot = {
  method: Method; url: string;
  params: KVRow[]; headers: KVRow[];
  bodyType: BodyType; bodyContent: string;
};
export type RequestExampleResponse = {
  statusCode: number; status: string;
  headers: KVRow[];
  body: string;
  bodyMediaType: string;
  durationMs?: number;
};
export type RequestExampleMatch = { pathTemplate: string; query?: Record<string, string> };
export type RequestExampleSource = 'captured' | 'manual' | 'openapi' | 'postman';
export type RequestExample = {
  id: string; requestId: string; name: string; filesystemName: string;
  source: RequestExampleSource;
  createdAt: number;
  notes?: string;
  snapshot: RequestExampleSnapshot;
  response: RequestExampleResponse;
  match: RequestExampleMatch;
};
export type BodyVariant = Pick<SavedRequest, 'name' | 'rawBodyType' | 'bodyContent' | 'bodyFilePath' | 'bodyFileName' | 'formRows'> & {
  bodyType: Exclude<BodyType, 'graphql'>;
};
export type SavedRequest = {
  id: string; name: string; filesystemName: string; nameAuto?: boolean; requestType?: RequestType; isDraft?: boolean; collectionId: string; collection: string;
  openapi?: string;
  workspaceDiagnostics?: WorkspaceDiagnostic[];
  isInvalid?: boolean;
  folderPath: string[]; method: Method; url: string; requestTab: RequestTab;
  params: KVRow[]; pathParams?: KVRow[]; headers: KVRow[];
  vars?: KVRow[]; postResponseVars?: KVRow[];
  auth: AuthState;
  bodyType: BodyType; rawBodyType: RawBodyType; bodyContent: string;
  bodyFilePath: string; bodyFileName: string; formRows: KVRow[];
  activeBodyVariant?: string; bodyVariants?: BodyVariant[];
  graphqlSchema?: string;
  preRequestScriptJs?: string; testScriptJs?: string; requestNotes: string; settings: RequestSettings; settingsOverrides?: RequestSettingsOverrides;
  sioEvents?: KVRow[];
  sioEventName?: string;
  sioArgs?: SIOArg[];
  sioAck?: boolean;
  savedMessages?: SavedRealtimeMessage[];
  assertions?: import('../assertions').AssertionRow[];
  kafka?: NonNullable<import('../wire').HttpRequest['kafka']>;
  nats?: NonNullable<import('../wire').HttpRequest['nats']>;
  amqp?: NonNullable<import('../wire').HttpRequest['amqp']>;
  mqtt?: import('../mqtt').MqttConfig;
  grpcMethod?: string;
  grpcMetadata?: KVRow[];
  grpcUseReflection?: boolean;
  grpcProtoFilePath?: string;
  grpcProtoFileName?: string;
  grpcProtoImportPaths?: string[];
  mcpMethod?: string;
  mcpName?: string;
  mcpArguments?: string;
  mcpProtocolVersion?: string;
  mcpTransport?: string;
  mcpCommand?: string;
  mcpEnv?: KVRow[];
  aiProvider?: string;
  aiModel?: string;
  aiSystem?: string;
  aiPrompt?: string;
  aiTemperature?: string;
  aiTopP?: string;
  aiMaxTokens?: string;
  aiMaxSteps?: string;
  aiIdleTimeoutSec?: string;
  aiThinking?: string;
  aiStream?: boolean;
  aiToolRequestIds?: string[];
  aiKurloTools?: boolean;
  aiConnectionId?: string;
  examples?: RequestExample[];
  exampleCount?: number;
};

export type GrpcMethodInfo = {
  fullName: string;
  service: string;
  name: string;
  requestType: string;
  responseType: string;
  exampleMessage: string;
  clientStreaming: boolean;
  serverStreaming: boolean;
};
export type GrpcServiceDefinition = {
  source: string;
  services: string[];
  methods: GrpcMethodInfo[];
  error?: string;
};
export type GrpcMessage = {
  index: number;
  direction?: 'incoming' | 'outgoing' | string;
  body: string;
  size: number;
  timestamp: number;
};
export type GrpcResponse = {
  grpcCode: string;
  grpcMessage: string;
  status: string;
  headers: KeyValue[];
  trailers: KeyValue[];
  messages: GrpcMessage[];
  body: string;
  duration: number;
  size: number;
  timestamp?: number;
  error?: string;
  method: GrpcMethodInfo;
  preRequestResult: ScriptResult;
  testResult: ScriptResult;
  collectionVariableUpdates?: Record<string, string>;
  collectionVariablesRemoved?: string[];
  environmentUpdates?: Record<string, string>;
  environmentRemoved?: string[];
  globalVariableUpdates?: Record<string, string>;
  globalVariablesRemoved?: string[];
  skipped?: boolean;
  skipReason?: string;
};
export type GrpcHeadersEvent = {
  requestId: string;
  headers: KeyValue[];
  method: GrpcMethodInfo;
  duration: number;
  timestamp: number;
};
export type GrpcMessageEvent = {
  requestId: string;
  message: GrpcMessage;
  size: number;
  duration: number;
  timestamp: number;
};
export type GrpcMessagesEvent = {
  requestId: string;
  messages: GrpcMessage[];
  size: number;
  duration: number;
  timestamp: number;
};
export type GrpcTrailersEvent = {
  requestId: string;
  grpcCode: string;
  grpcMessage: string;
  status: string;
  trailers: KeyValue[];
  error?: string;
  duration: number;
  timestamp: number;
};
export type GrpcStreamEvent = {
  requestId: string;
  method: GrpcMethodInfo;
  timestamp: number;
};
export type GrpcStreamState = {
  status: 'open' | 'ended';
  sent: number;
};
export type GrpcDoneEvent = {
  requestId: string;
  response: GrpcResponse;
  timestamp: number;
};
export type CollectionRunnerStatus = 'queued' | 'running' | 'passed' | 'failed' | 'error' | 'skipped';
export type CollectionRunnerTestResult = { name: string; passed: boolean; error?: string };
export type CollectionRunnerResult = {
  runId: string; requestId: string; iteration: number; name: string; method: string; url: string; status: CollectionRunnerStatus;
  statusCode: number; duration: number; testsPassed: number; testsTotal: number; error: string; tests?: CollectionRunnerTestResult[];
  stopped?: boolean;
};
export type RequestHistoryEntry = {
  id: string; request: SavedRequest; statusCode: number; status: string;
  sourceRequestId?: string;
  duration: number; createdAt: number;
  responseStored?: boolean;
  responseSize?: number;
  responseContentType?: string;
  responseTruncated?: boolean;
};
export type RequestStore = {
  version: number; activeId: string; activeWorkspaceId: string; activeEnvironmentId?: string;
  workspaceEnvironments?: Record<string, string>;
  openIds: string[]; folderCollapsed?: Record<string, boolean>; starredRequestIds?: string[];
  workspaces: Workspace[]; collections: Collection[]; environments?: Environment[];
  requests: SavedRequest[]; history?: RequestHistoryEntry[]; globals?: KVRow[];
  workspaceCookies?: Record<string, CookieJarEntry[]>;
  collectionRuns?: Record<string, import('../collectionRuns').CollectionRunRecord>;
  oauth2Tokens?: OAuth2ProfileTokens;
};
export type FolderGroup = {
  key: string; path: string[]; name: string; requests: SavedRequest[];
  children: FolderGroup[]; collapsed: boolean; requestCount: number;
};
export type CollectionGroup = { collection: Collection; requests: SavedRequest[]; rootRequests: SavedRequest[]; folders: FolderGroup[] };
export type HistoryDayGroup = { key: string; label: string; entries: RequestHistoryEntry[]; collapsed: boolean };
export type RenderedSnippetLine = { number: number; html: string };

export type PersistRequestStore = (
  nextRequests?: SavedRequest[],
  activeId?: string,
  nextOpenIds?: string[],
  nextWorkspaces?: Workspace[],
  nextCollections?: Collection[],
  workspaceId?: string,
  nextHistory?: RequestHistoryEntry[],
  nextEnvironments?: Environment[],
  nextActiveEnvId?: string,
) => Promise<boolean>;
