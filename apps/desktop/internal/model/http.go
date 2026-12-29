package model

type KeyValue struct {
	Key         string `json:"key"`
	Value       string `json:"value"`
	Enabled     bool   `json:"enabled"`
	IsFile      bool   `json:"isFile"`
	FileName    string `json:"fileName"`
	ContentType string `json:"contentType"`
}

type AuthConfig struct {
	Type string `json:"type"`

	Token string `json:"token"`

	Username string `json:"username"`
	Password string `json:"password"`

	KeyName  string `json:"keyName"`
	KeyValue string `json:"keyValue"`
	KeyIn    string `json:"keyIn"`

	OAuth2ProfileID          string `json:"oauth2ProfileId,omitempty"`
	OAuth2GrantType          string `json:"oauth2GrantType"`
	OAuth2TokenURL           string `json:"oauth2TokenURL"`
	OAuth2AuthURL            string `json:"oauth2AuthURL"`
	OAuth2DeviceAuthURL      string `json:"oauth2DeviceAuthURL"`
	OAuth2RedirectURL        string `json:"oauth2RedirectURL"`
	OAuth2ClientID           string `json:"oauth2ClientID"`
	OAuth2Secret             string `json:"oauth2Secret"`
	OAuth2Scope              string `json:"oauth2Scope"`
	OAuth2Audience           string `json:"oauth2Audience"`
	OAuth2UsePKCE            bool   `json:"oauth2UsePKCE"`
	OAuth2RefreshToken       string `json:"oauth2RefreshToken"`
	OAuth2InsecureSkipVerify bool   `json:"oauth2InsecureSkipVerify"`

	OAuth2Username string `json:"oauth2Username"`
	OAuth2Password string `json:"oauth2Password"`

	OAuth2ClientAuth          string `json:"oauth2ClientAuth"`
	OAuth2AssertionAlgorithm  string `json:"oauth2AssertionAlgorithm"`
	OAuth2AssertionPrivateKey string `json:"oauth2AssertionPrivateKey"`
	OAuth2AssertionKeyID      string `json:"oauth2AssertionKeyID"`
	OAuth2AssertionAudience   string `json:"oauth2AssertionAudience"`

	AWSAccessKey    string `json:"awsAccessKey"`
	AWSSecretKey    string `json:"awsSecretKey"`
	AWSSessionToken string `json:"awsSessionToken"`
	AWSRegion       string `json:"awsRegion"`
	AWSService      string `json:"awsService"`

	OAuth1ConsumerKey     string `json:"oauth1ConsumerKey"`
	OAuth1ConsumerSecret  string `json:"oauth1ConsumerSecret"`
	OAuth1Token           string `json:"oauth1Token"`
	OAuth1TokenSecret     string `json:"oauth1TokenSecret"`
	OAuth1SignatureMethod string `json:"oauth1SignatureMethod"`
	OAuth1PrivateKey      string `json:"oauth1PrivateKey"`
	OAuth1Realm           string `json:"oauth1Realm"`
	OAuth1Callback        string `json:"oauth1Callback"`
	OAuth1Verifier        string `json:"oauth1Verifier"`
	OAuth1Timestamp       string `json:"oauth1Timestamp"`
	OAuth1Nonce           string `json:"oauth1Nonce"`
	OAuth1Version         string `json:"oauth1Version"`
	OAuth1AddTo           string `json:"oauth1AddTo"`
	OAuth1IncludeBodyHash bool   `json:"oauth1IncludeBodyHash"`
	OAuth1AddEmptyParams  bool   `json:"oauth1AddEmptyParams"`

	JWTAlgorithm    string `json:"jwtAlgorithm"`
	JWTSecret       string `json:"jwtSecret"`
	JWTSecretBase64 bool   `json:"jwtSecretBase64"`
	JWTPrivateKey   string `json:"jwtPrivateKey"`
	JWTPayload      string `json:"jwtPayload"`
	JWTHeaders      string `json:"jwtHeaders"`
	JWTExpiresIn    string `json:"jwtExpiresIn"`
	JWTAddTo        string `json:"jwtAddTo"`
	JWTHeaderPrefix string `json:"jwtHeaderPrefix"`
	JWTQueryParam   string `json:"jwtQueryParam"`

	NatsSeed        string `json:"natsSeed"`
	NatsCredentials string `json:"natsCredentials"`
}

