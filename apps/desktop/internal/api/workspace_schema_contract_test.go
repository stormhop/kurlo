package api

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"gopkg.in/yaml.v3"
)

func workspaceSchemaPathForTest(t *testing.T) string {
	t.Helper()
	path, err := filepath.Abs(filepath.Join("..", "..", "..", "..", "schemas", "kurlo-workspace-yaml-v1.schema.json"))
	if err != nil {
		t.Fatal(err)
	}
	return path
}

func compileWorkspaceSchemaForTest(t *testing.T) *jsonschema.Schema {
	t.Helper()
	data, err := os.ReadFile(workspaceSchemaPathForTest(t))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(data, workspaceFileContract) {
		t.Fatal("the embedded workspace schema differs from the public contract")
	}
	published, err := os.ReadFile(filepath.Join("..", "..", "..", "web", "public", "schemas", filepath.Base(workspaceSchemaPathForTest(t))))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(data, published) {
		t.Fatal("the website workspace schema differs from the public contract")
	}
	document, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("schema is not JSON: %v", err)
	}
	compiler := jsonschema.NewCompiler()
	compiler.DefaultDraft(jsonschema.Draft7)
	if err := compiler.AddResource("kurlo.schema.json", document); err != nil {
		t.Fatal(err)
	}
	schema, err := compiler.Compile("kurlo.schema.json")
	if err != nil {
		t.Fatalf("schema does not compile: %v", err)
	}
	return schema
}

func TestPassworkWorkspaceSchemaContract(t *testing.T) {
	t.Parallel()
	schema := compileWorkspaceSchemaForTest(t)
	check := func(t *testing.T, providers []any, valid bool) {
		t.Helper()
		doc := map[string]any{"version": 1, "workspace": map[string]any{"id": "ws"}}
		if providers != nil {
			doc["secretProviders"] = providers
		}
		if err := schema.Validate(doc); (err == nil) != valid {
			t.Fatalf("valid = %v, validation error = %v", valid, err)
		}
	}
	check(t, nil, true)
	legacy := []any{
		map[string]any{"id": "local", "type": "env"},
		map[string]any{"id": "cmd", "type": "command", "command": []any{"helper", "{path}"}},
		map[string]any{"id": "v", "type": "vault", "address": "https://v.test", "skipTlsVerify": true, "auth": map[string]any{"method": "approle", "roleId": "team"}},
	}
	check(t, legacy, true)
	for _, method := range []string{"token", "token-master-key"} {
		provider := passworkConfig("https://vault.example.test", method)
		provider["name"], provider["cacheTtl"], provider["timeout"] = "Payments", "5m", "10s"
		check(t, append(legacy, provider), true)
	}
	for _, key := range []string{"address", "auth"} {
		provider := passworkConfig("https://vault.example.test", "token")
		delete(provider, key)
		check(t, []any{provider}, false)
	}
	for name, extra := range map[string]any{
		"command": "helper", "token": "private", "masterKey": "private", "skipTlsVerify": false, "profile": "dev", "unknown": "value",
	} {
		t.Run(name, func(t *testing.T) {
			provider := passworkConfig("https://vault.example.test", "token")
			provider[name] = extra
			check(t, []any{provider}, false)
		})
	}
	for _, auth := range []map[string]any{{}, {"method": "oidc"}, {"method": "token", "role": "team"}, {"method": "token-master-key", "masterKey": "private"}} {
		provider := passworkConfig("https://vault.example.test", "token")
		provider["auth"] = auth
		check(t, []any{provider}, false)
	}
	for _, kind := range []string{"vault", "command", "env", "keepassxc", "bitwarden", "1password"} {
		provider := passworkConfig("https://vault.example.test", "token-master-key")
		provider["type"] = kind
		check(t, []any{provider}, false)
	}
}

