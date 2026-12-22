package api

import (
	"bytes"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/nats-io/nats-server/v2/server"
	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"google.golang.org/grpc"
	grpcTest "google.golang.org/grpc/interop/grpc_testing"
)

const testingProto = `syntax = "proto3";
package grpc.testing;
import "shared/empty.proto";
service TestService {
  rpc EmptyCall(Empty) returns (Empty);
  %s
}
`

const testingEmptyProto = "syntax = \"proto3\";\npackage grpc.testing;\nmessage Empty {}\n"

const ordersAsyncAPI = `asyncapi: 3.0.0
info: {title: Order events, version: %s}
servers:
  main: {host: "localhost:9092", protocol: kafka}
channels:
  orders: {$ref: './channels.yaml#/orders'}
  users:
    address: users.{region}
    messages:
      created:
        name: UserCreated
        payload:
          schemaFormat: application/vnd.apache.avro;version=1.9.0
          schema: {$ref: './user.avsc'}
  shipments:
    address: shipments
    messages:
      sent:
        name: Shipment
        payload:
          schemaFormat: application/vnd.google.protobuf;version=3
          schema: {$ref: './shipment.proto'}
operations:
  onOrder:
    action: send
    channel: {$ref: './channels.yaml#/orders'}
    messages: [{$ref: './channels.yaml#/orders/messages/placed'}]
`

func contractsRepo(t *testing.T) string {
	t.Helper()
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "contracts", map[string]string{
		"proto/testing/v1/service.proto":        fmt.Sprintf(testingProto, ""),
		"proto/shared/empty.proto":              testingEmptyProto,
		"third_party/acme/thing/v1/thing.proto": "syntax = \"proto3\";\nservice Hidden { rpc A(B) returns (B); }\nmessage B {}\n",
		"events/orders/asyncapi.yaml":           fmt.Sprintf(ordersAsyncAPI, "1.0.0"),
		"events/orders/channels.yaml":           "orders:\n  address: orders\n  messages:\n    placed: {name: Placed, payload: {$ref: './order.json'}}\n",
		"events/orders/order.json":              `{"type":"object","required":["id"],"properties":{"id":{"type":"integer"}}}`,
		"events/orders/user.avsc":               `{"type":"record","name":"User","fields":[{"name":"name","type":"string"}]}`,
		"events/orders/shipment.proto":          "syntax = \"proto3\";\n// a comment that must survive\nmessage Shipment { int64 id = 1; }\n",
		"billing/openapi.yaml":                  "openapi: 3.1.0\ninfo: {title: Billing, version: 1.0.0}\npaths: {/a: {get: {responses: {}}}}\n",
	})
	return repo
}

func TestAPISpecRepoListsEveryKind(t *testing.T) {
	info := newAPISpecTestRepos(t).inspect(contractsRepo(t), "", "", true)
	if info.Error != "" {
		t.Fatal(info.Error)
	}
	found := map[string]APISpecCandidate{}
	for _, candidate := range info.Candidates {
		found[candidate.Path] = candidate
	}
	service := found["proto/testing/v1/service.proto"]
	if service.Kind != "proto" || service.Title != "grpc.testing.TestService" || service.Operations != 1 || service.RefFiles != 1 || service.Error != "" {
		t.Errorf("service = %+v", service)
	}
	if shared := found["proto/shared/empty.proto"]; shared.Services != 0 || shared.Messages != 1 || shared.ReferencedBy != 1 {
		t.Errorf("shared = %+v", shared)
	}
	events := found["events/orders/asyncapi.yaml"]
	if events.Kind != "asyncapi" || events.Operations != 1 || strings.Join(events.Protocols, ",") != "kafka" || events.Error != "" {
		t.Errorf("events = %+v", events)
	}
	if found["billing/openapi.yaml"].Kind != "openapi" || found["third_party/acme/thing/v1/thing.proto"].Path != "" {
		t.Errorf("candidates = %+v", info.Candidates)
	}
}

func TestAsyncAPIBundleKeepsChannelLinks(t *testing.T) {
	result := newAPISpecTestRepos(t).read(APISpecLocation{Repo: contractsRepo(t), Path: "events/orders/asyncapi.yaml"})
	if result.Error != "" {
		t.Fatal(result.Error)
	}
	for _, want := range []string{`"channel":{"$ref":"#/channels/orders"}`, `"$ref":"#/channels/orders/messages/placed"`, `// a comment that must survive\n`, `"address":"orders"`} {
		if !strings.Contains(result.Content, want) {
			t.Errorf("no %s in %s", want, result.Content)
		}
	}
	if result.Kind != "asyncapi" || result.Version != "1.0.0" {
		t.Errorf("result = %+v", result)
	}
}

