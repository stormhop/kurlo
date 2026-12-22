package api

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/nats-io/jwt/v2"
	"github.com/nats-io/nats-server/v2/server"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/nats-io/nats.go/micro"
	"github.com/nats-io/nkeys"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func natsTestServer(t *testing.T, options *server.Options) string {
	t.Helper()
	options.Host, options.Port, options.NoLog, options.NoSigs = "127.0.0.1", -1, true, true
	if options.JetStream {
		options.StoreDir = t.TempDir()
	}
	broker, err := server.NewServer(options)
	if err != nil {
		t.Fatal(err)
	}
	go broker.Start()
	t.Cleanup(func() {
		broker.Shutdown()
		broker.WaitForShutdown()
	})
	if !broker.ReadyForConnections(5 * time.Second) {
		t.Fatal("NATS server did not start")
	}
	return broker.ClientURL()
}

func natsTestClient(t *testing.T, url string, options ...nats.Option) *nats.Conn {
	t.Helper()
	nc, err := nats.Connect(url, options...)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(nc.Close)
	return nc
}

func natsTestStream(t *testing.T, nc *nats.Conn, config jetstream.StreamConfig, messages int) jetstream.Stream {
	t.Helper()
	js, err := jetstream.New(nc)
	if err != nil {
		t.Fatal(err)
	}
	stream, err := js.CreateStream(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= messages; i++ {
		subject := strings.Replace(config.Subjects[0], "*", []string{"paid", "created"}[i%2], 1)
		if _, err := js.Publish(t.Context(), subject, fmt.Appendf(nil, `{"id":%d}`, i)); err != nil {
			t.Fatal(err)
		}
	}
	return stream
}

func natsCall(url, body string, request model.NatsRequest) model.HttpRequest {
	return model.HttpRequest{URL: url, TimeoutMs: 3000, Body: body, Nats: &request}
}

func natsReceived(t *testing.T, resp model.HttpResponse) []natsMessage {
	t.Helper()
	var messages []natsMessage
	if err := json.Unmarshal([]byte(resp.Body), &messages); err != nil {
		t.Fatalf("body %q: %v", resp.Body, err)
	}
	return messages
}

func natsSequences(messages []natsMessage) string {
	var out []string
	for _, message := range messages {
		out = append(out, message.Sequence)
	}
	return strings.Join(out, ",")
}

func TestNatsRequestReturnsTheReplyAndRunsTests(t *testing.T) {
	url := natsTestServer(t, &server.Options{})
	service := natsTestClient(t, url)
	if _, err := service.Subscribe("orders.get", func(msg *nats.Msg) {
		reply := nats.NewMsg(msg.Reply)
		reply.Header.Set("X-Trace", msg.Header.Get("X-Trace"))
		reply.Data = append([]byte(`{"echo":`), append(msg.Data, '}')...)
		_ = msg.RespondMsg(reply)
	}); err != nil {
		t.Fatal(err)
	}
	_ = service.Flush()
	req := natsCall(url, `{"id":17}`, model.NatsRequest{Subject: "wrong.subject"})
	req.Headers = []model.KeyValue{{Key: "X-Trace", Value: "abc", Enabled: true}}
	req.PreRequestScript = `pm.request.subject = "orders.get";`
	req.TestScript = `pm.test("reply", () => { pm.expect(pm.response.code).to.eql(200); pm.expect(pm.response.json().echo.id).to.eql(17); pm.expect(pm.response.headers.get("X-Trace")).to.eql("abc"); pm.expect(pm.request.subject).to.eql("orders.get"); });`
	resp := NewApp().SendRequest(req)
	if resp.Error != "" || resp.StatusCode != 200 || resp.Status != "Replied" || resp.NatsMessages {
		t.Fatalf("response: %+v", resp)
	}
	if len(resp.TestResult.Tests) != 1 || !resp.TestResult.Tests[0].Passed {
		t.Fatalf("tests: %+v", resp.TestResult)
	}
}

func TestNatsRequestSendsAnEmptyBodyByDefault(t *testing.T) {
	url := natsTestServer(t, &server.Options{})
	service := natsTestClient(t, url)
	if _, err := service.Subscribe("ping", func(msg *nats.Msg) { _ = msg.Respond(fmt.Appendf(nil, "%d", len(msg.Data))) }); err != nil {
		t.Fatal(err)
	}
	_ = service.Flush()
	if resp := NewApp().SendRequest(natsCall(url, "", model.NatsRequest{Subject: "ping"})); resp.Body != "0" || resp.Error != "" {
		t.Fatalf("response: %+v", resp)
	}
}

func TestNatsRequestExplainsMissingAndSilentServices(t *testing.T) {
	url := natsTestServer(t, &server.Options{})
	started := time.Now()
	missing := NewApp().SendRequest(natsCall(url, "", model.NatsRequest{Subject: "orders.get"}))
	if !strings.Contains(missing.Error, "nobody is listening on orders.get") || time.Since(started) > 2*time.Second {
		t.Fatalf("missing service: %q after %s", missing.Error, time.Since(started))
	}
	service := natsTestClient(t, url)
	if _, err := service.Subscribe("slow", func(*nats.Msg) {}); err != nil {
		t.Fatal(err)
	}
	_ = service.Flush()
	req := natsCall(url, "", model.NatsRequest{Subject: "slow"})
	req.TimeoutMs = 200
	if silent := NewApp().SendRequest(req); !strings.Contains(silent.Error, "no reply on slow within 200 ms") {
		t.Fatalf("silent service: %q", silent.Error)
	}
}

func TestNatsServiceErrorsAndDiscovery(t *testing.T) {
	url := natsTestServer(t, &server.Options{JetStream: true})
	nc := natsTestClient(t, url)
	service, err := micro.AddService(nc, micro.Config{Name: "orders", Version: "1.0.0", Description: "Order service"})
	if err != nil {
		t.Fatal(err)
	}
	if err := service.AddEndpoint("get", micro.HandlerFunc(func(r micro.Request) { _ = r.Error("404", "order not found", []byte(`{"id":17}`)) }), micro.WithEndpointSubject("orders.get")); err != nil {
		t.Fatal(err)
	}
	if err := service.AddEndpoint("odd", micro.HandlerFunc(func(r micro.Request) { _ = r.Error("E42", "odd code", nil) }), micro.WithEndpointSubject("orders.odd")); err != nil {
		t.Fatal(err)
	}
	natsTestStream(t, nc, jetstream.StreamConfig{Name: "EVENTS", Subjects: []string{"events.*"}}, 2)
	resp := NewApp().SendRequest(natsCall(url, "", model.NatsRequest{Subject: "orders.get"}))
	if resp.Error != "" || resp.StatusCode != 404 || resp.Status != "order not found" || resp.Body != `{"id":17}` {
		t.Fatalf("service error: %+v", resp)
	}
	if odd := NewApp().SendRequest(natsCall(url, "", model.NatsRequest{Subject: "orders.odd"})); odd.StatusCode != 500 || odd.Status != "odd code" {
		t.Fatalf("service error with a text code: %+v", odd)
	}
	found, err := NewApp().InspectNats(natsCall(url, "", model.NatsRequest{}))
	if err != nil || len(found.Endpoints) != 2 || found.Endpoints[0].Subject != "orders.get" || found.Endpoints[0].Service != "orders" {
		t.Fatalf("endpoints: %+v, %v", found, err)
	}
	if len(found.Streams) != 1 || found.Streams[0].Name != "EVENTS" || found.Streams[0].Messages != 2 || found.Version == "" {
		t.Fatalf("streams: %+v", found)
	}
}

func TestNatsCollectsEveryReply(t *testing.T) {
	url := natsTestServer(t, &server.Options{})
	for i := range 3 {
		service := natsTestClient(t, url)
		if _, err := service.Subscribe("who", func(msg *nats.Msg) { _ = msg.Respond(fmt.Appendf(nil, `{"node":%d}`, i)) }); err != nil {
			t.Fatal(err)
		}
		_ = service.Flush()
	}
	req := natsCall(url, "", model.NatsRequest{Subject: "who", Replies: "all", ReplyWaitMs: "300"})
	req.TestScript = `pm.test("three", () => pm.expect(pm.response.messages.length).to.eql(3));`
	resp := NewApp().SendRequest(req)
	if resp.Error != "" || !resp.NatsMessages || len(natsReceived(t, resp)) != 3 || !resp.TestResult.Tests[0].Passed {
		t.Fatalf("replies: %+v", resp)
	}
	req.Nats.Subject = "nobody"
	if none := NewApp().SendRequest(req); !strings.Contains(none.Error, "nobody is listening") {
		t.Fatalf("no replies: %q", none.Error)
	}
}

func TestNatsPublish(t *testing.T) {
	url := natsTestServer(t, &server.Options{JetStream: true, MaxPayload: 1024})
	nc := natsTestClient(t, url)
	natsTestStream(t, nc, jetstream.StreamConfig{Name: "ORDERS", Subjects: []string{"orders.*"}}, 0)
	app := NewApp()
	sent := app.SendRequest(natsCall(url, "hello", model.NatsRequest{Mode: "publish", Subject: "plain", Format: "text"}))
	if sent.Error != "" || sent.Status != "Sent" || sent.Body != `{"subject":"plain","size":5}` {
		t.Fatalf("core publish: %+v", sent)
	}
	stored := natsCall(url, `{"id":1}`, model.NatsRequest{Mode: "publish", Subject: "orders.created", JetStream: true, MessageID: "order-1"})
	first, second := app.SendRequest(stored), app.SendRequest(stored)
	if first.Status != "Stored" || first.Body != `{"subject":"orders.created","size":8,"stream":"ORDERS","sequence":1,"messageId":"order-1"}` {
		t.Fatalf("stored: %+v", first)
	}
	if !strings.Contains(second.Body, `"duplicate":true`) || !strings.Contains(second.Body, `"sequence":1`) {
		t.Fatalf("duplicate: %+v", second)
	}
	for name, test := range map[string]struct {
		request model.NatsRequest
		body    string
		want    string
	}{
		"no stream":     {model.NatsRequest{Mode: "publish", Subject: "other", JetStream: true}, "", "no JetStream stream stores other"},
		"wildcard":      {model.NatsRequest{Mode: "publish", Subject: "orders.*"}, "", "wildcard"},
		"empty subject": {model.NatsRequest{Mode: "publish"}, "", "enter a NATS subject"},
		"empty token":   {model.NatsRequest{Mode: "publish", Subject: "orders..x"}, "", "empty part"},
		"bad JSON":      {model.NatsRequest{Mode: "publish", Subject: "plain"}, "{", "must be valid JSON"},
		"too large":     {model.NatsRequest{Mode: "publish", Subject: "plain", Format: "text"}, strings.Repeat("x", 2000), "larger than the 1024 bytes"},
	} {
		if resp := app.SendRequest(natsCall(url, test.body, test.request)); !strings.Contains(resp.Error, test.want) || resp.StatusCode != 0 {
			t.Errorf("%s: %q (status %d)", name, resp.Error, resp.StatusCode)
		}
	}
}

func TestNatsReportsDeniedSubjects(t *testing.T) {
	allow := func(subjects ...string) *server.SubjectPermission { return &server.SubjectPermission{Allow: subjects} }
	url := natsTestServer(t, &server.Options{Users: []*server.User{{Username: "u", Password: "p", Permissions: &server.Permissions{Publish: allow("ok"), Subscribe: allow("ok", "_MINE.>")}}, {Username: "service", Password: "p"}}})
	service := natsTestClient(t, url, nats.UserInfo("service", "p"))
	if _, err := service.Subscribe("ok", func(msg *nats.Msg) { _ = msg.Respond([]byte("fine")) }); err != nil {
		t.Fatal(err)
	}
	_ = service.Flush()
	run := func(request model.NatsRequest) model.HttpResponse {
		req := natsCall(url, "", request)
		req.Auth = model.AuthConfig{Type: "basic", Username: "u", Password: "p"}
		return NewApp().SendRequest(req)
	}
	started := time.Now()
	for name, request := range map[string]model.NatsRequest{
		"publish":   {Mode: "publish", Subject: "secret"},
		"request":   {Subject: "secret", InboxPrefix: "_MINE"},
		"subscribe": {Mode: "subscribe", Subjects: []string{"secret"}},
	} {
		if resp := run(request); !strings.Contains(resp.Error, "not allowed to use this subject") {
			t.Errorf("%s: %+v", name, resp)
		}
	}
	if resp := run(model.NatsRequest{Subject: "ok"}); !strings.Contains(resp.Error, "Inbox prefix") {
		t.Errorf("denied inbox: %q", resp.Error)
	}
	if time.Since(started) > 2500*time.Millisecond {
		t.Errorf("a denied subject waited for the timeout: %s", time.Since(started))
	}
	if resp := run(model.NatsRequest{Subject: "ok", InboxPrefix: "_MINE"}); resp.Body != "fine" {
		t.Errorf("custom inbox: %+v", resp)
	}
}

func TestNatsAuthentication(t *testing.T) {
	pair, _ := nkeys.CreateUser()
	public, _ := pair.PublicKey()
	seed, _ := pair.Seed()
	other, _ := nkeys.CreateUser()
	otherSeed, _ := other.Seed()
	nkeyURL := natsTestServer(t, &server.Options{Nkeys: []*server.NkeyUser{{Nkey: public}}})
	tokenURL := natsTestServer(t, &server.Options{Authorization: "s3cret-token"})
	publish := func(url string, auth model.AuthConfig) string {
		req := natsCall(url, "", model.NatsRequest{Mode: "publish", Subject: "a"})
		req.Auth = auth
		return NewApp().SendRequest(req).Error
	}
	for name, test := range map[string]struct {
		url  string
		auth model.AuthConfig
		want string
	}{
		"nkey":         {nkeyURL, model.AuthConfig{Type: "nkey", NatsSeed: string(seed)}, ""},
		"other nkey":   {nkeyURL, model.AuthConfig{Type: "nkey", NatsSeed: string(otherSeed)}, "rejected the sign-in"},
		"broken nkey":  {nkeyURL, model.AuthConfig{Type: "nkey", NatsSeed: "SUBROKEN"}, "NKey seed is not valid"},
		"token":        {tokenURL, model.AuthConfig{Type: "bearer", Token: "s3cret-token"}, ""},
		"no auth":      {tokenURL, model.AuthConfig{Type: "none"}, "requires sign-in"},
		"unsupported":  {tokenURL, model.AuthConfig{Type: "apikey", KeyValue: "x"}, "does not support this auth type"},
		"missing file": {tokenURL, model.AuthConfig{Type: "natscreds", NatsCredentials: "missing.creds"}, "could not read the credentials file"},
	} {
		got := publish(test.url, test.auth)
		if (test.want == "") != (got == "") || !strings.Contains(got, test.want) {
			t.Errorf("%s: %q", name, got)
		}
		if strings.Contains(got, "s3cret-token") || strings.Contains(got, string(otherSeed)) {
			t.Errorf("%s leaks a secret: %q", name, got)
		}
	}
}

func TestNatsCredentialsFromAFileAndAVariable(t *testing.T) {
	operator, _ := nkeys.CreateOperator()
	operatorKey, _ := operator.PublicKey()
	account, _ := nkeys.CreateAccount()
	accountKey, _ := account.PublicKey()
	user, _ := nkeys.CreateUser()
	userKey, _ := user.PublicKey()
	userSeed, _ := user.Seed()
	operatorToken, err := jwt.NewOperatorClaims(operatorKey).Encode(operator)
	if err != nil {
		t.Fatal(err)
	}
	operatorClaims, _ := jwt.DecodeOperatorClaims(operatorToken)
	accountToken, err := jwt.NewAccountClaims(accountKey).Encode(operator)
	if err != nil {
		t.Fatal(err)
	}
	userToken, err := jwt.NewUserClaims(userKey).Encode(account)
	if err != nil {
		t.Fatal(err)
	}
	creds, err := jwt.FormatUserConfig(userToken, userSeed)
	if err != nil {
		t.Fatal(err)
	}
	resolver := &server.MemAccResolver{}
	_ = resolver.Store(accountKey, accountToken)
	url := natsTestServer(t, &server.Options{TrustedOperators: []*jwt.OperatorClaims{operatorClaims}, AccountResolver: resolver})
	path := filepath.Join(t.TempDir(), "user.creds")
	if err := os.WriteFile(path, creds, 0600); err != nil {
		t.Fatal(err)
	}
	req := natsCall(url, "", model.NatsRequest{Mode: "publish", Subject: "a"})
	req.Auth = model.AuthConfig{Type: "natscreds", NatsCredentials: path}
	if resp := NewApp().SendRequest(req); resp.Error != "" {
		t.Fatalf("credentials file: %q", resp.Error)
	}
	req.Auth.NatsCredentials = "{{creds}}"
	req.ResolveTemplates, req.TemplateValues = true, map[string]string{"creds": string(creds)}
	req.TestScript = `console.log(pm.variables.replaceIn("{{creds}}") || "` + string(userSeed) + `");`
	resp := NewApp().SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("credentials in a variable: %q", resp.Error)
	}
	if strings.Contains(strings.Join(resp.TestResult.Logs, "\n"), string(userSeed)) {
		t.Fatalf("the seed reached the log: %v", resp.TestResult.Logs)
	}
}

