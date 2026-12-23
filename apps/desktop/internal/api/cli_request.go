package api

import (
	"encoding/json"
	"net/url"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

type cliKV struct {
	Description string `json:"description,omitempty"`
	Key         string `json:"key"`
	Value       string `json:"value"`
	Enabled     bool   `json:"enabled"`
	IsFile      bool   `json:"isFile"`
	FileName    string `json:"fileName"`
	Secret      bool   `json:"secret"`

	ContentType string         `json:"contentType"`
	SecretRef   map[string]any `json:"secretRef,omitempty"`
	bareQuery   bool
}

type cliAuth struct {
	Type        string `json:"type"`
	BearerToken string `json:"bearerToken"`
	BasicUser   string `json:"basicUser"`
	BasicPass   string `json:"basicPass"`
	APIKeyName  string `json:"apiKeyName"`
	APIKeyValue string `json:"apiKeyValue"`
	APIKeyIn    string `json:"apiKeyIn"`

	OAuth2ProfileID string `json:"oauth2ProfileId,omitempty"`
	profileTokens   map[string]cliOAuth2Token

	OAuth2GrantType           string `json:"oauth2GrantType"`
	OAuth2Token               string `json:"oauth2Token"`
	OAuth2TokenURL            string `json:"oauth2TokenURL"`
	OAuth2AuthURL             string `json:"oauth2AuthURL"`
	OAuth2RedirectURL         string `json:"oauth2RedirectURL"`
	OAuth2UsePKCE             bool   `json:"oauth2UsePKCE"`
	OAuth2DeviceAuthURL       string `json:"oauth2DeviceAuthURL"`
	OAuth2ClientID            string `json:"oauth2ClientID"`
	OAuth2Secret              string `json:"oauth2Secret"`
	OAuth2Scope               string `json:"oauth2Scope"`
	OAuth2Audience            string `json:"oauth2Audience"`
	OAuth2RefreshToken        string `json:"oauth2RefreshToken"`
	OAuth2Username            string `json:"oauth2Username"`
	OAuth2Password            string `json:"oauth2Password"`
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
	NatsSeed        string `json:"natsSeed"`
	NatsCredentials string `json:"natsCredentials"`
	JWTPayload      string `json:"jwtPayload"`
	JWTHeaders      string `json:"jwtHeaders"`
	JWTExpiresIn    string `json:"jwtExpiresIn"`
	JWTAddTo        string `json:"jwtAddTo"`
	JWTHeaderPrefix string `json:"jwtHeaderPrefix"`
	JWTQueryParam   string `json:"jwtQueryParam"`
}

type cliSettings struct {
	GrpcUseReflection            *bool  `json:"grpcUseReflection"`
	GrpcUseTLS                   *bool  `json:"grpcUseTls"`
	GrpcServerName               string `json:"grpcServerName"`
	GrpcIncludeDefaultValues     *bool  `json:"grpcIncludeDefaultValues"`
	GrpcMaxResponseMessageSizeMb int    `json:"grpcMaxResponseMessageSizeMb"`
	WSHandshakeTimeoutMs         int    `json:"wsHandshakeTimeoutMs"`
	WSReconnectAttempts          int    `json:"wsReconnectAttempts"`
	WSReconnectIntervalMs        int    `json:"wsReconnectIntervalMs"`
	WSMaxMessageSizeMb           int    `json:"wsMaxMessageSizeMb"`
	WSKeepAliveIntervalMs        int    `json:"wsKeepAliveIntervalMs"`
	SSEDisableReconnect          bool   `json:"sseDisableReconnect"`
	SSEReconnectIntervalMs       int    `json:"sseReconnectIntervalMs"`
	SIOClientVersion             string `json:"sioClientVersion"`
	SIOPath                      string `json:"sioPath"`
	SIONamespace                 string `json:"sioNamespace"`

	HTTPVersion               string `json:"httpVersion"`
	EnableSSLVerification     *bool  `json:"enableSSLVerification"`
	FollowRedirects           *bool  `json:"followRedirects"`
	FollowOriginalMethod      bool   `json:"followOriginalMethod"`
	FollowAuthorizationHeader bool   `json:"followAuthorizationHeader"`
	RemoveRefererHeader       bool   `json:"removeRefererHeader"`
	EncodeURLAutomatically    *bool  `json:"encodeUrlAutomatically"`
	DisableCookieJar          bool   `json:"disableCookieJar"`
	MaxRedirects              int    `json:"maxRedirects"`
	TimeoutMs                 *int   `json:"timeoutMs"`
	ScriptTimeoutMs           int    `json:"scriptTimeoutMs"`
	AllowSendRequest          bool   `json:"allowSendRequest"`
	CompressRequestBody       bool   `json:"compressRequestBody"`
	HostOverrides             string `json:"hostOverrides"`
	ProxyURL                  string `json:"proxyUrl"`
	ClientCertPath            string `json:"clientCertPath"`
	ClientKeyPath             string `json:"clientKeyPath"`
	ClientKeyPassword         string `json:"clientKeyPassword"`
	SchemaRegistryURL         string `json:"schemaRegistryUrl"`
	SchemaRegistryAuth        string `json:"schemaRegistryAuth"`
	SchemaRegistryUser        string `json:"schemaRegistryUser"`
	SchemaRegistryPassword    string `json:"schemaRegistryPassword"`
	BrowserEmulation          bool   `json:"browserEmulation"`
	BrowserOrigin             string `json:"browserOrigin"`
	BrowserWithCredentials    bool   `json:"browserWithCredentials"`
	BrowserEnforceCORS        bool   `json:"browserEnforceCORS"`
	BrowserEnforceCSP         bool   `json:"browserEnforceCSP"`
	BrowserCSP                string `json:"browserCSP"`
}

type cliExampleResponse struct {
	DurationMs    int     `json:"durationMs"`
	StatusCode    int     `json:"statusCode"`
	Status        string  `json:"status"`
	Headers       []cliKV `json:"headers"`
	Body          string  `json:"body"`
	BodyMediaType string  `json:"bodyMediaType"`
}

type cliExample struct {
	Snapshot struct {
		Method      string  `json:"method"`
		URL         string  `json:"url,omitempty"`
		Headers     []cliKV `json:"headers,omitempty"`
		Params      []cliKV `json:"params,omitempty"`
		BodyType    string  `json:"bodyType,omitempty"`
		BodyContent string  `json:"bodyContent,omitempty"`
	} `json:"snapshot"`
	Match struct {
		PathTemplate string            `json:"pathTemplate"`
		Query        map[string]string `json:"query"`
	} `json:"match"`
	ID       string             `json:"id"`
	Name     string             `json:"name"`
	Source   string             `json:"source"`
	Notes    string             `json:"notes"`
	Response cliExampleResponse `json:"response"`
}

type cliSavedRequest struct {
	Kafka                  *model.KafkaRequest `json:"kafka,omitempty"`
	specs                  map[string]model.SpecSource
	Nats                   *model.NatsRequest `json:"nats,omitempty"`
	Amqp                   *model.AmqpRequest `json:"amqp,omitempty"`
	Mqtt                   *model.MqttRequest `json:"mqtt,omitempty"`
	CollectionVariables    map[string]string  `json:"-"`
	CollectionSecretValues []string           `json:"-"`

	WorkspaceID          string   `json:"-"`
	OpenAPI              string   `json:"openapi"`
	GrpcMethod           string   `json:"grpcMethod"`
	GrpcMetadata         []cliKV  `json:"grpcMetadata"`
	GrpcUseReflection    *bool    `json:"grpcUseReflection"`
	GrpcProtoFilePath    string   `json:"grpcProtoFilePath"`
	GrpcProtoImportPaths []string `json:"grpcProtoImportPaths"`
	SIOEvents            []cliKV  `json:"sioEvents"`
	McpProtocolVersion   string   `json:"mcpProtocolVersion"`
	McpTransport         string   `json:"mcpTransport"`
	McpMethod            string   `json:"mcpMethod"`
	McpName              string   `json:"mcpName"`
	McpArguments         string   `json:"mcpArguments"`
	AiProvider           string   `json:"aiProvider"`
	AiModel              string   `json:"aiModel"`
	AiSystem             string   `json:"aiSystem"`
	AiPrompt             string   `json:"aiPrompt"`
	AiTemperature        string   `json:"aiTemperature"`
	AiTopP               string   `json:"aiTopP"`
	AiMaxTokens          string   `json:"aiMaxTokens"`
	AiMaxSteps           string   `json:"aiMaxSteps"`
	AiIdleTimeoutSec     string   `json:"aiIdleTimeoutSec"`
	AiThinking           string   `json:"aiThinking"`
	AiStream             *bool    `json:"aiStream"`
	AiToolRequestIds     []string `json:"aiToolRequestIds"`
	AiKurloTools         bool     `json:"aiKurloTools"`
	AiConnectionID       string   `json:"aiConnectionId"`

	ID                 string            `json:"id"`
	Name               string            `json:"name"`
	FilesystemName     string            `json:"filesystemName,omitempty"`
	RequestType        string            `json:"requestType"`
	CollectionID       string            `json:"collectionId"`
	Collection         string            `json:"collection"`
	NameAuto           bool              `json:"nameAuto,omitempty"`
	RequestNotes       string            `json:"requestNotes,omitempty"`
	FolderPath         []string          `json:"folderPath"`
	Method             string            `json:"method"`
	URL                string            `json:"url"`
	IsDraft            bool              `json:"isDraft"`
	Params             []cliKV           `json:"params"`
	PathParams         []cliKV           `json:"pathParams"`
	Vars               []cliKV           `json:"vars"`
	PostResponseVars   []cliKV           `json:"postResponseVars"`
	Headers            []cliKV           `json:"headers"`
	Auth               cliAuth           `json:"auth"`
	BodyType           string            `json:"bodyType"`
	RawBodyType        string            `json:"rawBodyType"`
	BodyContent        string            `json:"bodyContent"`
	BodyFilePath       string            `json:"bodyFilePath"`
	FormRows           []cliKV           `json:"formRows"`
	PreRequestScriptJs string            `json:"preRequestScriptJs"`
	TestScriptJs       string            `json:"testScriptJs"`
	Assertions         []model.Assertion `json:"assertions"`
	Settings           cliSettings       `json:"settings"`
	SettingsOverrides  map[string]bool   `json:"settingsOverrides"`
	Examples           []cliExample      `json:"examples"`
}

type cliCollectionDefaults struct {
	Variables          []cliKV     `json:"variables"`
	Headers            []cliKV     `json:"headers"`
	Auth               cliAuth     `json:"auth"`
	PreRequestScriptJs string      `json:"preRequestScriptJs"`
	TestScriptJs       string      `json:"testScriptJs"`
	Settings           cliSettings `json:"settings"`
}

type cliFolderDefaults struct {
	ID                 string   `json:"id"`
	Path               []string `json:"path"`
	Headers            []cliKV  `json:"headers"`
	Auth               cliAuth  `json:"auth"`
	PreRequestScriptJs string   `json:"preRequestScriptJs"`
	TestScriptJs       string   `json:"testScriptJs"`
}

type cliCollection struct {
	FolderPaths    [][]string            `json:"folderPaths,omitempty"`
	EnvironmentIDs []string              `json:"environmentIds,omitempty"`
	Description    string                `json:"description,omitempty"`
	FolderDefaults []cliFolderDefaults   `json:"folderDefaults"`
	WorkspaceID    string                `json:"workspaceId"`
	FilesystemName string                `json:"filesystemName"`
	LoadTests      []model.LoadTest      `json:"loadTests"`
	ID             string                `json:"id"`
	Name           string                `json:"name"`
	Defaults       cliCollectionDefaults `json:"defaults"`
	OpenAPI        *cliOpenAPISource     `json:"openapi"`
	oauth2Profiles map[string]cliAuth
}

type cliEnvironment struct {
	WorkspaceID string  `json:"workspaceId"`
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Protected   bool    `json:"protected"`
	Sandbox     bool    `json:"sandbox"`
	Color       string  `json:"color"`
	ParentID    string  `json:"parentId"`
	Parent      string  `json:"-"`
	Values      []cliKV `json:"values"`
	Sources     []any   `json:"secretSources,omitempty"`
}

func decodeMaps[T any](maps []map[string]any) ([]T, error) {
	out := make([]T, 0, len(maps))
	for _, m := range maps {
		raw, err := json.Marshal(m)
		if err != nil {
			return nil, err
		}
		var value T
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, err
		}
		out = append(out, value)
	}
	return out, nil
}