type JWTBearerPreview struct {
	Token string `json:"token"`
	Error string `json:"error,omitempty"`
}

type OAuth2TokenResponse struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	RefreshToken string `json:"refresh_token,omitempty"`
	Scope        string `json:"scope,omitempty"`
	IDToken      string `json:"id_token,omitempty"`
	Error        string `json:"error,omitempty"`
	ErrorDesc    string `json:"error_description,omitempty"`
}

type OAuth2DevicePrompt struct {
	UserCode                string `json:"userCode"`
	VerificationURI         string `json:"verificationUri"`
	VerificationURIComplete string `json:"verificationUriComplete,omitempty"`
	ExpiresIn               int    `json:"expiresIn"`
	Interval                int    `json:"interval"`
}

type Cookie struct {
	Name      string `json:"name"`
	Value     string `json:"value"`
	Domain    string `json:"domain"`
	Path      string `json:"path"`
	ExpiresAt int64  `json:"expiresAt"`
	Session   bool   `json:"session"`
	Secure    bool   `json:"secure"`
	HTTPOnly  bool   `json:"httpOnly"`
	SameSite  string `json:"sameSite"`
	HostOnly  bool   `json:"hostOnly"`
	CreatedAt int64  `json:"createdAt"`
	UpdatedAt int64  `json:"updatedAt"`
}

type CookieJarResult struct {
	Cookies []Cookie `json:"cookies"`
	Error   string   `json:"error,omitempty"`
}