func TestNatsListensToLiveSubjects(t *testing.T) {
	url := natsTestServer(t, &server.Options{})
	nc := natsTestClient(t, url)
	stop := make(chan struct{})
	t.Cleanup(func() { close(stop) })
	go func() {
		for i := 0; ; i++ {
			select {
			case <-stop:
				return
			case <-time.After(5 * time.Millisecond):
				_ = nc.Publish("orders.created", fmt.Appendf(nil, `{"id":%d}`, i))
				_ = nc.Publish("ignored", []byte("x"))
			}
		}
	}()
	req := natsCall(url, "", model.NatsRequest{Mode: "subscribe", Subjects: []string{"orders.>", ""}, StopAfter: "records", StopValue: "3", OnMessage: `pm.test(pm.message.subject, () => pm.expect(pm.message.value.id).to.be.a("number"));`})
	req.TestScript = `pm.test("reason", () => pm.expect(pm.response.reason).to.eql("records"));`
	resp := NewApp().SendRequest(req)
	messages := natsReceived(t, resp)
	if resp.Error != "" || len(messages) != 3 || messages[0].Subject != "orders.created" || resp.NatsStopReason != "records" {
		t.Fatalf("live: %+v", resp)
	}
	if len(resp.TestResult.Tests) != 4 {
		t.Fatalf("tests: %+v", resp.TestResult)
	}
	for _, test := range resp.TestResult.Tests {
		if !test.Passed {
			t.Fatalf("test failed: %+v", test)
		}
	}
	idle := natsCall(url, "", model.NatsRequest{Mode: "subscribe", Subjects: []string{"quiet"}, StopAfter: "idle", StopValue: "100"})
	if resp := NewApp().SendRequest(idle); resp.Error != "" || resp.NatsStopReason != "idle" || resp.Body != "[]" {
		t.Fatalf("idle: %+v", resp)
	}
	unattended := natsCall(url, "", model.NatsRequest{Mode: "subscribe", Subjects: []string{"quiet"}, StopAfter: "records", StopValue: "1"})
	unattended.TimeoutMs = 150
	if resp := NewApp().SendRequest(unattended); resp.NatsStopReason != "timeout" {
		t.Fatalf("unattended: %+v", resp)
	}
}