func boolOr(ptr *bool, fallback bool) bool {
	if ptr == nil {
		return fallback
	}
	return *ptr
}

func enabledRowValues(rows []cliKV) map[string]string {
	values := make(map[string]string)
	for _, row := range rows {
		if row.Enabled && strings.TrimSpace(row.Key) != "" {
			values[strings.TrimSpace(row.Key)] = row.Value
		}
	}
	return values
}

func cliRunnable(req cliSavedRequest) bool {
	switch strings.ToLower(strings.TrimSpace(req.RequestType)) {
	case "", "http", "graphql", "kafka", "nats", "amqp":
		if isGraphQLRequest(req) && graphqlOperationKind(req.BodyContent) == "subscription" {
			return false
		}
		return !req.IsDraft && !strings.EqualFold(strings.TrimSpace(req.Method), "SSE")
	default:
		return false
	}
}

func isGraphQLRequest(req cliSavedRequest) bool {
	return strings.EqualFold(req.RequestType, "graphql") || req.BodyType == "graphql"
}

const defaultCLIRequestTimeoutMs = 30000

func buildHTTPRequest(req cliSavedRequest, values map[string]string, secretValues []string, timeoutOverrideMs int) model.HttpRequest {
	graphql := isGraphQLRequest(req)

	method := strings.ToUpper(strings.TrimSpace(req.Method))
	if graphql || method == "" {
		if graphql {
			method = "POST"
		} else {
			method = "GET"
		}
	}

	savedParams := withoutMirroredURLParams(req.URL, req.Params)
	params := make([]model.KeyValue, 0, len(savedParams))
	for _, p := range savedParams {
		if p.Enabled && strings.TrimSpace(p.Key) != "" {
			params = append(params, model.KeyValue{Key: p.Key, Value: p.Value, Enabled: true})
		}
	}
	pathParams := make([]model.KeyValue, 0, len(req.PathParams))
	for _, p := range req.PathParams {
		if p.Enabled && strings.TrimSpace(p.Key) != "" {
			pathParams = append(pathParams, model.KeyValue{Key: strings.TrimSpace(p.Key), Value: p.Value, Enabled: true})
		}
	}
	headers := make([]model.KeyValue, 0, len(req.Headers))
	for _, h := range req.Headers {
		if h.Enabled && strings.TrimSpace(h.Key) != "" {
			headers = append(headers, model.KeyValue{Key: h.Key, Value: h.Value, Enabled: true})
		}
	}
	formData := make([]model.KeyValue, 0, len(req.FormRows))
	for _, f := range req.FormRows {
		if f.Enabled && strings.TrimSpace(f.Key) != "" {
			formData = append(formData, model.KeyValue{Key: f.Key, Value: f.Value, Enabled: true, IsFile: f.IsFile, FileName: f.FileName, ContentType: f.ContentType})
		}
	}

	bodyType := req.BodyType
	body := req.BodyContent
	if graphql {
		bodyType = "graphql"
	}

	token := req.Auth.BearerToken
	switch req.Auth.Type {
	case "oauth2":
		token = req.Auth.OAuth2Token
	case "jwt":
		token = ""
	}

	timeoutMs := defaultCLIRequestTimeoutMs
	if req.Settings.TimeoutMs != nil {
		timeoutMs = *req.Settings.TimeoutMs
	}
	if timeoutOverrideMs > 0 {
		timeoutMs = timeoutOverrideMs
	}

	var kafka *model.KafkaRequest
	if req.RequestType == "kafka" {
		kafka = req.Kafka
		if kafka == nil {
			kafka = &model.KafkaRequest{}
		}
		method = "KAFKA"
	}
	var broker *model.NatsRequest
	if req.RequestType == "nats" {
		broker = req.Nats
		if broker == nil {
			broker = &model.NatsRequest{}
		}
		method = "NATS"
	}
	var rabbit *model.AmqpRequest
	if req.RequestType == "amqp" {
		rabbit = req.Amqp
		if rabbit == nil {
			rabbit = &model.AmqpRequest{}
		}
		method = "AMQP"
	}
	var registry *model.SchemaRegistry
	if s := req.Settings; kafka != nil && strings.TrimSpace(s.SchemaRegistryURL) != "" {
		registry = &model.SchemaRegistry{URL: s.SchemaRegistryURL, Auth: s.SchemaRegistryAuth, User: s.SchemaRegistryUser, Password: s.SchemaRegistryPassword}
	}
	return model.HttpRequest{
		Kafka: kafka,
		Nats:  broker,
		Amqp:  rabbit,

		SchemaRegistry: registry,

		Specs: resolvedSpecSources(req.specs, values),

		RequestID:   req.ID,
		WorkspaceID: req.WorkspaceID,
		Method:      method,
		URL:         strings.TrimSpace(req.URL),
		Params:      params,
		PathParams:  pathParams,
		Headers:     headers,
		Auth: model.AuthConfig{
			Type:                      req.Auth.Type,
			Token:                     token,
			Username:                  req.Auth.BasicUser,
			Password:                  req.Auth.BasicPass,
			KeyName:                   req.Auth.APIKeyName,
			KeyValue:                  req.Auth.APIKeyValue,
			KeyIn:                     req.Auth.APIKeyIn,
			OAuth2ProfileID:           req.Auth.OAuth2ProfileID,
			OAuth2GrantType:           req.Auth.OAuth2GrantType,
			OAuth2TokenURL:            req.Auth.OAuth2TokenURL,
			OAuth2AuthURL:             req.Auth.OAuth2AuthURL,
			OAuth2RedirectURL:         req.Auth.OAuth2RedirectURL,
			OAuth2UsePKCE:             req.Auth.OAuth2UsePKCE,
			OAuth2DeviceAuthURL:       req.Auth.OAuth2DeviceAuthURL,
			OAuth2ClientID:            req.Auth.OAuth2ClientID,
			OAuth2Secret:              req.Auth.OAuth2Secret,
			OAuth2Scope:               req.Auth.OAuth2Scope,
			OAuth2Audience:            req.Auth.OAuth2Audience,
			OAuth2RefreshToken:        req.Auth.OAuth2RefreshToken,
			OAuth2Username:            req.Auth.OAuth2Username,
			OAuth2Password:            req.Auth.OAuth2Password,
			OAuth2ClientAuth:          req.Auth.OAuth2ClientAuth,
			OAuth2AssertionAlgorithm:  req.Auth.OAuth2AssertionAlgorithm,
			OAuth2AssertionPrivateKey: req.Auth.OAuth2AssertionPrivateKey,
			OAuth2AssertionKeyID:      req.Auth.OAuth2AssertionKeyID,
			OAuth2AssertionAudience:   req.Auth.OAuth2AssertionAudience,
			AWSAccessKey:              req.Auth.AWSAccessKey,
			AWSSecretKey:              req.Auth.AWSSecretKey,
			AWSSessionToken:           req.Auth.AWSSessionToken,
			AWSRegion:                 req.Auth.AWSRegion,
			AWSService:                req.Auth.AWSService,
			OAuth1ConsumerKey:         req.Auth.OAuth1ConsumerKey,
			OAuth1ConsumerSecret:      req.Auth.OAuth1ConsumerSecret,
			OAuth1Token:               req.Auth.OAuth1Token,
			OAuth1TokenSecret:         req.Auth.OAuth1TokenSecret,
			OAuth1SignatureMethod:     req.Auth.OAuth1SignatureMethod,
			OAuth1PrivateKey:          req.Auth.OAuth1PrivateKey,
			OAuth1Realm:               req.Auth.OAuth1Realm,
			OAuth1Callback:            req.Auth.OAuth1Callback,
			OAuth1Verifier:            req.Auth.OAuth1Verifier,
			OAuth1Timestamp:           req.Auth.OAuth1Timestamp,
			OAuth1Nonce:               req.Auth.OAuth1Nonce,
			OAuth1Version:             req.Auth.OAuth1Version,
			OAuth1AddTo:               req.Auth.OAuth1AddTo,
			OAuth1IncludeBodyHash:     req.Auth.OAuth1IncludeBodyHash,
			OAuth1AddEmptyParams:      req.Auth.OAuth1AddEmptyParams,
			JWTAlgorithm:              req.Auth.JWTAlgorithm,
			JWTSecret:                 req.Auth.JWTSecret,
			JWTSecretBase64:           req.Auth.JWTSecretBase64,
			JWTPrivateKey:             req.Auth.JWTPrivateKey,
			NatsSeed:                  req.Auth.NatsSeed,
			NatsCredentials:           req.Auth.NatsCredentials,
			JWTPayload:                req.Auth.JWTPayload,
			JWTHeaders:                req.Auth.JWTHeaders,
			JWTExpiresIn:              req.Auth.JWTExpiresIn,
			JWTAddTo:                  req.Auth.JWTAddTo,
			JWTHeaderPrefix:           req.Auth.JWTHeaderPrefix,
			JWTQueryParam:             req.Auth.JWTQueryParam,
		},
		BodyType:                  bodyType,
		Body:                      body,
		BodyFilePath:              req.BodyFilePath,
		FormData:                  formData,
		PreRequestScript:          req.PreRequestScriptJs,
		TestScript:                req.TestScriptJs,
		Assertions:                req.Assertions,
		FollowRedirects:           boolOr(req.Settings.FollowRedirects, true),
		TimeoutMs:                 timeoutMs,
		HTTPVersion:               defaultString(req.Settings.HTTPVersion, "auto"),
		EnableSSLVerification:     boolOr(req.Settings.EnableSSLVerification, true),
		FollowOriginalMethod:      req.Settings.FollowOriginalMethod,
		FollowAuthorizationHeader: req.Settings.FollowAuthorizationHeader,
		RemoveRefererHeader:       req.Settings.RemoveRefererHeader,
		EncodeURLAutomatically:    boolOr(req.Settings.EncodeURLAutomatically, true),
		DisableCookieJar:          req.Settings.DisableCookieJar,
		MaxRedirects:              req.Settings.MaxRedirects,
		CompressRequestBody:       req.Settings.CompressRequestBody,
		HostOverrides:             req.Settings.HostOverrides,
		ProxyURL:                  req.Settings.ProxyURL,
		ClientCertPath:            req.Settings.ClientCertPath,
		ClientKeyPath:             req.Settings.ClientKeyPath,
		ClientKeyPassword:         req.Settings.ClientKeyPassword,
		BrowserEmulation:          req.Settings.BrowserEmulation,
		BrowserOrigin:             strings.TrimSpace(req.Settings.BrowserOrigin),
		BrowserWithCredentials:    req.Settings.BrowserWithCredentials,
		BrowserEnforceCORS:        req.Settings.BrowserEnforceCORS,
		BrowserEnforceCSP:         req.Settings.BrowserEnforceCSP,
		BrowserCSP:                req.Settings.BrowserCSP,
		SecretEnvironmentValues:   cliRequestSecretValues(req, values, secretValues),
		ResolveTemplates:          true,
		TemplateValues:            values,
		CollectionVariables:       req.CollectionVariables,
		RequestVariables:          cliRequestVariablesForSend(req.Vars, values),
		PostResponseVars:          cliPostResponseVars(req.PostResponseVars),
	}
}

