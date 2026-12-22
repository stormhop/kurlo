package model

type GrpcRequest struct {
	RequestID   string `json:"requestId"`
	WorkspaceID string `json:"workspaceId,omitempty"`

	Target      string     `json:"target"`
	FullMethod  string     `json:"fullMethod"`
	Message     string     `json:"message"`
	Interactive bool       `json:"interactive,omitempty"`
	Metadata    []KeyValue `json:"metadata"`
	Auth        AuthConfig `json:"auth"`

	UseReflection    bool     `json:"useReflection"`
	ProtoFilePath    string   `json:"protoFilePath"`
	ProtoImportPaths []string `json:"protoImportPaths"`

	Specs    map[string]SpecSource `json:"specs,omitempty"`
	FileRoot string                `json:"-"`

	UseTLS                   bool              `json:"useTls"`
	EnableSSLVerification    bool              `json:"enableSSLVerification"`
	ServerName               string            `json:"serverName"`
	ClientCertPath           string            `json:"clientCertPath"`
	ClientKeyPath            string            `json:"clientKeyPath"`
	ClientKeyPassword        string            `json:"clientKeyPassword"`
	IncludeDefaultValues     bool              `json:"includeDefaultValues"`
	MaxResponseMessageSizeMb int               `json:"maxResponseMessageSizeMb"`
	TimeoutMs                int               `json:"timeoutMs"`
	PreRequestScript         string            `json:"preRequestScript"`
	TestScript               string            `json:"testScript"`
	Name                     string            `json:"name"`
	ScriptTimeoutMs          int               `json:"scriptTimeoutMs"`
	AllowSendRequest         bool              `json:"allowSendRequest"`
	SecretEnvironmentKeys    []string          `json:"secretEnvironmentKeys"`
	SecretEnvironmentValues  []string          `json:"secretEnvironmentValues"`
	CollectionVariables      map[string]string `json:"collectionVariables"`
	RequestVariables         map[string]string `json:"requestVariables,omitempty"`
	ScriptEnvironment        map[string]string `json:"scriptEnvironment,omitempty"`
	ScriptVariables          map[string]string `json:"scriptVariables,omitempty"`
	IterationData            map[string]string `json:"iterationData,omitempty"`
	Iteration                int               `json:"iteration,omitempty"`
	IterationCount           int               `json:"iterationCount,omitempty"`
}

type GrpcMessage struct {
	Index     int    `json:"index"`
	Direction string `json:"direction,omitempty"`
	Body      string `json:"body"`
	Size      int    `json:"size"`
	Timestamp int64  `json:"timestamp"`
}

type GrpcResponse struct {
	GrpcCode    string `json:"grpcCode"`
	GrpcMessage string `json:"grpcMessage"`
	Status      string `json:"status"`

	Headers    []KeyValue     `json:"headers"`
	Trailers   []KeyValue     `json:"trailers"`
	Messages   []GrpcMessage  `json:"messages"`
	Body       string         `json:"body"`
	Duration   int64          `json:"duration"`
	Size       int64          `json:"size"`
	Timestamp  int64          `json:"timestamp,omitempty"`
	Error      string         `json:"error,omitempty"`
	Skipped    bool           `json:"skipped,omitempty"`
	SkipReason string         `json:"skipReason,omitempty"`
	Method     GrpcMethodInfo `json:"method"`

	PreRequestResult ScriptResult `json:"preRequestResult"`
	TestResult       ScriptResult `json:"testResult"`

	CollectionVariableUpdates  map[string]string `json:"collectionVariableUpdates,omitempty"`
	CollectionVariablesRemoved []string          `json:"collectionVariablesRemoved,omitempty"`
	EnvironmentUpdates         map[string]string `json:"environmentUpdates,omitempty"`
	EnvironmentRemoved         []string          `json:"environmentRemoved,omitempty"`
	GlobalVariableUpdates      map[string]string `json:"globalVariableUpdates,omitempty"`
	GlobalVariablesRemoved     []string          `json:"globalVariablesRemoved,omitempty"`
}

type GrpcHeadersEvent struct {
	RequestID string         `json:"requestId"`
	Headers   []KeyValue     `json:"headers"`
	Method    GrpcMethodInfo `json:"method"`
	Duration  int64          `json:"duration"`
	Timestamp int64          `json:"timestamp"`
}

type GrpcMessageEvent struct {
	RequestID string      `json:"requestId"`
	Message   GrpcMessage `json:"message"`
	Size      int64       `json:"size"`
	Duration  int64       `json:"duration"`
	Timestamp int64       `json:"timestamp"`
}

type GrpcMessagesEvent struct {
	RequestID string        `json:"requestId"`
	Messages  []GrpcMessage `json:"messages"`
	Size      int64         `json:"size"`
	Duration  int64         `json:"duration"`
	Timestamp int64         `json:"timestamp"`
}

type GrpcTrailersEvent struct {
	RequestID   string     `json:"requestId"`
	GrpcCode    string     `json:"grpcCode"`
	GrpcMessage string     `json:"grpcMessage"`
	Status      string     `json:"status"`
	Trailers    []KeyValue `json:"trailers"`
	Error       string     `json:"error,omitempty"`
	Duration    int64      `json:"duration"`
	Timestamp   int64      `json:"timestamp"`
}

type GrpcDoneEvent struct {
	RequestID string       `json:"requestId"`
	Response  GrpcResponse `json:"response"`
	Timestamp int64        `json:"timestamp"`
}

type GrpcMethodInfo struct {
	FullName        string `json:"fullName"`
	Service         string `json:"service"`
	Name            string `json:"name"`
	RequestType     string `json:"requestType"`
	ResponseType    string `json:"responseType"`
	ExampleMessage  string `json:"exampleMessage"`
	ClientStreaming bool   `json:"clientStreaming"`
	ServerStreaming bool   `json:"serverStreaming"`
}

type GrpcStreamEvent struct {
	RequestID string         `json:"requestId"`
	Method    GrpcMethodInfo `json:"method"`
	Timestamp int64          `json:"timestamp"`
}

type GrpcStreamSendResult struct {
	OK       bool   `json:"ok"`
	Sent     int    `json:"sent"`
	Error    string `json:"error,omitempty"`
	Recorded bool   `json:"recorded,omitempty"`
}

type GrpcServiceDefinition struct {
	Source   string           `json:"source"`
	Services []string         `json:"services"`
	Methods  []GrpcMethodInfo `json:"methods"`
	Error    string           `json:"error,omitempty"`
}