func TestNatsReadsAStreamWithoutChangingIt(t *testing.T) {
	url := natsTestServer(t, &server.Options{JetStream: true})
	nc := natsTestClient(t, url)
	limits := natsTestStream(t, nc, jetstream.StreamConfig{Name: "LIMITS", Subjects: []string{"limits.*"}}, 6)
	queue := natsTestStream(t, nc, jetstream.StreamConfig{Name: "QUEUE", Subjects: []string{"queue.*"}, Retention: jetstream.WorkQueuePolicy}, 6)
	natsTestStream(t, nc, jetstream.StreamConfig{Name: "EMPTY", Subjects: []string{"empty.*"}}, 0)
	if err := queue.DeleteMsg(t.Context(), 2); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name    string
		request model.NatsRequest
		want    string
	}{
		{"all", model.NatsRequest{Stream: "LIMITS"}, "1,2,3,4,5,6"},
		{"filter", model.NatsRequest{Stream: "LIMITS", Subjects: []string{"limits.created"}}, "1,3,5"},
		{"last", model.NatsRequest{Stream: "LIMITS", StartFrom: "last", StartValue: "2"}, "5,6"},
		{"sequence", model.NatsRequest{Stream: "LIMITS", StartFrom: "sequence", StartValue: "4"}, "4,5,6"},
		{"per subject", model.NatsRequest{Stream: "LIMITS", StartFrom: "lastPerSubject"}, "5,6"},
		{"time", model.NatsRequest{Stream: "LIMITS", StartFrom: "time", StartValue: "2020-01-01T00:00:00Z"}, "1,2,3,4,5,6"},
		{"new", model.NatsRequest{Stream: "LIMITS", StartFrom: "new"}, ""},
		{"empty", model.NatsRequest{Stream: "EMPTY"}, ""},
		{"queue", model.NatsRequest{Stream: "QUEUE"}, "1,3,4,5,6"},
		{"queue filters", model.NatsRequest{Stream: "QUEUE", Subjects: []string{"queue.paid", "queue.created"}}, "1,3,4,5,6"},
		{"queue filter", model.NatsRequest{Stream: "QUEUE", Subjects: []string{"queue.paid"}}, "4,6"},
		{"queue last", model.NatsRequest{Stream: "QUEUE", StartFrom: "last", StartValue: "2"}, "5,6"},
		{"queue new", model.NatsRequest{Stream: "QUEUE", StartFrom: "new"}, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			test.request.Mode, test.request.Source, test.request.StopAfter = "subscribe", "stream", "end"
			resp := NewApp().SendRequest(natsCall(url, "", test.request))
			if got := natsSequences(natsReceived(t, resp)); resp.Error != "" || got != test.want || resp.NatsStopReason != "end" {
				t.Fatalf("got %q, want %q: reason %q, error %q", got, test.want, resp.NatsStopReason, resp.Error)
			}
		})
	}
	for stream, want := range map[jetstream.Stream]uint64{limits: 6, queue: 5} {
		info, err := stream.Info(t.Context())
		if err != nil || info.State.Msgs != want || info.State.Consumers != 0 {
			t.Fatalf("%s after reading: %+v, %v", info.Config.Name, info.State, err)
		}
	}
	missing := NewApp().SendRequest(natsCall(url, "", model.NatsRequest{Mode: "subscribe", Source: "stream", Stream: "NOPE", StopAfter: "end"}))
	if !strings.Contains(missing.Error, `stream "NOPE" does not exist`) {
		t.Fatalf("missing stream: %q", missing.Error)
	}
}