func withoutMirroredURLParams(rawURL string, rows []cliKV) []cliKV {
	if len(rows) == 0 {
		return rows
	}
	query := rawQueryFromURL(rawURL)
	pairs := parseRawQuery(query)
	if len(pairs) == 0 {
		return rows
	}
	matched := make([]bool, len(rows))
	usedPairs := make([]bool, len(pairs))
	for _, exact := range []bool{true, false} {
		for pairIndex, pair := range pairs {
			if usedPairs[pairIndex] {
				continue
			}
			for i, row := range rows {
				if matched[i] || !row.Enabled || strings.TrimSpace(row.Key) == "" {
					continue
				}
				key, value := pair.key, pair.value
				if !pair.hasValue {
					value = ""
				}
				if !exact {
					key = unescapeQueryComponent(key)
					value = unescapeQueryComponent(value)
				}
				if key == row.Key && value == row.Value {
					matched[i] = true
					usedPairs[pairIndex] = true
					break
				}
			}
		}
	}
	filtered := make([]cliKV, 0, len(rows))
	for i, row := range rows {
		if !matched[i] {
			filtered = append(filtered, row)
		}
	}
	return filtered
}

func unescapeQueryComponent(raw string) string {
	decoded, err := url.QueryUnescape(raw)
	if err != nil {
		return raw
	}
	return decoded
}

func defaultString(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return value
}
