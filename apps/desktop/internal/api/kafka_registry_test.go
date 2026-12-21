package api

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/kafkaschema"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/twmb/franz-go/pkg/kgo"
	"github.com/twmb/franz-go/pkg/sr"
	"github.com/twmb/franz-go/pkg/sr/srfake"
)

func produceRaw(t *testing.T, brokers, topic string, records ...*kgo.Record) {
	t.Helper()
	cl, err := kgo.NewClient(kgo.SeedBrokers(strings.Split(brokers, ",")...), kgo.RecordPartitioner(kgo.ManualPartitioner()))
	if err != nil {
		t.Fatal(err)
	}
	defer cl.Close()
	for _, r := range records {
		r.Topic = topic
	}
	if err := cl.ProduceSync(t.Context(), records...).FirstErr(); err != nil {
		t.Fatal(err)
	}
}

func framed(t *testing.T, id int, payload ...byte) []byte {
	t.Helper()
	out, err := new(sr.ConfluentHeader).AppendEncode(nil, id, nil)
	if err != nil {
		t.Fatal(err)
	}
	return append(out, payload...)
}

func seedSchema(t *testing.T, fake *srfake.Registry, subject, schema string) int {
	t.Helper()
	id, _, err := fake.RegisterSchema(subject, sr.Schema{Schema: schema, Type: sr.TypeAvro})
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func registryConsumer(brokers, topic, stop string, registry *model.SchemaRegistry) model.HttpRequest {
	return model.HttpRequest{
		URL: brokers, TimeoutMs: 5000, EnableSSLVerification: true, SchemaRegistry: registry,
		Kafka: &model.KafkaRequest{Mode: "consume", Topics: []model.KafkaTopic{{Name: topic}}, StartFrom: "earliest", StopAfter: "records", StopValue: stop},
	}
}

func consumedRecords(t *testing.T, resp model.HttpResponse) []kafkaRecord {
	t.Helper()
	if resp.Error != "" {
		t.Fatal(resp.Error)
	}
	var records []kafkaRecord
	if err := json.Unmarshal([]byte(resp.Body), &records); err != nil {
		t.Fatal(err)
	}
	return records
}

func TestKafkaConsumesMixedSchemaVersionsAndKeepsBrokenRecords(t *testing.T) {
	brokers, topic := kafkaTestBroker(t)
	fake := srfake.New()
	defer fake.Close()
	first := seedSchema(t, fake, topic+"-value", `{"type":"record","name":"Order","fields":[{"name":"id","type":"long"}]}`)
	second := seedSchema(t, fake, topic+"-value", `{"type":"record","name":"Order","fields":[{"name":"id","type":"long"},{"name":"note","type":["null","string"],"default":null}]}`)
	key := seedSchema(t, fake, topic+"-key", `"string"`)
	produceRaw(t, brokers, topic,
		&kgo.Record{Key: framed(t, key, 2, 'a'), Value: framed(t, first, 34)},
		&kgo.Record{Key: []byte("plain"), Value: framed(t, second, 36, 2, 4, 'h', 'i')},
		&kgo.Record{Key: []byte{0, 0, 0, 0, 0, 0, 0, 7}, Value: framed(t, 999, 1)},
		&kgo.Record{Value: framed(t, second, 36)},
		&kgo.Record{Value: []byte(`{"plain":true}`)},
		&kgo.Record{},
	)
	req := registryConsumer(brokers, topic, "6", &model.SchemaRegistry{URL: fake.URL()})
	req.Kafka.OnMessage = `if (pm.message.schema && pm.message.schema.version === 2 && pm.message.value.note) pm.test("decoded " + pm.message.value.note, () => pm.expect(pm.message.value.id).to.equal(18));`
	resp := sendRequest(t.Context(), req, state.New(), nil, nil)
	records := consumedRecords(t, resp)
	if len(records) != 6 {
		t.Fatalf("got %d records", len(records))
	}
	if *records[0].Value != `{"id":17}` || *records[0].Key != `"a"` || records[0].KeySchema == nil || records[0].ValueSchema.Version != 1 {
		t.Errorf("first: %+v", records[0])
	}
	want := kafkaschema.Info{ID: second, Subject: topic + "-value", Version: 2, Type: "AVRO", Message: "Order"}
	if *records[1].Value != `{"id":18,"note":"hi"}` || *records[1].Key != "plain" || *records[1].ValueSchema != want || records[1].Validation != "Valid" {
		t.Errorf("second: %+v", records[1])
	}
	for i, reason := range map[int]string{2: "999", 3: "does not match its schema"} {
		if records[i].Validation != kafkaNotDecoded || records[i].Encoding != "base64" || !strings.Contains(records[i].SchemaIssue, reason) {
			t.Errorf("record %d: %+v", i, records[i])
		}
	}
	if records[2].KeyIssue != "" {
		t.Errorf("a binary long key was taken for a framed one: %s", records[2].KeyIssue)
	}
	if *records[4].Value != `{"plain":true}` || records[4].Validation != "" || records[5].Value != nil {
		t.Errorf("plain records changed: %+v %+v", records[4], records[5])
	}
	if tests := resp.TestResult.Tests; len(tests) != 1 || !tests[0].Passed || tests[0].Name != "decoded hi" {
		t.Errorf("script saw %+v, error %q", tests, resp.TestResult.Error)
	}
}

func TestKafkaExplainsFramedRecordsWithoutARegistry(t *testing.T) {
	brokers, topic := kafkaTestBroker(t)
	produceRaw(t, brokers, topic, &kgo.Record{Value: framed(t, 42, 34)})
	records := consumedRecords(t, sendRequest(t.Context(), registryConsumer(brokers, topic, "1", nil), state.New(), nil, nil))
	if records[0].Encoding != "base64" || !strings.Contains(records[0].SchemaIssue, "schema ID 42") {
		t.Errorf("%+v", records[0])
	}
}

func TestKafkaRegistryPasswordStaysOutOfErrorsAndLogs(t *testing.T) {
	brokers, topic := kafkaTestBroker(t)
	encoded := base64.StdEncoding.EncodeToString([]byte("key:registry-secret"))
	fake := srfake.New(srfake.WithAuth("Basic " + encoded))
	defer fake.Close()
	id := seedSchema(t, fake, topic+"-value", `"string"`)
	produceRaw(t, brokers, topic, &kgo.Record{Value: framed(t, id, 4, 'h', 'i')})
	req := registryConsumer(brokers, topic, "1", &model.SchemaRegistry{URL: fake.URL(), Auth: "basic", User: "key", Password: "{{password}}"})
	req.ResolveTemplates, req.TemplateValues = true, map[string]string{"password": "registry-secret"}
	req.Kafka.OnMessage = `console.log("registry-secret", "` + encoded + `", pm.message.value)`
	resp := sendRequest(t.Context(), req, state.New(), nil, nil)
	if records := consumedRecords(t, resp); *records[0].Value != `"hi"` {
		t.Fatalf("%+v", records[0])
	}
	logs := strings.Join(resp.TestResult.Logs, "\n")
	if strings.Contains(logs, "registry-secret") || strings.Contains(logs, encoded) || !strings.Contains(logs, "hi") {
		t.Errorf("logs: %s", logs)
	}
}

func TestSchemaRegistryConnectionCheck(t *testing.T) {
	fake := srfake.New(srfake.WithAuth("Bearer token"))
	defer fake.Close()
	seedSchema(t, fake, "orders-value", `"string"`)
	app := &App{}
	req := model.HttpRequest{EnableSSLVerification: true, SchemaRegistry: &model.SchemaRegistry{URL: fake.URL(), Auth: "bearer", Password: "token"}}
	if subjects, err := app.ListSchemaSubjects(req); err != nil || len(subjects) != 1 {
		t.Errorf("%v %v", subjects, err)
	}
	fake.Intercept(func(w http.ResponseWriter, _ *http.Request) bool {
		w.WriteHeader(http.StatusUnauthorized)
		return true
	})
	if _, err := app.ListSchemaSubjects(req); err == nil || !strings.Contains(err.Error(), "401") {
		t.Errorf("%v", err)
	}
}

func TestSchemaRegistrySettingsAreInheritedAsAGroup(t *testing.T) {
	defaults := cliSettings{SchemaRegistryURL: "https://shared", SchemaRegistryAuth: "basic", SchemaRegistryUser: "key", SchemaRegistryPassword: "secret"}
	if got := mergeRegistrySettings(defaults, cliSettings{}, nil); got.SchemaRegistryURL != "https://shared" || got.SchemaRegistryPassword != "secret" {
		t.Errorf("not inherited: %+v", got)
	}
	if got := mergeRegistrySettings(defaults, cliSettings{SchemaRegistryURL: "https://own"}, nil); got.SchemaRegistryURL != "https://own" || got.SchemaRegistryAuth != "" || got.SchemaRegistryUser != "" || got.SchemaRegistryPassword != "" {
		t.Errorf("the collection credentials went to another registry: %+v", got)
	}
	if got := mergeRegistrySettings(defaults, cliSettings{}, map[string]bool{"schemaRegistryUrl": true}); got.SchemaRegistryURL != "" || got.SchemaRegistryPassword != "" {
		t.Errorf("a request that turned the registry off still uses it: %+v", got)
	}
}

func TestSchemaRegistryPasswordIsVaulted(t *testing.T) {
	requests := []map[string]any{{
		"id": "r1", "workspaceId": "w1", "collectionId": "c1", "name": "Orders", "requestType": "kafka",
		"settings": map[string]any{"schemaRegistryUrl": "https://registry", "schemaRegistryPassword": "registry-secret"},
	}}
	secrets := map[string]string{}
	settings := nestedMap(sanitizeRequestsForFilesystem(requests, map[string]string{}, secrets)[0], "settings")
	if _, ok := kurloSecretKeyFromPlaceholder(stringFromAny(settings["schemaRegistryPassword"])); !ok || settings["schemaRegistryUrl"] != "https://registry" {
		t.Errorf("written settings: %v", settings)
	}
	if secrets[requestSettingSecretKey("r1", "schemaRegistryPassword")] != "registry-secret" {
		t.Error("the password did not reach the vault")
	}
}

func TestKafkaRegistryFromCollectionSettingsRunsInCLI(t *testing.T) {
	brokers, topic := kafkaTestBroker(t)
	fake := srfake.New()
	defer fake.Close()
	id := seedSchema(t, fake, topic+"-value", `"string"`)
	produceRaw(t, brokers, topic, &kgo.Record{Value: framed(t, id, 4, 'h', 'i')})
	root := writeDefaultsWorkspace(t, brokers, "    settings:\n      schemaRegistryUrl: "+fake.URL(), "")
	path := filepath.Join(root, "workspaces/Demo/collections/Smoke/requests/GET-x.yml")
	data := fmt.Sprintf("version: 1\nrequest:\n  id: req\n  collectionId: col\n  name: Orders\n  requestType: kafka\n  url: %s\n  kafka:\n    mode: consume\n    topics:\n      - name: %s\n    startFrom: earliest\n    stopAfter: records\n    stopValue: \"1\"\n  testScriptJs: |\n    pm.test('decoded in CLI', () => pm.expect(pm.response.messages[0].value).to.eql('hi'))\n", brokers, topic)
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	status := runCLI(cliOptions{workspace: root, iterations: 1, reporters: []string{"json"}, stdout: &out, stderr: &out})
	if status != 0 || !strings.Contains(out.String(), "decoded in CLI") {
		t.Fatal(status, out.String())
	}
}

func TestKafkaProducesWithRegistrySchemas(t *testing.T) {
	brokers, topic := kafkaTestBroker(t)
	fake := srfake.New()
	defer fake.Close()
	seedSchema(t, fake, topic+"-key", `"string"`)
	id := seedSchema(t, fake, topic+"-value", `{"type":"record","name":"Order","fields":[{"name":"id","type":"long"}]}`)
	registry := &model.SchemaRegistry{URL: fake.URL()}
	req := model.HttpRequest{
		URL: brokers, TimeoutMs: 5000, EnableSSLVerification: true, SchemaRegistry: registry, Body: `{"id":{{order}}}`,
		ResolveTemplates: true, TemplateValues: map[string]string{"order": "17", "version": "1"},
		Kafka: &model.KafkaRequest{Topic: topic, Partition: "0", Key: "o-17", KeyFormat: "avro", Format: "avro", SchemaVersion: "{{version}}"},
	}
	sent := consumedRecords(t, sendRequest(t.Context(), req, state.New(), nil, nil))
	read := consumedRecords(t, sendRequest(t.Context(), registryConsumer(brokers, topic, "1", registry), state.New(), nil, nil))
	for name, record := range map[string]kafkaRecord{"receipt": sent[0], "record": read[0]} {
		if *record.Value != `{"id":17}` || *record.Key != `"o-17"` || record.ValueSchema.ID != id || record.Validation != "Valid" {
			t.Errorf("%s: %+v", name, record)
		}
	}
	details, err := (&App{}).DescribeKafkaSchema(req, false)
	if err != nil || details.Example != `{"id":0}` || details.Version != 1 {
		t.Errorf("%+v %v", details, err)
	}
}

func TestKafkaRefusesAMessageThatBreaksTheRegistrySchema(t *testing.T) {
	fake := srfake.New()
	defer fake.Close()
	seedSchema(t, fake, "orders-value", `{"type":"record","name":"Order","fields":[{"name":"id","type":"long"}]}`)
	req := model.HttpRequest{URL: "127.0.0.1:1", TimeoutMs: 3000, EnableSSLVerification: true, SchemaRegistry: &model.SchemaRegistry{URL: fake.URL()}, Body: `{"id":"x"}`, Kafka: &model.KafkaRequest{Topic: "orders", Format: "avro"}}
	if resp := sendRequest(t.Context(), req, state.New(), nil, nil); !strings.Contains(resp.Error, "was not sent") || !strings.Contains(resp.Error, "id: expected a whole number") {
		t.Errorf("%s", resp.Error)
	}
	req.SchemaRegistry = nil
	if resp := sendRequest(t.Context(), req, state.New(), nil, nil); !strings.Contains(resp.Error, "add a Schema Registry in Settings") {
		t.Errorf("%s", resp.Error)
	}
}

func TestKafkaUsesLocalSchemaFilesWithoutARegistry(t *testing.T) {
	brokers, topic := kafkaTestBroker(t)
	root := t.TempDir()
	for name, source := range map[string]string{
		"order.proto": `syntax="proto3"; message Ignored {} message Order { int64 id=1; }`,
		"key.avsc":    `{"type":"record","name":"Key","fields":[{"name":"tenant","type":"string"}]}`,
	} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(source), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	req := model.HttpRequest{
		URL: brokers, TimeoutMs: 5000, FileRoot: root, Body: `{"id":"17"}`,
		Kafka: &model.KafkaRequest{Topic: topic, Partition: "0", Key: `{"tenant":"a"}`, KeyFormat: "avro", KeySchemaSource: "file", KeySchemaPath: "key.avsc", Format: "protobuf", SchemaSource: "file", SchemaPath: "order.proto", SchemaMessage: "Order"},
	}
	sent := consumedRecords(t, sendRequest(t.Context(), req, state.New(), nil, nil))
	reader := registryConsumer(brokers, topic, "1", nil)
	reader.FileRoot, reader.ResolveTemplates, reader.TemplateValues = root, true, map[string]string{"type": "Order"}
	reader.Kafka.Topics = []model.KafkaTopic{{Name: topic, SchemaPath: "order.proto", SchemaMessage: "{{type}}", KeySchemaPath: "key.avsc"}}
	read := consumedRecords(t, sendRequest(t.Context(), reader, state.New(), nil, nil))
	for name, record := range map[string]kafkaRecord{"receipt": sent[0], "record": read[0]} {
		if *record.Value != `{"id":"17"}` || *record.Key != `{"tenant":"a"}` || record.ValueSchema.File != "order.proto" || record.KeySchema.Message != "Key" {
			t.Errorf("%s: %+v", name, record)
		}
	}
	reader.Kafka.Topics[0].SchemaMessage = ""
	if record := consumedRecords(t, sendRequest(t.Context(), reader, state.New(), nil, nil))[0]; record.Validation != kafkaNotDecoded || !strings.Contains(record.SchemaIssue, "choose Ignored or Order") {
		t.Errorf("%+v", record)
	}
	for _, test := range []struct{ format, path, want string }{{"avro", "order.proto", "needs an .avsc file"}, {"avro", "", "choose the schema file"}, {"avro", "absent.avsc", "does not exist"}, {"jsonschema", "key.avsc", "needs a Schema Registry"}} {
		broken := req
		kafka := *req.Kafka
		kafka.Format, kafka.SchemaPath = test.format, test.path
		broken.Kafka = &kafka
		if resp := sendRequest(t.Context(), broken, state.New(), nil, nil); !strings.Contains(resp.Error, test.want) {
			t.Errorf("%+v: %s", test, resp.Error)
		}
	}
}

func TestKafkaFallsBackToTheLinkedFileWhenTheRegistryLacksTheSchema(t *testing.T) {
	brokers, topic := kafkaTestBroker(t)
	fake := srfake.New()
	defer fake.Close()
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "name.avsc"), []byte(`"string"`), 0o600); err != nil {
		t.Fatal(err)
	}
	produceRaw(t, brokers, topic, &kgo.Record{Value: framed(t, 999, 4, 'h', 'i')}, &kgo.Record{Value: []byte{4, 'h', 'o'}})
	req := registryConsumer(brokers, topic, "2", &model.SchemaRegistry{URL: fake.URL()})
	req.FileRoot = root
	req.Kafka.Topics[0].SchemaPath = "name.avsc"
	records := consumedRecords(t, sendRequest(t.Context(), req, state.New(), nil, nil))
	if *records[0].Value != `"hi"` || *records[1].Value != `"ho"` || records[0].ValueSchema.File != "name.avsc" {
		t.Errorf("%+v %+v", records[0], records[1])
	}
}