func TestNatsKeepsWhatArrivedWhenStopped(t *testing.T) {
	url := natsTestServer(t, &server.Options{JetStream: true})
	natsTestStream(t, natsTestClient(t, url), jetstream.StreamConfig{Name: "S", Subjects: []string{"s.*"}}, 3)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	seen := 0
	ctx = context.WithValue(ctx, natsStreamKey{}, func(messages []natsMessage) {
		if seen += len(messages); seen == 3 {
			cancel()
		}
	})
	resp := executeNats(ctx, natsCall(url, "", model.NatsRequest{Mode: "subscribe", Source: "stream", Stream: "S", StopAfter: "records", StopValue: "10"}), nil)
	if len(natsReceived(t, resp)) != 3 || resp.Error == "" {
		t.Fatalf("stopped: %+v", resp)
	}
}

func TestNatsConnectionErrors(t *testing.T) {
	t.Parallel()
	silent, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer silent.Close()
	closed, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closedAddr := closed.Addr().String()
	_ = closed.Close()
	for url, want := range map[string]string{
		silent.Addr().String():  "did not answer within 300 ms",
		"nats://" + closedAddr:  "could not connect to the NATS server",
		"http://localhost:4222": "use nats://",
		"":                      "must be an address",
		"nats://a:1,ws://b:2":   "either WebSocket or plain",
	} {
		req := natsCall(url, "", model.NatsRequest{Mode: "publish", Subject: "a"})
		req.TimeoutMs = 300
		if resp := NewApp().SendRequest(req); !strings.Contains(resp.Error, want) {
			t.Errorf("%q: %q", url, resp.Error)
		}
	}
	servers, secure, err := natsServers("localhost, tls://b.example")
	if err != nil || !secure || strings.Join(servers, " ") != "nats://localhost:4222 tls://b.example:4222" {
		t.Fatalf("servers: %v %v %v", servers, secure, err)
	}
}