type HttpRequest struct {
	KafkaStreamID string        `json:"kafkaStreamId,omitempty"`
	Kafka         *KafkaRequest `json:"kafka,omitempty"`
	Mqtt          *MqttRequest  `json:"mqtt,omitempty"`
	NatsStreamID  string        `json:"natsStreamId,omitempty"`
	Nats          *NatsRequest  `json:"nats,omitempty"`
	AmqpStreamID  string        `json:"amqpStreamId,omitempty"`
	Amqp          *AmqpRequest  `json:"amqp,omitempty"`

	SchemaRegistry *SchemaRegistry `json:"schemaRegistry,omitempty"`

	Specs map[string]SpecSource `json:"specs,omitempty"`

	RequestID        string          `json:"requestId"`
	WorkspaceID      string          `json:"workspaceId"`
	Method           string          `json:"method"`
	URL              string          `json:"url"`
	Params           []KeyValue      `json:"params"`
	PathParams       []KeyValue      `json:"pathParams"`
	Headers          []KeyValue      `json:"headers"`
	Auth             AuthConfig      `json:"auth"`
	BodyType         string          `json:"bodyType"`
	Body             string          `json:"body"`
	BodyFilePath     string          `json:"bodyFilePath"`
	FileRoot         string          `json:"-"`
	FormData         []KeyValue      `json:"formData"`
	PreRequestScript string          `json:"preRequestScript"`
	TestScript       string          `json:"testScript"`
	Assertions       []Assertion     `json:"assertions,omitempty"`
	FollowRedirects  bool            `json:"followRedirects"`
	TimeoutMs        int             `json:"timeoutMs"`
	Name             string          `json:"name"`
	ScriptTimeoutMs  int             `json:"scriptTimeoutMs"`
	AllowSendRequest bool            `json:"allowSendRequest"`
	CollectionID     string          `json:"collectionId,omitempty"`
	LinkedRequests   []LinkedRequest `json:"linkedRequests,omitempty"`
	Iteration        int             `json:"iteration,omitempty"`
	IterationCount   int             `json:"iterationCount,omitempty"`

	HTTPVersion                  string            `json:"httpVersion"`
	EnableSSLVerification        bool              `json:"enableSSLVerification"`
	FollowOriginalMethod         bool              `json:"followOriginalMethod"`
	FollowAuthorizationHeader    bool              `json:"followAuthorizationHeader"`
	RemoveRefererHeader          bool              `json:"removeRefererHeader"`
	EncodeURLAutomatically       bool              `json:"encodeUrlAutomatically"`
	DisableCookieJar             bool              `json:"disableCookieJar"`
	MaxRedirects                 int               `json:"maxRedirects"`
	CompressRequestBody          bool              `json:"compressRequestBody,omitempty"`
	HostOverrides                string            `json:"hostOverrides,omitempty"`
	WholeBody                    bool              `json:"wholeBody,omitempty"`
	SecretEnvironmentKeys        []string          `json:"secretEnvironmentKeys"`
	SecretEnvironmentValues      []string          `json:"secretEnvironmentValues"`
	CollectionVariables          map[string]string `json:"collectionVariables"`
	RequestVariables             map[string]string `json:"requestVariables,omitempty"`
	PostResponseVars             []KeyValue        `json:"postResponseVars,omitempty"`
	ScriptEnvironment            map[string]string `json:"scriptEnvironment,omitempty"`
	ScriptVariables              map[string]string `json:"scriptVariables,omitempty"`
	IterationData                map[string]string `json:"iterationData,omitempty"`
	ResolveTemplates             bool              `json:"resolveTemplates,omitempty"`
	TemplateValues               map[string]string `json:"templateValues,omitempty"`
	GraphQL                      *GraphQLPayload   `json:"graphql,omitempty"`
	GraphQLSubscription          bool              `json:"graphqlSubscription,omitempty"`
	GraphQLConnectionPayload     string            `json:"graphqlConnectionPayload,omitempty"`
	ProxyURL                     string            `json:"proxyUrl"`
	ProxyMode                    string            `json:"proxyMode"`
	ProxyBypass                  string            `json:"proxyBypass"`
	ClientCertPath               string            `json:"clientCertPath"`
	ClientKeyPath                string            `json:"clientKeyPath"`
	ClientKeyPassword            string            `json:"clientKeyPassword"`
	BrowserEmulation             bool              `json:"browserEmulation"`
	BrowserOrigin                string            `json:"browserOrigin"`
	BrowserWithCredentials       bool              `json:"browserWithCredentials"`
	BrowserEnforceCORS           bool              `json:"browserEnforceCORS"`
	BrowserEnforceCSP            bool              `json:"browserEnforceCSP"`
	BrowserCSP                   string            `json:"browserCSP"`
	WebSocketHandshakeTimeoutMs  int               `json:"wsHandshakeTimeoutMs"`
	WebSocketReconnectAttempts   int               `json:"wsReconnectAttempts"`
	WebSocketReconnectIntervalMs int               `json:"wsReconnectIntervalMs"`
	WebSocketMaxMessageSizeMb    int               `json:"wsMaxMessageSizeMb"`
	WebSocketKeepAliveIntervalMs int               `json:"wsKeepAliveIntervalMs"`
	SocketIOClientVersion        string            `json:"sioClientVersion"`
	SocketIOPath                 string            `json:"sioPath"`
	SocketIONamespace            string            `json:"sioNamespace"`
	SocketIOListenEvents         []string          `json:"sioListenEvents"`
	SSEDisableReconnect          bool              `json:"sseDisableReconnect"`
	SSEReconnectIntervalMs       int               `json:"sseReconnectIntervalMs"`

	McpProtocolVersion string `json:"mcpProtocolVersion"`
	McpMethod          string `json:"mcpMethod"`
	McpName            string `json:"mcpName"`
	McpArguments       string `json:"mcpArguments"`
	McpCursor          string `json:"mcpCursor"`
	McpInputResponses  string `json:"mcpInputResponses"`
	McpRequestState    string `json:"mcpRequestState"`
	McpInputSchema     string `json:"mcpInputSchema"`
	McpOutputSchema    string `json:"mcpOutputSchema"`

	McpTransport string     `json:"mcpTransport,omitempty"`
	McpRequestID string     `json:"mcpRequestId,omitempty"`
	McpCommand   string     `json:"mcpCommand,omitempty"`
	McpEnv       []KeyValue `json:"mcpEnv,omitempty"`
}

type LinkedRequest struct {
	ID         string      `json:"id"`
	Collection string      `json:"collection"`
	Path       string      `json:"path"`
	Request    HttpRequest `json:"request"`
}

type GraphQLPayload struct {
	Query         string `json:"query"`
	Variables     string `json:"variables"`
	OperationName string `json:"operationName"`
}

type LinkedSecretFailure struct {
	Provider string `json:"provider"`
	Path     string `json:"path"`
	Field    string `json:"field,omitempty"`
	Version  string `json:"version,omitempty"`
	Kind     string `json:"kind"`
	Message  string `json:"message"`
}

