package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/url"
	"regexp"
	"sort"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/script"
)

var templatePattern = regexp.MustCompile(`\{\{([^{}]*)\}\}`)

const templateResolutionDepth = 20

func resolveTemplateValue(value string, values map[string]string) string {
	if !strings.Contains(value, "{{") {
		return value
	}
	resolved := substituteTemplates(value, values)
	for depth := 1; depth < templateResolutionDepth && strings.Contains(resolved, "{{"); depth++ {
		next := substituteTemplates(resolved, values)
		if next == resolved {
			break
		}
		resolved = next
	}
	return resolved
}

func substituteTemplates(value string, values map[string]string) string {
	return templatePattern.ReplaceAllStringFunc(value, func(match string) string {
		raw := strings.TrimSpace(match[2 : len(match)-2])
		if replacement, ok := values[raw]; ok && raw != "" {
			return replacement
		}
		key := model.TemplateVariableKey(raw)
		if key == "" {
			return match
		}
		if replacement, ok := values[key]; ok {
			return replacement
		}
		if replacement, ok := promptVariableValue(key, values); ok {
			return replacement
		}
		if replacement, ok := resolveDynamicCLIVariable(key); ok {
			return replacement
		}
		return match
	})
}

func resolveTemplateRows(rows []model.KeyValue, values map[string]string) []model.KeyValue {
	if rows == nil {
		return nil
	}
	out := make([]model.KeyValue, len(rows))
	for i, row := range rows {
		row.Key = resolveTemplateValue(row.Key, values)
		row.Value = resolveTemplateValue(row.Value, values)
		out[i] = row
	}
	return out
}

func resolveAuthTemplates(cfg model.AuthConfig, values map[string]string) model.AuthConfig {
	resolve := func(value string) string { return resolveTemplateValue(value, values) }
	cfg.Token = resolve(cfg.Token)
	cfg.Username = resolve(cfg.Username)
	cfg.Password = resolve(cfg.Password)
	cfg.KeyName = resolve(cfg.KeyName)
	cfg.KeyValue = resolve(cfg.KeyValue)
	cfg.OAuth2TokenURL = resolve(cfg.OAuth2TokenURL)
	cfg.OAuth2AuthURL = resolve(cfg.OAuth2AuthURL)
	cfg.OAuth2DeviceAuthURL = resolve(cfg.OAuth2DeviceAuthURL)
	cfg.OAuth2RedirectURL = resolve(cfg.OAuth2RedirectURL)
	cfg.OAuth2ClientID = resolve(cfg.OAuth2ClientID)
	cfg.OAuth2Secret = resolve(cfg.OAuth2Secret)
	cfg.OAuth2Scope = resolve(cfg.OAuth2Scope)
	cfg.OAuth2Audience = resolve(cfg.OAuth2Audience)
	cfg.OAuth2RefreshToken = resolve(cfg.OAuth2RefreshToken)
	cfg.OAuth2Username = resolve(cfg.OAuth2Username)
	cfg.OAuth2Password = resolve(cfg.OAuth2Password)
	cfg.OAuth2AssertionPrivateKey = resolve(cfg.OAuth2AssertionPrivateKey)
	cfg.OAuth2AssertionKeyID = resolve(cfg.OAuth2AssertionKeyID)
	cfg.OAuth2AssertionAudience = resolve(cfg.OAuth2AssertionAudience)
	cfg.AWSAccessKey = resolve(cfg.AWSAccessKey)
	cfg.AWSSecretKey = resolve(cfg.AWSSecretKey)
	cfg.AWSSessionToken = resolve(cfg.AWSSessionToken)
	cfg.AWSRegion = resolve(cfg.AWSRegion)
	cfg.AWSService = resolve(cfg.AWSService)
	cfg.OAuth1ConsumerKey = resolve(cfg.OAuth1ConsumerKey)
	cfg.OAuth1ConsumerSecret = resolve(cfg.OAuth1ConsumerSecret)
	cfg.OAuth1Token = resolve(cfg.OAuth1Token)
	cfg.OAuth1TokenSecret = resolve(cfg.OAuth1TokenSecret)
	cfg.OAuth1PrivateKey = resolve(cfg.OAuth1PrivateKey)
	cfg.OAuth1Realm = resolve(cfg.OAuth1Realm)
	cfg.OAuth1Callback = resolve(cfg.OAuth1Callback)
	cfg.OAuth1Verifier = resolve(cfg.OAuth1Verifier)
	cfg.OAuth1Timestamp = resolve(cfg.OAuth1Timestamp)
	cfg.OAuth1Nonce = resolve(cfg.OAuth1Nonce)
	cfg.OAuth1Version = resolve(cfg.OAuth1Version)
	cfg.JWTSecret = resolve(cfg.JWTSecret)
	cfg.JWTPrivateKey = resolve(cfg.JWTPrivateKey)
	cfg.JWTPayload = resolve(cfg.JWTPayload)
	cfg.JWTHeaders = resolve(cfg.JWTHeaders)
	cfg.JWTExpiresIn = resolve(cfg.JWTExpiresIn)
	cfg.JWTHeaderPrefix = resolve(cfg.JWTHeaderPrefix)
	cfg.JWTQueryParam = resolve(cfg.JWTQueryParam)
	cfg.NatsSeed = resolve(cfg.NatsSeed)
	cfg.NatsCredentials = resolve(cfg.NatsCredentials)
	return cfg
}