func TestProtoSpecVersionsAreCommits(t *testing.T) {
	repo := contractsRepo(t)
	repos := newAPISpecTestRepos(t)
	loc := APISpecLocation{Repo: repo, Path: "proto/testing/v1/service.proto"}
	first := repos.read(loc)
	if first.Error != "" || len(first.Version) != apiSpecCommitLength {
		t.Fatalf("first = %+v", first)
	}
	apiSpecTestCommit(t, repo, "unrelated", map[string]string{"README.md": "x"})
	apiSpecTestCommit(t, repo, "edit the import", map[string]string{"proto/shared/empty.proto": testingEmptyProto + "message Extra {}\n"})
	apiSpecTestCommit(t, repo, "add a method", map[string]string{"proto/testing/v1/service.proto": fmt.Sprintf(testingProto, "rpc Added(Empty) returns (Empty);")})
	if _, err := repos.fetch(repo); err != nil {
		t.Fatal(err)
	}
	versions := repos.versions(loc)
	if versions.Error != "" || len(versions.Versions) != 3 || versions.Versions[0].Note != "add a method" || versions.Versions[1].Note != "edit the import" || !versions.Versions[0].Latest {
		t.Fatalf("versions = %+v", versions)
	}
	head := repos.read(loc)
	if head.Version != versions.Head || !strings.Contains(head.Content, `"Added"`) {
		t.Errorf("head = %+v", head)
	}
	loc.Version = first.Version
	if pinned := repos.read(loc); pinned.Error != "" || pinned.Version != first.Version || strings.Contains(pinned.Content, `"Added"`) {
		t.Errorf("pinned = %+v", pinned)
	}
	loc.Version = "--all"
	if refused := repos.read(loc); !strings.Contains(refused.Error, "is not a commit") {
		t.Errorf("refused = %+v", refused)
	}
}