func richWorkspacePayloadForTest(t *testing.T) string {
	t.Helper()
	store, err := decodeJSONMap(kurloSaveFlowPayload("https://api.example.test/users", "token-a", []string{"req-main"}, "session"))
	if err != nil {
		t.Fatal(err)
	}
	base := mapSlice(store["requests"])[0]
	row := func(id int, key, value string) map[string]any {
		return map[string]any{"id": id, "enabled": true, "key": key, "value": value, "description": "note"}
	}
	variant := func(id, requestType, method string, changes map[string]any) map[string]any {
		request := cloneMap(base)
		request["id"], request["name"], request["filesystemName"] = id, id, id
		request["requestType"], request["method"] = requestType, method
		request["folderPath"] = []any{}
		for key, value := range changes {
			request[key] = value
		}
		return request
	}
	auth := func(fields map[string]any) map[string]any {
		value := cloneMap(nestedMap(base, "auth"))
		for key, field := range fields {
			value[key] = field
		}
		return value
	}
	var examples []any
	if err := json.Unmarshal([]byte(createdExample), &examples); err != nil {
		t.Fatal(err)
	}
	requests := []any{
		base,
		variant("post-json", "http", "POST", map[string]any{
			"params": []any{row(1, "page", "2")}, "headers": []any{row(2, "X-Trace", "on")},
			"bodyType": "json", "bodyContent": "{\n  \"a\": 1\n}", "requestTab": "examples",
			"auth":              auth(map[string]any{"type": "basic", "basicUser": "u", "basicPass": "p"}),
			"settings":          map[string]any{"timeoutMs": 5000, "followRedirects": false, "httpVersion": "2"},
			"settingsOverrides": map[string]any{"timeoutMs": true},
			"preRequestScript":  "pm.environment.set('a', 1)", "testScript": "pm.test('ok', () => {})",
			"examples": examples,
		}),
		variant("form", "http", "PUT", map[string]any{"bodyType": "urlencoded", "formRows": []any{row(3, "a", "b")}, "auth": auth(map[string]any{"type": "apikey", "apiKeyName": "k", "apiKeyValue": "v", "apiKeyIn": "query"})}),
		variant("oauth", "http", "DELETE", map[string]any{"auth": auth(map[string]any{"type": "oauth2", "oauth2GrantType": "password", "oauth2TokenURL": "https://id.example.test/token", "oauth2ClientID": "c"})}),
		variant("aws", "http", "PATCH", map[string]any{"auth": auth(map[string]any{"type": "aws", "awsAccessKey": "AKIA", "awsSecretKey": "s", "awsRegion": "eu-west-1", "awsService": "s3"})}),
		variant("digest", "http", "HEAD", map[string]any{"auth": auth(map[string]any{"type": "digest", "basicUser": "u", "basicPass": "p"})}),
		variant("inherit", "http", "OPTIONS", map[string]any{"auth": auth(map[string]any{"type": "inherit"})}),
		variant("stream", "http", "SSE", nil),
		variant("graph", "graphql", "POST", map[string]any{"bodyType": "graphql", "bodyContent": "query { me { id } }", "requestTab": "query"}),
		variant("socket", "ws", "GET", map[string]any{"url": "wss://ws.example.test", "requestTab": "body"}),
		variant("sio", "socketio", "GET", map[string]any{"url": "https://sio.example.test", "sioEventName": "ping", "sioAck": true, "sioEvents": []any{row(4, "pong", "")}, "sioArgs": []any{map[string]any{"id": "1", "content": "{}", "bodyType": "json", "encoding": "base64"}}}),
		variant("rpc", "grpc", "POST", map[string]any{"url": "grpc.example.test:443", "grpcMethod": "pkg.Service/Call", "grpcMetadata": []any{row(5, "x-id", "1")}, "requestTab": "service"}),
		variant("tools", "mcp", "POST", map[string]any{"url": "https://mcp.example.test", "mcpMethod": "tools/call", "mcpName": "search", "mcpArguments": "{}"}),
		variant("local-tools", "mcp", "POST", map[string]any{"url": "", "mcpTransport": "stdio", "mcpCommand": "npx -y @modelcontextprotocol/server-everything", "mcpEnv": []any{row(10, "DEBUG", "1")}, "mcpMethod": "tools/list"}),
	}
	for _, provider := range []string{"kurlo", "custom-provider"} {
		requests = append(requests, variant("ai-"+provider, "ai", "POST", map[string]any{"aiProvider": provider}))
	}
	store["requests"] = requests
	collection := mapSlice(store["collections"])[0]
	collection["folderPaths"] = []any{[]any{"Auth"}}
	collection["defaults"] = map[string]any{
		"headers":          []any{row(6, "X-Team", "api")},
		"variables":        []any{row(7, "base", "https://api.example.test")},
		"auth":             auth(map[string]any{"type": "bearer", "bearerToken": "{{token}}"}),
		"settings":         map[string]any{"timeoutMs": 10000},
		"preRequestScript": "console.log(1)",
	}
	var loadTest map[string]any
	if err := json.Unmarshal([]byte(checkoutLoadTest), &loadTest); err != nil {
		t.Fatal(err)
	}
	collection["loadTests"] = []any{loadTest}
	environment := mapSlice(store["environments"])[0]
	environment["values"] = []any{row(8, "host", "localhost"), map[string]any{"id": 9, "enabled": true, "key": "token", "value": "secret", "secret": true}}
	payload, err := json.Marshal(store)
	if err != nil {
		t.Fatal(err)
	}
	return string(payload)
}