func resolveHTTPRequestTemplates(req model.HttpRequest, values map[string]string) (model.HttpRequest, error) {
	resolve := func(value string) string { return resolveTemplateValue(value, values) }
	out := req
	out.URL = resolveTemplateURL(req.URL, values)
	if req.Kafka != nil {
		k := *req.Kafka
		k.Topic, k.Key, k.Partition = resolve(k.Topic), resolve(k.Key), resolve(k.Partition)
		k.SchemaPath, k.Timestamp = resolve(k.SchemaPath), resolve(k.Timestamp)
		k.KeySchemaPath = resolve(k.KeySchemaPath)
		k.SchemaSubject, k.SchemaVersion, k.SchemaMessage = resolve(k.SchemaSubject), resolve(k.SchemaVersion), resolve(k.SchemaMessage)
		k.KeySchemaSubject, k.KeySchemaVersion, k.KeySchemaMessage = resolve(k.KeySchemaSubject), resolve(k.KeySchemaVersion), resolve(k.KeySchemaMessage)
		k.StartValue, k.StopValue, k.StopField = resolve(k.StartValue), resolve(k.StopValue), resolve(k.StopField)
		k.Topics = append([]model.KafkaTopic(nil), k.Topics...)
		for i, t := range k.Topics {
			k.Topics[i] = model.KafkaTopic{SchemaPath: resolve(t.SchemaPath), Name: resolve(t.Name), Partitions: resolve(t.Partitions), StartOffset: resolve(t.StartOffset), EndOffset: resolve(t.EndOffset), SchemaMessage: resolve(t.SchemaMessage), KeySchemaPath: resolve(t.KeySchemaPath), KeySchemaMessage: resolve(t.KeySchemaMessage)}
		}
		out.Kafka = &k
	}
	if req.Nats != nil {
		n := *req.Nats
		for _, field := range []*string{&n.Subject, &n.ReplyWaitMs, &n.MessageID, &n.QueueGroup, &n.Stream, &n.StartValue, &n.StopValue, &n.StopField, &n.InboxPrefix, &n.SchemaPath, &n.SchemaMessage, &n.ReplyMessage} {
			*field = resolve(*field)
		}
		n.Subjects = make([]string, len(req.Nats.Subjects))
		for i, subject := range req.Nats.Subjects {
			n.Subjects[i] = resolve(subject)
		}
		out.Nats = &n
	}
	if req.Amqp != nil {
		a := *req.Amqp
		for _, field := range []*string{&a.Exchange, &a.RoutingKey, &a.ContentType, &a.MessageID, &a.CorrelationID, &a.MessageType, &a.Expiration, &a.Priority, &a.AppID, &a.Queue, &a.StopValue, &a.StopField, &a.QueuePrefix} {
			*field = resolve(*field)
		}
		a.BindingKeys = make([]string, len(req.Amqp.BindingKeys))
		for i, key := range req.Amqp.BindingKeys {
			a.BindingKeys[i] = resolve(key)
		}
		out.Amqp = &a
	}
	if req.SchemaRegistry != nil {
		r := *req.SchemaRegistry
		r.URL, r.User, r.Password = resolve(r.URL), resolve(r.User), resolve(r.Password)
		out.SchemaRegistry = &r
	}
	out.Params = resolveTemplateRows(req.Params, values)
	out.PathParams = resolveTemplateRows(req.PathParams, values)
	out.Headers = resolveTemplateRows(req.Headers, values)
	out.FormData = resolveTemplateRows(req.FormData, values)
	if req.Assertions != nil {
		out.Assertions = make([]model.Assertion, len(req.Assertions))
		for i, assertion := range req.Assertions {
			assertion.Target = resolve(assertion.Target)
			assertion.Value = resolve(assertion.Value)
			out.Assertions[i] = assertion
		}
	}
	out.Auth = resolveAuthTemplates(req.Auth, values)
	out.BodyFilePath = resolve(req.BodyFilePath)
	out.ProxyURL = resolve(req.ProxyURL)
	out.HostOverrides = resolve(req.HostOverrides)
	out.ClientCertPath = resolve(req.ClientCertPath)
	out.ClientKeyPath = resolve(req.ClientKeyPath)
	out.ClientKeyPassword = resolve(req.ClientKeyPassword)
	if req.GraphQL != nil {
		body, err := buildGraphQLRequestBody(model.GraphQLPayload{
			Query:         resolve(req.GraphQL.Query),
			Variables:     resolve(req.GraphQL.Variables),
			OperationName: resolve(req.GraphQL.OperationName),
		})
		if err != nil {
			return req, err
		}
		out.Body = body
		out.BodyType = "graphql"
	} else {
		out.Body = resolve(req.Body)
		if _, raw := rawBodyContentTypes[out.BodyType]; req.Kafka == nil && req.Nats == nil && req.Amqp == nil && raw && strings.TrimSpace(out.Body) == "" {
			out.BodyType = "none"
			out.Body = ""
		}
	}
	out.GraphQL = nil
	out.ResolveTemplates = false
	out.TemplateValues = nil
	return out, nil
}