func TestNatsTemplateDoesNotMutateSavedSubjects(t *testing.T) {
	saved := &model.NatsRequest{Subject: "{{a}}", Subjects: []string{"{{a}}.>"}}
	resolved, err := resolveHTTPRequestTemplates(model.HttpRequest{Nats: saved, BodyType: "json"}, map[string]string{"a": "orders"})
	if err != nil || resolved.Nats.Subject != "orders" || resolved.Nats.Subjects[0] != "orders.>" || saved.Subjects[0] != "{{a}}.>" {
		t.Fatalf("resolved %+v saved %+v: %v", resolved.Nats, saved, err)
	}
}

func TestNatsOverTLS(t *testing.T) {
	serverTLS, roots, client := natsTestCertificates(t)
	serverTLS.ClientCAs, serverTLS.ClientAuth = roots, tls.RequireAndVerifyClientCert
	url := natsTestServer(t, &server.Options{TLSConfig: serverTLS, TLSTimeout: 2})
	plain := natsTestServer(t, &server.Options{})
	publish := func(url string, change func(*model.HttpRequest)) string {
		req := natsCall(url, "", model.NatsRequest{Mode: "publish", Subject: "a"})
		change(&req)
		return NewApp().SendRequest(req).Error
	}
	withClient := func(req *model.HttpRequest) { req.ClientCertPath, req.ClientKeyPath = client[0], client[1] }
	for _, scheme := range []string{"nats://", "tls://"} {
		if got := publish(strings.Replace(url, "nats://", scheme, 1), withClient); got != "" {
			t.Errorf("%s with a client certificate: %q", scheme, got)
		}
		if got := publish(strings.Replace(url, "nats://", scheme, 1), func(*model.HttpRequest) {}); got == "" {
			t.Errorf("%s connected without the required client certificate", scheme)
		}
	}
	if got := publish(url, func(req *model.HttpRequest) { withClient(req); req.EnableSSLVerification = true }); !strings.Contains(got, "certificate") {
		t.Errorf("an unknown certificate authority was accepted: %q", got)
	}
	if got := publish(strings.Replace(plain, "nats://", "tls://", 1), func(*model.HttpRequest) {}); !strings.Contains(got, "does not offer TLS") {
		t.Errorf("TLS on a plain server: %q", got)
	}
	if got := publish(plain, withClient); got != "" {
		t.Errorf("a client certificate broke a plain connection: %q", got)
	}
}