func TestEveryFileKurloWritesMatchesThePublishedSchema(t *testing.T) {
	t.Parallel()
	schema := compileWorkspaceSchemaForTest(t)
	dir := t.TempDir()
	root := filepath.Join(dir, "workspace")
	if err := saveKurloStorePayload(filepath.Join(dir, "requests.json"), root, richWorkspacePayloadForTest(t)); err != nil {
		t.Fatal(err)
	}
	checked := map[string]int{}
	err := filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err != nil || entry.IsDir() || filepath.Ext(path) != fileStoreYAMLExt {
			return err
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		var document any
		if err := yaml.Unmarshal(data, &document); err != nil {
			return err
		}
		asJSON, err := json.Marshal(document)
		if err != nil {
			return err
		}
		instance, err := jsonschema.UnmarshalJSON(bytes.NewReader(asJSON))
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		if err := schema.Validate(instance); err != nil {
			t.Errorf("%s does not match the schema:\n%v\n%s", rel, err, data)
		}
		section := workspaceYAMLSection(rel)
		if section == "" {
			section = "root"
		}
		checked[section]++
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, kind := range []string{"root", "workspace", "collection", "request", "environment", "example", "loadTest"} {
		if checked[kind] == 0 {
			t.Errorf("no %s file was checked: %v", kind, checked)
		}
	}
}

func TestSchemaEnumsMatchTheAppTypes(t *testing.T) {
	data, err := os.ReadFile(workspaceSchemaPathForTest(t))
	if err != nil {
		t.Fatal(err)
	}
	var schema map[string]any
	if err := json.Unmarshal(data, &schema); err != nil {
		t.Fatal(err)
	}
	models, err := os.ReadFile(filepath.Join("..", "..", "frontend", "src", "lib", "types", "models.ts"))
	if err != nil {
		t.Fatal(err)
	}
	union := func(name string) []string {
		match := regexp.MustCompile(`export type ` + name + ` = ([^;]+);`).FindSubmatch(models)
		if match == nil {
			t.Fatalf("type %s not found in models.ts", name)
		}
		var values []string
		for _, literal := range regexp.MustCompile(`'([^']*)'`).FindAllSubmatch(match[1], -1) {
			values = append(values, string(literal[1]))
		}
		sort.Strings(values)
		return values
	}
	enum := func(definition, property string) []string {
		node := nestedMap(nestedMap(nestedMap(schema, "definitions"), definition), "properties")
		var values []string
		choices, _ := nestedMap(node, property)["enum"].([]any)
		for _, option := range mapSlice(nestedMap(node, property)["anyOf"]) {
			listed, _ := option["enum"].([]any)
			choices = append(choices, listed...)
		}
		for _, value := range choices {
			values = append(values, value.(string))
		}
		sort.Strings(values)
		return values
	}
	for _, pair := range []struct{ typeName, definition, property string }{
		{"RequestType", "request", "requestType"},
		{"Method", "request", "method"},
		{"RequestTab", "request", "requestTab"},
		{"BodyType", "request", "bodyType"},
		{"RawBodyType", "request", "rawBodyType"},
		{"RawBodyType", "bodyVariant", "rawBodyType"},
		{"AuthType", "auth", "type"},
		{"OAuth2GrantType", "auth", "oauth2GrantType"},
		{"HttpVersion", "requestSettings", "httpVersion"},
		{"SocketIOClientVersion", "requestSettings", "sioClientVersion"},
	} {
		if got, want := enum(pair.definition, pair.property), union(pair.typeName); strings.Join(got, ",") != strings.Join(want, ",") {
			t.Errorf("schema %s.%s = %v, but %s in models.ts = %v", pair.definition, pair.property, got, pair.typeName, want)
		}
	}
	secretsConfig, err := os.ReadFile(filepath.Join("..", "secrets", "config.go"))
	if err != nil {
		t.Fatal(err)
	}
	var providerTypes []string
	for _, match := range regexp.MustCompile(`(?m)^\s*Type[A-Za-z0-9]+\s*=\s*"([^"]+)"`).FindAllSubmatch(secretsConfig, -1) {
		providerTypes = append(providerTypes, string(match[1]))
	}
	sort.Strings(providerTypes)
	if got := enum("secretProvider", "type"); len(providerTypes) == 0 || strings.Join(got, ",") != strings.Join(providerTypes, ",") {
		t.Errorf("schema secretProvider.type = %v, but the secrets package supports %v", got, providerTypes)
	}
}

func TestBodyVariantContract(t *testing.T) {
	others := []map[string]any{{"name": "Two"}, {"name": "Three"}, {"name": "Four"}, {"name": "Five"}}
	for _, tc := range []struct {
		name   string
		fields map[string]any
		valid  bool
	}{
		{"unnamed legacy body", map[string]any{"bodyType": "text"}, true},
		{"active only", map[string]any{"activeBodyVariant": "One"}, true},
		{"five bodies", map[string]any{"activeBodyVariant": "One", "bodyVariants": others}, true},
		{"six bodies", map[string]any{"activeBodyVariant": "One", "bodyVariants": append(others, map[string]any{"name": "Six"})}, false},
		{"missing active name", map[string]any{"bodyVariants": others}, false},
		{"blank name", map[string]any{"activeBodyVariant": "  "}, false},
		{"duplicate active name", map[string]any{"activeBodyVariant": " Two ", "bodyVariants": others}, false},
		{"duplicate saved name", map[string]any{"activeBodyVariant": "One", "bodyVariants": append(others[:1:1], map[string]any{"name": " Two "})}, false},
		{"wrong list type", map[string]any{"activeBodyVariant": "One", "bodyVariants": "Two"}, false},
		{"shared field inside body", map[string]any{"activeBodyVariant": "One", "bodyVariants": []map[string]any{{"name": "Two", "headers": []any{}}}}, false},
		{"GraphQL body", map[string]any{"activeBodyVariant": "One", "bodyType": "graphql"}, false},
		{"WebSocket protocol", map[string]any{"activeBodyVariant": "One", "requestType": "ws"}, false},
		{"inferred WebSocket", map[string]any{"activeBodyVariant": "One", "url": "WSS://example.test"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := tc.fields
			request["id"], request["collectionId"] = "r", "c"
			store := map[string]any{
				"workspaces":  []map[string]any{{"id": "w"}},
				"collections": []map[string]any{{"id": "c", "workspaceId": "w"}},
				"requests":    []map[string]any{request},
			}
			if err := validateWorkspaceFileContract("request", request); (err == nil) != tc.valid {
				t.Errorf("workspace file validation: %v", err)
			}
			if err := validateWorkspaceStorePayload(store); (err == nil) != tc.valid {
				t.Errorf("store validation: %v", err)
			}
		})
	}
}

func TestStdioMCPRequestSurvivesASaveAndLoad(t *testing.T) {
	store, err := decodeJSONMap(richWorkspacePayloadForTest(t))
	if err != nil {
		t.Fatal(err)
	}
	for _, request := range mapSlice(store["requests"]) {
		if request["id"] == "local-tools" {
			request["mcpEnv"] = []any{
				map[string]any{"id": 21, "enabled": true, "key": "DEBUG", "value": "1"},
				map[string]any{"id": 22, "enabled": true, "key": "API_TOKEN", "value": "stdio-secret-value", "secret": true},
				map[string]any{"id": 23, "enabled": false, "key": "OFF", "value": "x"},
			}
		}
	}
	payload, err := json.Marshal(store)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	root := filepath.Join(dir, "workspace")
	local := filepath.Join(dir, "requests.json")
	if err := saveKurloStorePayload(local, root, string(payload)); err != nil {
		t.Fatal(err)
	}
	var file string
	_ = filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err == nil && !entry.IsDir() && strings.Contains(filepath.Base(path), "local-tools") {
			file = path
		}
		return nil
	})
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatalf("request file %q: %v", file, err)
	}
	text := string(raw)
	if strings.Contains(text, "stdio-secret-value") {
		t.Fatalf("the secret environment value was written to the request file:\n%s", text)
	}
	for _, want := range []string{"mcpTransport: stdio", "mcpCommand: npx -y @modelcontextprotocol/server-everything", "key: DEBUG", "key: API_TOKEN"} {
		if !strings.Contains(text, want) {
			t.Fatalf("request file is missing %q:\n%s", want, text)
		}
	}

	loaded, err := loadKurloStorePayload(local, root)
	if err != nil {
		t.Fatal(err)
	}
	back, err := decodeJSONMap(loaded)
	if err != nil {
		t.Fatal(err)
	}
	for _, request := range mapSlice(back["requests"]) {
		if request["id"] != "local-tools" {
			continue
		}
		if request["mcpTransport"] != "stdio" || request["mcpCommand"] != "npx -y @modelcontextprotocol/server-everything" {
			t.Fatalf("request = %#v", request)
		}
		rows := mapSlice(request["mcpEnv"])
		if len(rows) != 3 || rows[1]["key"] != "API_TOKEN" || rows[1]["value"] != "stdio-secret-value" || rows[1]["secret"] != true || rows[2]["enabled"] != false {
			t.Fatalf("environment rows = %#v", rows)
		}
		return
	}
	t.Fatal("the stdio request did not load")
}