func TestKafkaSchemaFieldsAreSavedWithoutEmptyValues(t *testing.T) {
	root := t.TempDir()
	kafka := map[string]any{
		"mode": "produce", "topic": "orders", "format": "avro", "schemaSource": "", "keySchemaSource": "", "schemaSubject": "", "schemaVersion": "4",
		"topics":        []any{map[string]any{"name": "orders", "schemaPath": "order.proto", "schemaMessage": "Order"}},
		"savedMessages": []any{map[string]any{"id": "m1", "name": "Paid", "format": "protobuf", "schemaSource": "file", "schemaPath": "order.proto"}},
	}
	requests := sanitizeRequestsForFilesystem([]map[string]any{{"id": "r1", "workspaceId": "w1", "collectionId": "c1", "name": "Orders", "requestType": "kafka", "url": "localhost:9092", "kafka": kafka}}, map[string]string{}, map[string]string{})
	if err := writeYAMLWorkspaceStore(root, []map[string]any{{"id": "w1", "name": "WS"}}, []map[string]any{{"id": "c1", "workspaceId": "w1", "name": "Col"}}, requests, nil, nil, nil); err != nil {
		t.Fatal(err)
	}
	_, _, loaded, _, _, diagnostics, err := loadYAMLWorkspaceStoreWithDiagnostics(root, nil)
	if err != nil || len(diagnostics) > 0 {
		t.Fatalf("%v %+v", err, diagnostics)
	}
	saved := nestedMap(loaded[0], "kafka")
	if _, empty := saved["schemaSource"]; empty || saved["schemaVersion"] != "4" || saved["format"] != "avro" {
		t.Errorf("%+v", saved)
	}
}