func natsTestCertificates(t *testing.T) (*tls.Config, *x509.CertPool, [2]string) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "localhost"}, NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour), IsCA: true, BasicConstraintsValid: true,
		KeyUsage: x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth, x509.ExtKeyUsageClientAuth}, IPAddresses: []net.IP{net.ParseIP("127.0.0.1")}}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	keyDER, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyPEM := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: keyDER})
	dir := t.TempDir()
	paths := [2]string{filepath.Join(dir, "client.pem"), filepath.Join(dir, "client.key")}
	for i, data := range [][]byte{certPEM, keyPEM} {
		if err := os.WriteFile(paths[i], data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	pair, err := tls.X509KeyPair(certPEM, keyPEM)
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AppendCertsFromPEM(certPEM)
	return &tls.Config{Certificates: []tls.Certificate{pair}}, roots, paths
}

func TestNatsSavedRequestRunsFromCLI(t *testing.T) {
	t.Parallel()
	url := natsTestServer(t, &server.Options{JetStream: true})
	natsTestStream(t, natsTestClient(t, url), jetstream.StreamConfig{Name: "ORDERS", Subjects: []string{"orders.*"}}, 2)
	root := writeDefaultsWorkspace(t, url, "    settings: {}", "")
	path := filepath.Join(root, "workspaces/Demo/collections/Smoke/requests/GET-x.yml")
	data := fmt.Sprintf("version: 1\nrequest:\n  id: req\n  collectionId: col\n  name: NATS smoke\n  requestType: nats\n  url: %s\n  nats:\n    mode: subscribe\n    source: stream\n    stream: ORDERS\n    stopAfter: end\n  testScriptJs: |\n    pm.test('CLI NATS stream', () => pm.expect(pm.response.messages.length).to.eql(2))\n", url)
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if status := runCLI(cliOptions{workspace: root, iterations: 1, reporters: []string{"json"}, stdout: &out, stderr: &out}); status != 0 || !strings.Contains(out.String(), "CLI NATS stream") {
		t.Fatal(status, out.String())
	}
}

func TestNatsRequestThroughMCP(t *testing.T) {
	t.Parallel()
	url := natsTestServer(t, &server.Options{})
	service := natsTestClient(t, url)
	if _, err := service.Subscribe("orders.get", func(msg *nats.Msg) { _ = msg.Respond([]byte(`{"status":"paid"}`)) }); err != nil {
		t.Fatal(err)
	}
	_ = service.Flush()
	root := writeDefaultsWorkspace(t, url, "    settings: {}", "")
	path := filepath.Join(root, "workspaces/Demo/collections/Smoke/requests/GET-x.yml")
	data := fmt.Sprintf("version: 1\nrequest:\n  id: req\n  collectionId: col\n  name: Get order\n  requestType: nats\n  url: %s\n  nats:\n    subject: orders.get\n", url)
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	session := newMCPServer(mcpServerOptions{workspace: root}, io.Discard)
	call := func(tool func(json.RawMessage) (any, error)) (string, error) {
		result, err := tool(json.RawMessage(`{"request":"req"}`))
		text, _ := json.Marshal(result)
		return string(text), err
	}
	detail, err := call(func(args json.RawMessage) (any, error) { return session.toolGetRequest(t.Context(), args) })
	if err != nil || !strings.Contains(detail, `"subject":"orders.get"`) || !strings.Contains(detail, `"runnable":true`) {
		t.Fatalf("details: %s, %v", detail, err)
	}
	ran, err := call(func(args json.RawMessage) (any, error) { return session.toolRunRequest(t.Context(), args) })
	if err != nil || !strings.Contains(ran, "paid") {
		t.Fatalf("run: %s, %v", ran, err)
	}
}