type HttpResponse struct {
	KafkaStopReason  string          `json:"kafkaStopReason,omitempty"`
	NatsMessages     bool            `json:"natsMessages,omitempty"`
	NatsStopReason   string          `json:"natsStopReason,omitempty"`
	AmqpMessages     bool            `json:"amqpMessages,omitempty"`
	AmqpStopReason   string          `json:"amqpStopReason,omitempty"`
	StatusCode       int             `json:"statusCode"`
	Status           string          `json:"status"`
	Headers          []KeyValue      `json:"headers"`
	Body             string          `json:"body"`
	Duration         int64           `json:"duration"`
	Timings          ResponseTime    `json:"timings"`
	Size             int64           `json:"size"`
	HeadersSize      int64           `json:"headersSize,omitempty"`
	EncodedBodySize  int64           `json:"encodedBodySize,omitempty"`
	Error            string          `json:"error,omitempty"`
	PreRequestResult ScriptResult    `json:"preRequestResult"`
	TestResult       ScriptResult    `json:"testResult"`
	SentRequests     []SentRequest   `json:"sentRequests,omitempty"`
	Connection       ConnectionInfo  `json:"connection"`
	Timeline         []TimelineEvent `json:"timeline,omitempty"`

	Skipped    bool   `json:"skipped,omitempty"`
	SkipReason string `json:"skipReason,omitempty"`

	Warnings []string `json:"warnings,omitempty"`

	LinkedSecretFailures []LinkedSecretFailure `json:"linkedSecretFailures,omitempty"`

	BrowserHiddenHeaders []string `json:"browserHiddenHeaders,omitempty"`

	PreviewImageBase64 string `json:"previewImageBase64,omitempty"`
	PreviewMediaType   string `json:"previewMediaType,omitempty"`

	BodyIsBinary    bool   `json:"bodyIsBinary,omitempty"`
	BodySniffedType string `json:"bodySniffedType,omitempty"`
	BodyOmitted     bool   `json:"bodyOmitted,omitempty"`
	BodyPaged       bool   `json:"bodyPaged,omitempty"`
	BodyTotalBytes  int64  `json:"bodyTotalBytes,omitempty"`

	CollectionVariableUpdates  map[string]string `json:"collectionVariableUpdates,omitempty"`
	CollectionVariablesRemoved []string          `json:"collectionVariablesRemoved,omitempty"`
	EnvironmentUpdates         map[string]string `json:"environmentUpdates,omitempty"`
	EnvironmentRemoved         []string          `json:"environmentRemoved,omitempty"`
	GlobalVariableUpdates      map[string]string `json:"globalVariableUpdates,omitempty"`
	GlobalVariablesRemoved     []string          `json:"globalVariablesRemoved,omitempty"`

	Llm string `json:"llm,omitempty"`
}

type SentRequest struct {
	Method  string     `json:"method"`
	URL     string     `json:"url"`
	Proto   string     `json:"proto"`
	Headers []KeyValue `json:"headers"`
}

type ConnectionInfo struct {
	Reused     bool     `json:"reused"`
	WasIdle    bool     `json:"wasIdle"`
	LocalAddr  string   `json:"localAddr,omitempty"`
	RemoteAddr string   `json:"remoteAddr,omitempty"`
	Protocol   string   `json:"protocol,omitempty"`
	TLSVersion string   `json:"tlsVersion,omitempty"`
	TLSCipher  string   `json:"tlsCipher,omitempty"`
	ALPN       string   `json:"alpn,omitempty"`
	ServerName string   `json:"serverName,omitempty"`
	Addresses  []string `json:"addresses,omitempty"`
}

type TimelineEvent struct {
	Label  string  `json:"label"`
	AtMs   float64 `json:"atMs"`
	Detail string  `json:"detail,omitempty"`
}

type ResponseTime struct {
	Total                float64 `json:"total"`
	Prepare              float64 `json:"prepare"`
	SocketInitialization float64 `json:"socketInitialization"`
	DNSLookup            float64 `json:"dnsLookup"`
	TCPHandshake         float64 `json:"tcpHandshake"`
	TLSHandshake         float64 `json:"tlsHandshake"`
	Send                 float64 `json:"send,omitempty"`
	WaitingTTFB          float64 `json:"waitingTTFB"`
	Download             float64 `json:"download"`
	Process              float64 `json:"process"`
	Secrets              float64 `json:"secrets,omitempty"`
}
