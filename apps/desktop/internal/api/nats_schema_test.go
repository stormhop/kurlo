package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/nats-io/nats-server/v2/server"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/stormhop/kurlo/apps/desktop/internal/kafkaschema"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const natsTestProto = `syntax="proto3"; package shop;
message GetOrder { int64 id=1; }
message Order { int64 id=1; string status=2; }
message OrderV2 { int64 id=1; string status=2; string total=3; }
`

func natsTestSchema(t *testing.T) (string, *kafkaschema.File) {
	t.Helper()
	root := t.TempDir()
	path := filepath.Join(root, "order.proto")
	if err := os.WriteFile(path, []byte(natsTestProto), 0o600); err != nil {
		t.Fatal(err)
	}
	file, err := kafkaschema.OpenFile(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	return root, file
}

func natsTestEncode(t *testing.T, file *kafkaschema.File, text, message string) []byte {
	t.Helper()
	data, err := file.Encode(text, message)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestNatsProtobufRequestAndReply(t *testing.T) {
	t.Parallel()
	url := natsTestServer(t, &server.Options{})
	root, file := natsTestSchema(t)
	service := natsTestClient(t, url)
	order := natsTestEncode(t, file, `{"id":"17","status":"paid"}`, "shop.Order")
	wider := natsTestEncode(t, file, `{"id":"17","status":"paid","total":"12.34"}`, "shop.OrderV2")
	if _, err := service.Subscribe("orders.*", func(msg *nats.Msg) {
		reply := nats.NewMsg(msg.Reply)
		switch msg.Subject {
		case "orders.get":
			got, err := file.Decode(msg.Data, "shop.GetOrder")
			if err != nil || string(got.JSON) != `{"id":"17"}` {
				reply.Header.Set("Nats-Service-Error", fmt.Sprintf("got %s, %v", got.JSON, err))
			}
			reply.Data = order
		case "orders.wider":
			reply.Data = wider
		case "orders.broken":
			reply.Data = []byte("not protobuf")
		case "orders.failed":
			reply.Header.Set("Nats-Service-Error", "no such order")
			reply.Header.Set("Nats-Service-Error-Code", "404")
			reply.Data = []byte("plain text")
		case "orders.empty":
			if len(msg.Data) != 0 {
				reply.Header.Set("Nats-Service-Error", "expected an empty message")
			}
		}
		_ = service.PublishMsg(reply)
	}); err != nil {
		t.Fatal(err)
	}
	_ = service.Flush()
	send := func(subject, body string, change func(*model.NatsRequest)) model.HttpResponse {
		request := model.NatsRequest{Subject: subject, Format: "protobuf", SchemaPath: "order.proto", SchemaMessage: "shop.GetOrder", ReplyMessage: "shop.Order"}
		if change != nil {
			change(&request)
		}
		req := natsCall(url, body, request)
		req.FileRoot = root
		return executeNats(t.Context(), req, nil)
	}

	resp := send("orders.get", `{"id":17}`, nil)
	if resp.Error != "" || resp.StatusCode != 200 || resp.Body != `{"id":"17","status":"paid"}` || resp.BodyIsBinary || len(resp.Warnings) != 0 {
		t.Fatalf("reply: %+v", resp)
	}
	if resp = send("orders.get", `{"id":17}`, func(n *model.NatsRequest) { n.ReplyMessage = "" }); resp.Error != "" || resp.Body != string(order) {
		t.Fatalf("a reply without a type was changed: %+v", resp)
	}
	if resp = send("orders.wider", `{}`, nil); resp.Body != `{"id":"17","status":"paid"}` || len(resp.Warnings) != 1 || !strings.Contains(resp.Warnings[0], "no field 3") {
		t.Fatalf("unknown field: %+v", resp)
	}
	if resp = send("orders.failed", `{}`, nil); resp.StatusCode != 404 || resp.Body != "plain text" {
		t.Fatalf("service error: %+v", resp)
	}
	if resp = send("orders.empty", "", nil); resp.Error != "" || resp.StatusCode != 200 || resp.Body != `{"id":"0","status":""}` {
		t.Fatalf("empty message: %+v", resp)
	}
	resp = send("orders.get", `{"id":17}`, func(n *model.NatsRequest) { n.Replies, n.ReplyWaitMs = "all", "300" })
	if replies := natsReceived(t, resp); len(replies) != 1 || *replies[0].Value != `{"id":"17","status":"paid"}` || replies[0].Schema != "shop.Order" {
		t.Fatalf("all replies: %+v", resp)
	}

	for name, test := range map[string]struct {
		subject, body, want string
		change              func(*model.NatsRequest)
	}{
		"broken reply":  {"orders.broken", `{}`, "Reply type to Not decoded", nil},
		"unknown field": {"orders.get", `{"nope":1}`, "the message was not sent", nil},
		"no type":       {"orders.get", `{}`, "choose shop.GetOrder or shop.Order", func(n *model.NatsRequest) { n.SchemaMessage = "" }},
		"no reply type": {"orders.get", `{}`, "the reply type is wrong", func(n *model.NatsRequest) { n.ReplyMessage = "shop.Missing" }},
		"no file":       {"orders.get", `{}`, "choose the .proto file", func(n *model.NatsRequest) { n.SchemaPath = "" }},
		"absent file":   {"orders.get", `{}`, "does not exist", func(n *model.NatsRequest) { n.SchemaPath = "absent.proto" }},
		"wrong file":    {"orders.get", `{}`, ".proto file only", func(n *model.NatsRequest) { n.SchemaPath = "order.avsc" }},
	} {
		if resp := send(test.subject, test.body, test.change); !strings.Contains(resp.Error, test.want) || resp.StatusCode != 0 {
			t.Errorf("%s: %+v", name, resp)
		}
	}
}

func TestNatsProtobufPublishAndRead(t *testing.T) {
	t.Parallel()
	url := natsTestServer(t, &server.Options{JetStream: true})
	root, _ := natsTestSchema(t)
	client := natsTestClient(t, url)
	natsTestStream(t, client, jetstream.StreamConfig{Name: "ORDERS", Subjects: []string{"orders.*"}}, 0)
	natsTestStream(t, client, jetstream.StreamConfig{Name: "JOBS", Subjects: []string{"jobs.*"}, Retention: jetstream.WorkQueuePolicy}, 0)
	for _, stream := range []struct{ name, subject string }{{"ORDERS", "orders.created"}, {"JOBS", "jobs.created"}} {
		publish := natsCall(url, `{"id":"{{id}}","status":"new"}`, model.NatsRequest{Mode: "publish", JetStream: true, Subject: stream.subject, Format: "protobuf", SchemaPath: "{{schema}}", SchemaMessage: "shop.{{type}}", ReplyMessage: "ignored.when.publishing"})
		publish.Body = `{"id":"17","status":"new"}`
		publish.FileRoot = root
		publish, err := resolveHTTPRequestTemplates(publish, map[string]string{"schema": "order.proto", "type": "Order"})
		if err != nil {
			t.Fatal(err)
		}
		if resp := executeNats(t.Context(), publish, nil); resp.Status != "Stored" {
			t.Fatalf("publish: %+v", resp)
		}
		if err := client.Publish(stream.subject, []byte("\xffbroken")); err != nil {
			t.Fatal(err)
		}
		_ = client.Flush()
		read := natsCall(url, "", model.NatsRequest{Mode: "subscribe", Source: "stream", Stream: stream.name, StopAfter: "end", SchemaPath: "order.proto", SchemaMessage: "shop.Order"})
		read.FileRoot = root
		var scripted []string
		resp := executeNats(t.Context(), read, func(message natsMessage) { scripted = append(scripted, *message.Value) })
		messages := natsReceived(t, resp)
		if resp.Error != "" || len(messages) != 2 || len(scripted) != 2 || scripted[0] != `{"id":"17","status":"new"}` {
			t.Fatalf("%s: %+v %v", stream.name, resp, scripted)
		}
		if good := messages[0]; *good.Value != scripted[0] || good.Schema != "shop.Order" || good.Encoding != "" || good.Issue != "" || good.Size == len(*good.Value) {
			t.Errorf("%s decoded: %+v", stream.name, good)
		}
		if bad := messages[1]; bad.Encoding != "base64" || *bad.Value != "/2Jyb2tlbg==" || bad.Issue == "" || bad.Schema != "" {
			t.Errorf("%s undecodable: %+v", stream.name, bad)
		}
		read.Nats.SchemaMessage = ""
		if resp := executeNats(t.Context(), read, nil); !strings.Contains(resp.Error, "has several message types") {
			t.Errorf("no type: %+v", resp)
		}
	}
}

func TestNatsProtobufRunsFromCLI(t *testing.T) {
	t.Parallel()
	url := natsTestServer(t, &server.Options{})
	_, file := natsTestSchema(t)
	service := natsTestClient(t, url)
	order := natsTestEncode(t, file, `{"id":"17","status":"paid"}`, "shop.Order")
	if _, err := service.Subscribe("orders.get", func(msg *nats.Msg) { _ = msg.Respond(order) }); err != nil {
		t.Fatal(err)
	}
	_ = service.Flush()
	root := writeDefaultsWorkspace(t, url, "    settings: {}", "")
	if err := os.WriteFile(filepath.Join(root, "order.proto"), []byte(natsTestProto), 0o600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "workspaces/Demo/collections/Smoke/requests/GET-x.yml")
	data := fmt.Sprintf("version: 1\nrequest:\n  id: req\n  collectionId: col\n  name: Get order\n  requestType: nats\n  url: %s\n  bodyType: text\n  bodyContent: '{\"id\":17}'\n  nats:\n    subject: orders.get\n    format: protobuf\n    schemaPath: order.proto\n    schemaMessage: shop.GetOrder\n    replyMessage: shop.Order\n  testScriptJs: |\n    pm.test('Protobuf reply', () => pm.expect(pm.response.json().status).to.eql('paid'))\n", url)
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if status := runCLI(cliOptions{workspace: root, iterations: 1, reporters: []string{"json"}, stdout: &out, stderr: &out}); status != 0 || !strings.Contains(out.String(), "Protobuf reply") {
		t.Fatal(status, out.String())
	}
}

func TestNatsMessageOmitsSchemaFieldsWithoutASchema(t *testing.T) {
	encoded, err := json.Marshal(natsMessageView("a", "", nil, []byte("x")))
	if err != nil || strings.Contains(string(encoded), "schema") || strings.Contains(string(encoded), "issue") || strings.Contains(string(encoded), "raw") {
		t.Fatalf("%s %v", encoded, err)
	}
}