func resolveTemplateURL(rawURL string, values map[string]string) string {
	queryStart, queryEnd := rawURLQueryBounds(rawURL)
	if queryStart < 0 {
		return resolveTemplateValue(rawURL, values)
	}
	prefix := resolveTemplateValue(rawURL[:queryStart], values)
	query := templatePattern.ReplaceAllStringFunc(rawURL[queryStart+1:queryEnd], func(match string) string {
		resolved := resolveTemplateValue(match, values)
		if resolved == match {
			return match
		}
		return url.QueryEscape(resolved)
	})
	return prefix + "?" + query + resolveTemplateValue(rawURL[queryEnd:], values)
}

func buildGraphQLRequestBody(payload model.GraphQLPayload) (string, error) {
	query := strings.TrimSpace(payload.Query)
	if query == "" {
		return "", errors.New("GraphQL query is empty")
	}
	variables := json.RawMessage(`{}`)
	if source := strings.TrimSpace(payload.Variables); source != "" {
		if !strings.HasPrefix(source, "{") || !json.Valid([]byte(source)) {
			return "", errors.New("GraphQL variables must be a JSON object")
		}
		var compact bytes.Buffer
		if err := json.Compact(&compact, []byte(source)); err != nil {
			return "", errors.New("GraphQL variables must be a JSON object")
		}
		variables = compact.Bytes()
	}
	body := struct {
		Query         string          `json:"query"`
		Variables     json.RawMessage `json:"variables"`
		OperationName string          `json:"operationName,omitempty"`
	}{Query: query, Variables: variables, OperationName: strings.TrimSpace(payload.OperationName)}
	var out bytes.Buffer
	encoder := json.NewEncoder(&out)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(body); err != nil {
		return "", err
	}
	return strings.TrimSuffix(out.String(), "\n"), nil
}

func scriptVariableChanges(scope *scriptStateScope, collectionBefore map[string]string) []string {
	changed := map[string]struct{}{}
	collect := func(before, after map[string]string) {
		for key, value := range after {
			if previous, ok := before[key]; !ok || previous != value {
				changed[key] = struct{}{}
			}
		}
		for key := range before {
			if _, ok := after[key]; !ok {
				changed[key] = struct{}{}
			}
		}
	}
	collect(scope.beforeVars, scope.ctx.Variables)
	collect(scope.beforeEnv, scope.ctx.Environment)
	collect(collectionBefore, scope.ctx.CollectionVariables)
	keys := make([]string, 0, len(changed))
	for key := range changed {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func overlayScriptVariables(values map[string]string, ctx *script.Context, keys []string) map[string]string {
	next := make(map[string]string, len(values)+len(keys))
	for key, value := range values {
		next[key] = value
	}
	for _, key := range keys {
		if value, ok := ctx.ResolveVariable(key); ok {
			next[key] = value
		} else {
			delete(next, key)
		}
	}
	return next
}

func revealedSecretValues(keys []string, secretKeys []string, values map[string]string) []string {
	if len(secretKeys) == 0 {
		return nil
	}
	secret := make(map[string]struct{}, len(secretKeys))
	for _, key := range secretKeys {
		secret[key] = struct{}{}
	}
	var out []string
	for _, key := range keys {
		if _, ok := secret[key]; !ok {
			continue
		}
		if value := values[key]; value != "" {
			out = append(out, value)
		}
	}
	return out
}
