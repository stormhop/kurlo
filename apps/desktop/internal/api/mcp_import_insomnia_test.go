package api

import (
	"fmt"
	"strings"
	"testing"
)

const insomniaV5Fixture = `type: collection.insomnia.rest/5.0
schema_version: "5.1"
name: Shop API
collection:
  - name: Ping
    url: "{{ _.base_url }}/ping"
    meta: {id: req_2, sortKey: 20}
    method: GET
    settings: {encodeUrl: false, followRedirects: "off", cookies: {send: false, store: true}}
  - name: Orders
    meta: {id: fld_1, sortKey: 10}
    environment: {tenant: acme}
    headers:
      - {name: X-Tenant, value: "{{ _.tenant }}"}
    authentication: {type: apikey, key: X-Key, value: "{{ _['token'] }}", addTo: queryParams}
    children:
      - name: Create order
        url: "{{ _.base_url }}/orders"
        meta: {id: req_1}
        method: POST
        body:
          mimeType: application/json
          text: '{"code":"{% prompt ''One-time code'', ''Code'' %}"}'
        scripts:
          afterResponse: insomnia.test("ok", () => {});
  - name: Events
    url: https://shop.test
    meta: {id: socketio-req_1, sortKey: 30}
    body:
      eventName: join
      ack: true
      args: [{id: a1, value: '{"room":1}', mode: application/json}]
  - name: Get item
    url: grpc://shop.test:50051
    meta: {id: greq_1, sortKey: 40}
    protoMethodName: /shop.Inventory/GetItem
    body: {text: '{"id":1}'}
headers:
  - {name: X-Client, value: insomnia}
environments:
  name: Base Environment
  data: {base_url: "https://shop.test", limits: {page: 20}}
  subEnvironments:
    - name: Staging
      data: {base_url: "https://staging.shop.test"}
`

func TestInsomniaV5ImportKeepsFoldersDefaultsAndEnvironments(t *testing.T) {
	bundle, err := decodeWorkspaceImport(insomniaV5Fixture, "", "shop.yaml")
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, req := range bundle.requests {
		names = append(names, stringValue(req, "name"))
	}
	if got := strings.Join(names, ","); got != "Create order,Ping,Events,Get item" {
		t.Fatalf("requests = %s", got)
	}
	order, ping, events, item := bundle.requests[0], bundle.requests[1], bundle.requests[2], bundle.requests[3]
	if order["url"] != "{{base_url}}/orders" || fmt.Sprint(order["folderPath"]) != "[Orders]" || nestedMap(order, "auth")["type"] != "inherit" {
		t.Fatalf("order = %v", order)
	}
	if order["bodyContent"] != `{"code":"{{?Code}}"}` || order["testScriptJs"] != `pm.test("ok", () => {});` {
		t.Fatalf("order body or script = %v", order)
	}
	if rows := mapSlice(order["vars"]); len(rows) != 1 || rows[0]["key"] != "tenant" {
		t.Fatalf("vars = %v", order["vars"])
	}
	if settings := nestedMap(ping, "settings"); settings["followRedirects"] != false || settings["disableCookieJar"] != true || settings["encodeUrlAutomatically"] != false {
		t.Fatalf("settings = %v", settings)
	}
	if events["requestType"] != "socketio" || events["sioEventName"] != "join" || len(mapSlice(events["sioArgs"])) != 1 {
		t.Fatalf("events = %v", events)
	}
	if item["requestType"] != "grpc" || item["grpcMethod"] != "shop.Inventory/GetItem" {
		t.Fatalf("grpc = %v", item)
	}
	folder := bundle.folderDefaults[0].(map[string]any)
	if auth := nestedMap(folder, "auth"); auth["type"] != "apikey" || auth["apiKeyIn"] != "query" || auth["apiKeyValue"] != "{{token}}" {
		t.Fatalf("folder auth = %v", folder)
	}
	if len(mapSlice(bundle.defaults["headers"])) != 1 {
		t.Fatalf("defaults = %v", bundle.defaults)
	}
	if len(bundle.environments) != 2 || bundle.environments[0]["name"] != "Shop API" || bundle.environments[1]["parentId"] != bundle.environments[0]["id"] {
		t.Fatalf("environments = %v", bundle.environments)
	}
}

func TestInsomniaV5ImportWritesAWorkspaceThatLoads(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	root := agentTestWorkspace(t, "http://127.0.0.1:1")
	h := startMCPHarness(t, mcpServerOptions{workspace: root})
	var preview struct {
		ImportID string `json:"importId"`
	}
	h.tool("import_preview", map[string]any{"content": insomniaV5Fixture}, &preview)
	if h.tool("import_apply", map[string]any{"importId": preview.ImportID, "confirm": true}, nil).IsError {
		t.Fatal("import failed")
	}
	if _, err := loadMCPStore(root); err != nil {
		t.Fatal(err)
	}
	if files := fmt.Sprint(workspaceTreeForTest(t, root)); !strings.Contains(files, "Create order") || !strings.Contains(files, "staging.shop.test") {
		t.Fatalf("files = %s", files)
	}
}

func TestInsomniaV5ImportNamesUnsupportedFiles(t *testing.T) {
	if _, err := decodeWorkspaceImport("type: mock.insomnia.rest/5.0\nname: Mock\n", "", ""); err == nil || !strings.Contains(err.Error(), "mock") {
		t.Fatalf("err = %v", err)
	}
}

func TestInsomniaPromptKeepsItsDefaultValue(t *testing.T) {
	for source, want := range map[string]string{
		"{% prompt 'Order id', 'Order id', '77', '', false, true %}": "{{?Order id=77}}",
		"{% prompt 'Code', '', '' %}":                                "{{?Code}}",
		"{% prompt 'Order', 'Order', '{{ _.order }}' %}":             "{{?Order}}",
	} {
		if got := convertInsomniaTemplates(source); got != want {
			t.Errorf("convertInsomniaTemplates(%q) = %q, want %q", source, got, want)
		}
	}
}