func TestFolderSpecsReadProtoImports(t *testing.T) {
	root := t.TempDir()
	for name, content := range map[string]string{"proto/testing/v1/service.proto": fmt.Sprintf(testingProto, ""), "proto/shared/empty.proto": testingEmptyProto} {
		target := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(target, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	info := inspectAPISpecFolder(root, root)
	if len(info.Candidates) != 2 || info.Candidates[0].Path != "proto/shared/empty.proto" || info.Candidates[1].RefFiles != 1 || info.Candidates[1].File != "proto/testing/v1/service.proto" {
		t.Fatalf("info = %+v", info)
	}
	result := readAPISpecLocalFile(root, info.Candidates[1].File)
	if result.Error != "" || result.Kind != "proto" || strings.Join(result.Files, " ") != "service.proto ../../shared/empty.proto" {
		t.Fatalf("result = %+v", result)
	}
}

func TestGrpcRequestReadsItsSpecFromGit(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	repo := contractsRepo(t)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	grpcServer := grpc.NewServer()
	grpcTest.RegisterTestServiceServer(grpcServer, executionGrpcServer{})
	go grpcServer.Serve(listener)
	t.Cleanup(grpcServer.Stop)

	specs := map[string]model.SpecSource{"testing": {Name: "Testing", Kind: "proto", Git: repo, Path: "proto/testing/v1/service.proto"}}
	req := model.GrpcRequest{Target: listener.Addr().String(), FullMethod: "grpc.testing.TestService/EmptyCall", Message: "{}", ProtoFilePath: "spec:testing", Specs: specs, TimeoutMs: 5000}
	app := NewApp()
	if resp := app.SendGrpcRequest(req); resp.GrpcCode != "OK" {
		t.Fatalf("resp = %+v", resp)
	}
	if found := app.GrpcDiscover(req); found.Error != "" || len(found.Methods) != 1 {
		t.Fatalf("discovered = %+v", found)
	}

	unlock := defaultAPISpecRepos.lock(repo)
	done := make(chan model.GrpcResponse, 1)
	go func() { done <- app.SendGrpcRequest(req) }()
	select {
	case resp := <-done:
		if resp.GrpcCode != "OK" {
			t.Errorf("resp = %+v", resp)
		}
	case <-time.After(10 * time.Second):
		t.Error("sending waited for the repository to be fetched")
	}
	unlock()

	req.ProtoFilePath = "spec:gone"
	if resp := app.SendGrpcRequest(req); !strings.Contains(resp.Error, `the spec "gone" is not in this workspace`) {
		t.Errorf("resp = %+v", resp)
	}

	root := writeYAMLWorkspace(t, "http://127.0.0.1:1")
	saveExecutionFixtures(t, root, map[string]any{"id": "call", "name": "Call", "requestType": "grpc", "url": listener.Addr().String(), "grpcMethod": "grpc.testing.TestService/EmptyCall", "grpcProtoFilePath": "spec:testing", "bodyContent": "{}", "settings": map[string]any{"grpcUseReflection": false}})
	addWorkspaceSpecs(t, root, repo)
	s := newMCPServer(mcpServerOptions{workspace: root, env: "Local"}, io.Discard)
	if out := callExecutionTool(t, s, t.Context(), "run_request", map[string]any{"request": "call"}); out["response"].(map[string]any)["grpcCode"] != "OK" {
		t.Errorf("MCP = %v", out)
	}
}

func addWorkspaceSpecs(t *testing.T, root, repo string) {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(root, "workspaces/*/workspace.yml"))
	if err != nil || len(files) != 1 {
		t.Fatal(files, err)
	}
	data, err := os.ReadFile(files[0])
	if err != nil {
		t.Fatal(err)
	}
	specs := fmt.Sprintf(`apiSpecs: {sources: [{id: contracts, name: contracts, git: %q}], specs: [{id: testing, name: Testing, kind: proto, source: contracts, path: proto/testing/v1/service.proto}, {id: events, name: Events, kind: asyncapi, source: contracts, path: events/orders/asyncapi.yaml, version: 1.0.0}, {id: shipment, name: Shipment, kind: proto, source: contracts, path: events/orders/shipment.proto}]}`, repo)
	text := string(data)
	at := strings.Index(text, "workspace:\n") + len("workspace:\n")
	indent := text[at : at+len(text[at:])-len(strings.TrimLeft(text[at:], " "))]
	if err := os.WriteFile(files[0], []byte(text[:at]+indent+specs+"\n"+text[at:]), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestKafkaReadsSchemasFromAnAsyncAPISpec(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	brokers, topic := kafkaTestBroker(t)
	repo := contractsRepo(t)
	apiSpecTestCommit(t, repo, "topic", map[string]string{"events/orders/channels.yaml": "orders:\n  address: " + topic + "\n  messages:\n    placed: {name: Placed, payload: {$ref: './order.json'}}\n"})
	specs := map[string]model.SpecSource{"events": {Name: "Events", Kind: "asyncapi", Git: repo, Path: "events/orders/asyncapi.yaml"}}
	req := model.HttpRequest{URL: brokers, TimeoutMs: 5000, Specs: specs, Body: `{"id":"x"}`, Kafka: &model.KafkaRequest{Topic: topic, Partition: "0", Format: "json", SchemaPath: "spec:events"}}
	if resp := sendRequest(t.Context(), req, state.New(), nil, nil); resp.Error != "the message does not match the schema Events, so it was not sent: id: got string, want integer" {
		t.Errorf("resp = %+v", resp)
	}
	req.Body = `{"id":1}`
	if record := consumedRecords(t, sendRequest(t.Context(), req, state.New(), nil, nil))[0]; record.Validation != "Valid" {
		t.Errorf("record = %+v", record)
	}
	reader := registryConsumer(brokers, topic, "1", nil)
	reader.Specs = specs
	reader.Kafka.Topics = []model.KafkaTopic{{Name: topic, SchemaPath: "spec:events"}}
	if record := consumedRecords(t, sendRequest(t.Context(), reader, state.New(), nil, nil))[0]; record.Validation != "Valid" {
		t.Errorf("record = %+v", record)
	}
}

func TestSpecPayloadsPickTheChannelSchema(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	app := NewApp()
	specs := map[string]model.SpecSource{"events": {Name: "Events", Kind: "asyncapi", Git: contractsRepo(t), Path: "events/orders/asyncapi.yaml"}}
	avro, err := app.DescribeSpecSchema("spec:events", "UserCreated", "users.eu", specs)
	if err != nil || avro.Type != "AVRO" || !strings.Contains(avro.Example, `"name"`) {
		t.Errorf("avro = %+v, %v", avro, err)
	}
	shipment, err := app.DescribeSpecSchema("spec:events", "", "shipments", specs)
	if err != nil || shipment.Type != "PROTOBUF" || strings.Join(shipment.Messages, ",") != "Shipment" {
		t.Errorf("shipment = %+v, %v", shipment, err)
	}
}

func TestNatsProtobufSpecRunsFromCLI(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	url := natsTestServer(t, &server.Options{})
	client := natsTestClient(t, url)
	received, err := client.SubscribeSync("shipments")
	if err != nil {
		t.Fatal(err)
	}
	_ = client.Flush()
	for _, schema := range []string{"spec:shipment", "spec:events"} {
		root := writeDefaultsWorkspace(t, url, "    settings: {}", "")
		addWorkspaceSpecs(t, root, contractsRepo(t))
		data := fmt.Sprintf("version: 1\nrequest:\n  id: req\n  collectionId: col\n  name: Send\n  requestType: nats\n  url: %s\n  bodyType: text\n  bodyContent: '{\"id\":17}'\n  nats:\n    mode: publish\n    subject: shipments\n    format: protobuf\n    schemaPath: %s\n", url, schema)
		if err := os.WriteFile(filepath.Join(root, "workspaces/Demo/collections/Smoke/requests/GET-x.yml"), []byte(data), 0o600); err != nil {
			t.Fatal(err)
		}
		var out bytes.Buffer
		if status := runCLI(cliOptions{workspace: root, iterations: 1, reporters: []string{"json"}, stdout: &out, stderr: &out}); status != 0 {
			t.Fatal(schema, status, out.String())
		}
		if message, err := received.NextMsg(5 * time.Second); err != nil || !bytes.Equal(message.Data, []byte{8, 17}) {
			t.Fatalf("%s: message = %v, %v", schema, message, err)
		}
	}
}
