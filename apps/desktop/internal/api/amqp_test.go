package api

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func amqpTestBroker(t *testing.T) (string, *amqp.Channel) {
	t.Helper()
	broker := os.Getenv("KURLO_TEST_AMQP_URL")
	if broker == "" {
		t.Skip("set KURLO_TEST_AMQP_URL to run against RabbitMQ")
	}
	conn, err := amqp.Dial(broker)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	ch, err := conn.Channel()
	if err != nil {
		t.Fatal(err)
	}
	return broker, ch
}

func amqpTestQueue(t *testing.T, ch *amqp.Channel, kind string, messages int) string {
	t.Helper()
	name := "kurlo-test-" + randomUUID()
	if _, err := ch.QueueDeclare(name, true, false, false, false, amqp.Table{"x-queue-type": kind}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = ch.QueueDelete(name, false, false, false) })
	if err := ch.Confirm(false); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= messages; i++ {
		confirm, err := ch.PublishWithDeferredConfirm("", name, true, false, amqp.Publishing{Body: fmt.Appendf(nil, `{"id":%d}`, i), DeliveryMode: amqp.Persistent})
		if err != nil || !confirm.Wait() {
			t.Fatalf("message %d: %v", i, err)
		}
	}
	return name
}

func amqpTestExchange(t *testing.T, ch *amqp.Channel, kind string) string {
	t.Helper()
	name := "kurlo-test-" + randomUUID()
	if err := ch.ExchangeDeclare(name, kind, false, true, false, false, nil); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ch.ExchangeDelete(name, false, false) })
	return name
}

func amqpTestService(t *testing.T, ch *amqp.Channel, reply func(amqp.Delivery) *amqp.Publishing) string {
	t.Helper()
	name := "kurlo-test-" + randomUUID()
	if _, err := ch.QueueDeclare(name, false, true, true, false, nil); err != nil {
		t.Fatal(err)
	}
	requests, err := ch.Consume(name, "", true, false, false, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	go func() {
		for request := range requests {
			if answer := reply(request); answer != nil {
				_ = ch.Publish("", request.ReplyTo, false, false, *answer)
			}
		}
	}()
	return name
}

func amqpCall(url, body string, request model.AmqpRequest) model.HttpRequest {
	return model.HttpRequest{URL: url, TimeoutMs: 3000, Body: body, Amqp: &request}
}

func amqpReceived(t *testing.T, resp model.HttpResponse) []amqpMessage {
	t.Helper()
	var messages []amqpMessage
	if err := json.Unmarshal([]byte(resp.Body), &messages); err != nil {
		t.Fatalf("body %q: %v", resp.Body, err)
	}
	return messages
}

func amqpValues(messages []amqpMessage) string {
	var values []string
	for _, message := range messages {
		values = append(values, *message.Value)
	}
	return strings.Join(values, " ")
}

func amqpWaitReady(t *testing.T, ch *amqp.Channel, queue string, want int) {
	t.Helper()
	got := -1
	for range 100 {
		found, err := ch.QueueDeclarePassive(queue, true, false, false, false, nil)
		if err != nil {
			t.Fatal(err)
		}
		if got = found.Messages; got == want {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("queue holds %d messages, want %d", got, want)
}

func requirePassed(t *testing.T, resp model.HttpResponse, count int) {
	t.Helper()
	if resp.Error != "" || resp.TestResult.Error != "" || len(resp.TestResult.Tests) != count {
		t.Fatalf("response: %+v", resp)
	}
	for _, test := range resp.TestResult.Tests {
		if !test.Passed {
			t.Fatalf("test failed: %+v", test)
		}
	}
}

func TestAmqpPublishesWithPropertiesAndHeaders(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	exchange := amqpTestExchange(t, ch, "topic")
	queue := amqpTestQueue(t, ch, "classic", 0)
	if err := ch.QueueBind(queue, "orders.*", exchange, false, nil); err != nil {
		t.Fatal(err)
	}
	req := amqpCall(broker, `{"id":17}`, model.AmqpRequest{Exchange: exchange, RoutingKey: "wrong", MessageID: "m-1", CorrelationID: "c-1", MessageType: "OrderCreated", Expiration: "60000", Priority: "4", AppID: "kurlo"})
	req.Headers = []model.KeyValue{{Key: "x-trace", Value: "abc", Enabled: true}, {Key: "off", Value: "1"}}
	req.PreRequestScript = `pm.request.routingKey = "orders.created";`
	req.TestScript = `pm.test("accepted", () => { pm.expect(pm.response.code).to.eql(200); pm.expect(pm.response.json().routingKey).to.eql("orders.created"); });`
	resp := NewApp().SendRequest(req)
	requirePassed(t, resp, 1)
	if resp.Status != "Accepted" || resp.AmqpMessages {
		t.Fatalf("response: %+v", resp)
	}
	got, ok, err := ch.Get(queue, true)
	if err != nil || !ok {
		t.Fatal(ok, err)
	}
	if string(got.Body) != `{"id":17}` || got.ContentType != "application/json" || got.DeliveryMode != amqp.Persistent || got.MessageId != "m-1" || got.CorrelationId != "c-1" || got.Type != "OrderCreated" || got.Expiration != "60000" || got.Priority != 4 || got.AppId != "kurlo" || got.Headers["x-trace"] != "abc" || len(got.Headers) != 1 {
		t.Fatalf("message: %+v", got)
	}
}

func TestAmqpExplainsWhyAMessageWasNotDelivered(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	exchange := amqpTestExchange(t, ch, "direct")
	for _, mode := range []string{"publish", "request"} {
		for want, request := range map[string]model.AmqpRequest{
			`no queue is bound to exchange "` + exchange: {Exchange: exchange, RoutingKey: "nobody"},
			`no queue is named "kurlo-missing"`:          {RoutingKey: "kurlo-missing"},
			"the broker has no exchange 'kurlo-missing'": {Exchange: "kurlo-missing", RoutingKey: "a"},
		} {
			request.Mode = mode
			started := time.Now()
			if resp := NewApp().SendRequest(amqpCall(broker, "", request)); !strings.Contains(resp.Error, want) {
				t.Errorf("%s: %q, want %q", mode, resp.Error, want)
			}
			if elapsed := time.Since(started); elapsed > 2*time.Second {
				t.Errorf("%s %q took %s", mode, want, elapsed)
			}
		}
	}
}

func TestAmqpRequestReturnsTheReply(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	echo := amqpTestService(t, ch, func(d amqp.Delivery) *amqp.Publishing {
		return &amqp.Publishing{CorrelationId: d.CorrelationId, ContentType: "application/json", Headers: amqp.Table{"attempt": int32(2)}, Body: append([]byte(`{"echo":`), append(d.Body, '}')...)}
	})
	req := amqpCall(broker, `{"id":17}`, model.AmqpRequest{Mode: "request", RoutingKey: echo})
	req.TestScript = `pm.test("reply", () => { pm.expect(pm.response.json().echo.id).to.eql(17); pm.expect(pm.response.headers.get("attempt")).to.eql("2"); pm.expect(pm.response.headers.get("Content-Type")).to.eql("application/json"); });`
	resp := NewApp().SendRequest(req)
	requirePassed(t, resp, 1)
	if resp.Status != "Replied" || resp.StatusCode != 200 || len(resp.Warnings) != 0 {
		t.Fatalf("response: %+v", resp)
	}
	silent := amqpTestService(t, ch, func(amqp.Delivery) *amqp.Publishing { return nil })
	foreign := amqpTestService(t, ch, func(amqp.Delivery) *amqp.Publishing { return &amqp.Publishing{CorrelationId: "other"} })
	for queue, want := range map[string]string{silent: "no reply within 300 ms", foreign: "another correlation-id"} {
		req := amqpCall(broker, "", model.AmqpRequest{Mode: "request", RoutingKey: queue})
		req.TimeoutMs = 300
		if resp := NewApp().SendRequest(req); !strings.Contains(resp.Error, want) {
			t.Errorf("%q, want %q", resp.Error, want)
		}
	}
	careless := amqpTestService(t, ch, func(amqp.Delivery) *amqp.Publishing { return &amqp.Publishing{Body: []byte("ok")} })
	if resp := NewApp().SendRequest(amqpCall(broker, "", model.AmqpRequest{Mode: "request", RoutingKey: careless})); resp.Body != "ok" || len(resp.Warnings) != 1 {
		t.Fatalf("reply without correlation-id: %+v", resp)
	}
}

func TestAmqpListensToAnExchangeWithoutTakingMessages(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	exchange := amqpTestExchange(t, ch, "topic")
	service := amqpTestQueue(t, ch, "classic", 0)
	if err := ch.QueueBind(service, "#", exchange, false, nil); err != nil {
		t.Fatal(err)
	}
	stop, stopped := make(chan struct{}), make(chan int)
	go func() {
		for sent := 0; ; sent++ {
			select {
			case <-stop:
				stopped <- sent
				return
			case <-time.After(5 * time.Millisecond):
				_ = ch.Publish(exchange, []string{"orders.paid", "ignored"}[sent%2], false, false, amqp.Publishing{Type: "Paid", Body: fmt.Appendf(nil, `{"id":%d}`, sent)})
			}
		}
	}()
	req := amqpCall(broker, "", model.AmqpRequest{Mode: "consume", Exchange: exchange, BindingKeys: []string{"orders.*", ""}, StopValue: "3", QueuePrefix: "kurlo-test-", OnMessage: `pm.test(pm.message.routingKey, () => { pm.expect(pm.message.value.id).to.be.a("number"); pm.expect(pm.message.properties.type).to.eql("Paid"); });`})
	req.TestScript = `pm.test("reason", () => { pm.expect(pm.response.reason).to.eql("records"); pm.expect(pm.response.messages.length).to.eql(3); });`
	resp := NewApp().SendRequest(req)
	close(stop)
	sent := <-stopped
	requirePassed(t, resp, 4)
	for _, message := range amqpReceived(t, resp) {
		if message.RoutingKey != "orders.paid" || message.Exchange != exchange {
			t.Fatalf("message: %+v", message)
		}
	}
	amqpWaitReady(t, ch, service, sent)
	for reason, request := range map[string]model.AmqpRequest{"idle": {StopAfter: "idle", StopValue: "100"}, "duration": {StopAfter: "duration", StopValue: "100"}, "timeout": {StopAfter: "records", StopValue: "1"}} {
		request.Mode, request.Exchange = "consume", exchange
		req := amqpCall(broker, "", request)
		req.TimeoutMs = 300
		if resp := NewApp().SendRequest(req); resp.Error != "" || resp.AmqpStopReason != reason || resp.Body != "[]" {
			t.Fatalf("%s: %+v", reason, resp)
		}
	}
	missing := NewApp().SendRequest(amqpCall(broker, "", model.AmqpRequest{Mode: "consume", Exchange: "kurlo-missing"}))
	if !strings.Contains(missing.Error, "no exchange 'kurlo-missing'") {
		t.Fatalf("missing exchange: %q", missing.Error)
	}
}

func TestAmqpBrowsingReturnsMessagesInOrder(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	for _, kind := range []string{"classic", "quorum"} {
		queue := amqpTestQueue(t, ch, kind, 5)
		browse := func(request model.AmqpRequest) model.HttpResponse {
			request.Mode, request.Source, request.Queue = "consume", "queue", queue
			resp := NewApp().SendRequest(amqpCall(broker, "", request))
			if resp.Error != "" {
				t.Fatalf("%s: %q", kind, resp.Error)
			}
			amqpWaitReady(t, ch, queue, 5)
			return resp
		}
		part := browse(model.AmqpRequest{StopValue: "2"})
		if got := amqpValues(amqpReceived(t, part)); got != `{"id":1} {"id":2}` || part.AmqpStopReason != "records" {
			t.Fatalf("%s part: %s %s", kind, got, part.AmqpStopReason)
		}
		for _, stopAfter := range []string{"records", "end"} {
			all := browse(model.AmqpRequest{StopAfter: stopAfter})
			messages := amqpReceived(t, all)
			if got := amqpValues(messages); got != `{"id":1} {"id":2} {"id":3} {"id":4} {"id":5}` || all.AmqpStopReason != "end" || !messages[0].Redelivered {
				t.Fatalf("%s all: %s %s", kind, got, all.AmqpStopReason)
			}
		}
	}
}

func TestAmqpBrowsingReturnsMessagesWhenStopped(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	queue := amqpTestQueue(t, ch, "quorum", 5)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	seen := 0
	req := amqpCall(broker, "", model.AmqpRequest{Mode: "consume", Source: "queue", Queue: queue})
	resp := executeAmqp(ctx, req, func(amqpMessage) {
		if seen++; seen == 3 {
			cancel()
		}
	})
	if len(amqpReceived(t, resp)) != 3 || resp.Error == "" {
		t.Fatalf("stopped: %+v", resp)
	}
	amqpWaitReady(t, ch, queue, 5)
	first, ok, err := ch.Get(queue, true)
	if err != nil || !ok || string(first.Body) != `{"id":1}` {
		t.Fatalf("first message %q %v %v", first.Body, ok, err)
	}
	if count, _ := first.Headers["x-delivery-count"].(int64); count > 1 {
		t.Fatalf("a stopped browse was counted as %d failed deliveries", count)
	}
}

func TestAmqpTakesOnlyTheMessagesItShows(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	for _, kind := range []string{"classic", "quorum"} {
		queue := amqpTestQueue(t, ch, kind, 5)
		take := func(stopAfter, stopValue string) model.HttpResponse {
			resp := NewApp().SendRequest(amqpCall(broker, "", model.AmqpRequest{Mode: "consume", Source: "queue", Queue: queue, Read: "take", StopAfter: stopAfter, StopValue: stopValue}))
			if resp.Error != "" {
				t.Fatalf("%s: %q", kind, resp.Error)
			}
			return resp
		}
		if got := amqpValues(amqpReceived(t, take("records", "2"))); got != `{"id":1} {"id":2}` {
			t.Fatalf("%s: %s", kind, got)
		}
		amqpWaitReady(t, ch, queue, 3)
		if got := amqpValues(amqpReceived(t, take("idle", "200"))); got != `{"id":3} {"id":4} {"id":5}` {
			t.Fatalf("%s rest: %s", kind, got)
		}
		amqpWaitReady(t, ch, queue, 0)
	}
	queue := amqpTestQueue(t, ch, "classic", 5)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	seen := 0
	stopped := executeAmqp(ctx, amqpCall(broker, "", model.AmqpRequest{Mode: "consume", Source: "queue", Queue: queue, Read: "take", StopAfter: "duration", StopValue: "5000"}), func(amqpMessage) {
		if seen++; seen == 2 {
			cancel()
		}
	})
	shown := len(amqpReceived(t, stopped))
	amqpWaitReady(t, ch, queue, 5-shown)
}

func TestAmqpExplainsUnreadableQueues(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	stream := amqpTestQueue(t, ch, "stream", 1)
	deleted := amqpTestQueue(t, ch, "classic", 0)
	for queue, want := range map[string]string{stream: "RabbitMQ streams are not supported", "kurlo-missing": "no queue 'kurlo-missing'"} {
		if resp := NewApp().SendRequest(amqpCall(broker, "", model.AmqpRequest{Mode: "consume", Source: "queue", Queue: queue})); !strings.Contains(resp.Error, want) {
			t.Errorf("%q, want %q", resp.Error, want)
		}
	}
	time.AfterFunc(400*time.Millisecond, func() { _, _ = ch.QueueDelete(deleted, false, false, false) })
	watch := amqpCall(broker, "", model.AmqpRequest{Mode: "consume", Source: "queue", Queue: deleted, Read: "take", StopAfter: "duration", StopValue: "3000"})
	watch.TimeoutMs = 200
	resp := NewApp().SendRequest(watch)
	if !strings.Contains(resp.Error, "queue may have been deleted") {
		t.Fatalf("deleted queue: %q", resp.Error)
	}
}

func TestAmqpSignInAndPermissions(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	management := os.Getenv("KURLO_TEST_AMQP_API")
	if management == "" {
		t.Skip("set KURLO_TEST_AMQP_API to create a limited user")
	}
	target, err := url.Parse(broker)
	if err != nil {
		t.Fatal(err)
	}
	user := "kurlo-" + randomUUID()
	call := func(method, path, body string) {
		t.Helper()
		request, err := http.NewRequest(method, management+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		password, _ := target.User.Password()
		request.SetBasicAuth(target.User.Username(), password)
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close()
		if response.StatusCode >= 300 {
			t.Fatalf("%s %s: %s", method, path, response.Status)
		}
	}
	call(http.MethodPut, "/api/users/"+user, `{"password":"fixture","tags":""}`)
	t.Cleanup(func() { call(http.MethodDelete, "/api/users/"+user, "") })
	call(http.MethodPut, "/api/permissions/%2F/"+user, `{"configure":"^tmp\\.","write":"^tmp\\.","read":".*"}`)
	address := "amqp://" + target.Host
	run := func(password string, request model.AmqpRequest) model.HttpResponse {
		req := amqpCall(address, "", request)
		req.TimeoutMs = 10000
		req.Auth = model.AuthConfig{Type: "basic", Username: user, Password: password}
		return NewApp().SendRequest(req)
	}
	exchange := amqpTestExchange(t, ch, "fanout")
	listen := model.AmqpRequest{Mode: "consume", Exchange: exchange, StopAfter: "duration", StopValue: "50"}
	if resp := run("fixture", listen); !strings.Contains(resp.Error, "Temporary queue prefix") {
		t.Errorf("temporary queue: %q", resp.Error)
	}
	listen.QueuePrefix = "tmp."
	if resp := run("fixture", listen); resp.Error != "" {
		t.Errorf("allowed prefix: %q", resp.Error)
	}
	if resp := run("fixture", model.AmqpRequest{Exchange: exchange}); !strings.Contains(resp.Error, "not allowed to do this") {
		t.Errorf("publish: %q", resp.Error)
	}
	if resp := run("wrong", model.AmqpRequest{RoutingKey: "a"}); !strings.Contains(resp.Error, "rejected the sign-in") {
		t.Errorf("password: %q", resp.Error)
	}
	missing := amqpCall(broker+"nope", "", model.AmqpRequest{RoutingKey: "a"})
	if resp := NewApp().SendRequest(missing); !strings.Contains(resp.Error, `virtual host "nope"`) {
		t.Errorf("virtual host: %q", resp.Error)
	}
	found, err := NewApp().InspectAmqp(amqpCall(broker, "", model.AmqpRequest{}))
	if err != nil || found.Product != "RabbitMQ" || found.Version == "" {
		t.Errorf("broker: %+v %v", found, err)
	}
}

func amqpTestRelay(t *testing.T, listener net.Listener, broker string, frozen *atomic.Bool) string {
	t.Helper()
	target, err := url.Parse(broker)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	upstream := target.Host
	go func() {
		for {
			client, err := listener.Accept()
			if err != nil {
				return
			}
			server, err := net.Dial("tcp", upstream)
			if err != nil {
				_ = client.Close()
				return
			}
			relay := func(to, from net.Conn, watched bool) {
				defer to.Close()
				defer from.Close()
				buffer := make([]byte, 32<<10)
				for {
					n, err := from.Read(buffer)
					if err != nil {
						return
					}
					if watched && bytes.Contains(buffer[:n], []byte("freeze-here")) {
						frozen.Store(true)
					}
					for frozen.Load() {
						time.Sleep(10 * time.Millisecond)
						if _, err := to.Write(nil); err != nil {
							return
						}
					}
					if _, err := to.Write(buffer[:n]); err != nil {
						return
					}
				}
			}
			go relay(server, client, true)
			go relay(client, server, false)
		}
	}()
	target.Host = listener.Addr().String()
	return target.String()
}

func TestAmqpDoesNotHangWhenTheBrokerStopsReading(t *testing.T) {
	broker, _ := amqpTestBroker(t)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	var frozen atomic.Bool
	t.Cleanup(func() { frozen.Store(false) })
	req := amqpCall(amqpTestRelay(t, listener, broker, &frozen), "", model.AmqpRequest{RoutingKey: "freeze-here"})
	req.TimeoutMs = 400
	started := time.Now()
	resp := NewApp().SendRequest(req)
	if !frozen.Load() || !strings.Contains(resp.Error, "did not answer within 400 ms") || time.Since(started) > 3*time.Second {
		t.Fatalf("after %s: %q", time.Since(started), resp.Error)
	}
}

func TestAmqpOverTLS(t *testing.T) {
	broker, _ := amqpTestBroker(t)
	serverTLS, roots, client := natsTestCertificates(t)
	serverTLS.ClientCAs, serverTLS.ClientAuth = roots, tls.RequireAndVerifyClientCert
	listener, err := tls.Listen("tcp", "127.0.0.1:0", serverTLS)
	if err != nil {
		t.Fatal(err)
	}
	var frozen atomic.Bool
	address := strings.Replace(amqpTestRelay(t, listener, broker, &frozen), "amqp://", "amqps://", 1)
	send := func(address string, change func(*model.HttpRequest)) string {
		req := amqpCall(address, "", model.AmqpRequest{Exchange: "amq.fanout"})
		change(&req)
		return NewApp().SendRequest(req).Error
	}
	withClient := func(req *model.HttpRequest) { req.ClientCertPath, req.ClientKeyPath = client[0], client[1] }
	if got := send(address, withClient); !strings.Contains(got, "no queue is bound") {
		t.Errorf("client certificate: %q", got)
	}
	if got := send(address, func(*model.HttpRequest) {}); strings.Contains(got, "no queue is bound") {
		t.Errorf("connected without the required client certificate")
	}
	if got := send(address, func(req *model.HttpRequest) { withClient(req); req.EnableSSLVerification = true }); !strings.Contains(got, "certificate") {
		t.Errorf("an unknown certificate authority was accepted: %q", got)
	}
	if got := send(strings.Replace(address, "amqps://", "amqp://", 1), func(*model.HttpRequest) {}); !strings.Contains(got, "does not answer as RabbitMQ") {
		t.Errorf("plain connection to a TLS port: %q", got)
	}
}

func TestAmqpConnectionErrors(t *testing.T) {
	t.Parallel()
	silent, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer silent.Close()
	web, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer web.Close()
	go func() {
		for {
			conn, err := web.Accept()
			if err != nil {
				return
			}
			_, _ = conn.Write([]byte("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n"))
			_ = conn.Close()
		}
	}()
	closed, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closedAddr := closed.Addr().String()
	_ = closed.Close()
	for address, want := range map[string]string{
		silent.Addr().String():          "did not answer within 300 ms",
		"amqp://" + closedAddr:          "could not connect to RabbitMQ",
		"amqp://" + web.Addr().String(): "does not answer as RabbitMQ",
		"http://localhost:15672":        "use amqp://",
		"":                              "enter a broker address",
	} {
		req := amqpCall(address, "", model.AmqpRequest{RoutingKey: "a"})
		req.TimeoutMs = 300
		if resp := NewApp().SendRequest(req); !strings.Contains(resp.Error, want) {
			t.Errorf("%q: %q, want %q", address, resp.Error, want)
		}
	}
}

func TestAmqpAddressAndSignIn(t *testing.T) {
	t.Parallel()
	for raw, want := range map[string]amqpTarget{
		"localhost":                {addr: "localhost:5672", host: "localhost", vhost: "/"},
		"amqp://rabbit/":           {addr: "rabbit:5672", host: "rabbit", vhost: "/"},
		"amqp://rabbit/%2F":        {addr: "rabbit:5672", host: "rabbit", vhost: "/"},
		"amqps://rabbit/shop%2Feu": {addr: "rabbit:5671", host: "rabbit", vhost: "shop/eu", secure: true},
		"amqp://[::1]:5000/shop":   {addr: "[::1]:5000", host: "::1", vhost: "shop"},
	} {
		if got, err := amqpAddress(raw); err != nil || got != want {
			t.Errorf("%s: %+v %v", raw, got, err)
		}
	}
	certificate := model.HttpRequest{ClientCertPath: "client.pem"}
	secure := amqpTarget{secure: true, user: url.UserPassword("url", "secret")}
	for _, test := range []struct {
		auth   model.AuthConfig
		req    model.HttpRequest
		target amqpTarget
		want   string
	}{
		{model.AuthConfig{Type: "none"}, model.HttpRequest{}, amqpTarget{}, "PLAIN \x00guest\x00guest"},
		{model.AuthConfig{}, model.HttpRequest{}, secure, "PLAIN \x00url\x00secret"},
		{model.AuthConfig{Type: "basic", Username: "u", Password: "p"}, model.HttpRequest{}, secure, "PLAIN \x00u\x00p"},
		{model.AuthConfig{Type: "bearer", Token: "jwt"}, model.HttpRequest{}, amqpTarget{}, "PLAIN \x00\x00jwt"},
		{model.AuthConfig{Type: "clientcert"}, certificate, secure, "EXTERNAL "},
		{model.AuthConfig{Type: "clientcert"}, certificate, amqpTarget{}, "needs an amqps:// address"},
		{model.AuthConfig{Type: "clientcert"}, model.HttpRequest{}, secure, "choose the client certificate"},
		{model.AuthConfig{Type: "basic"}, model.HttpRequest{}, secure, "enter the RabbitMQ username"},
		{model.AuthConfig{Type: "bearer"}, model.HttpRequest{}, secure, "enter the access token"},
		{model.AuthConfig{Type: "digest"}, model.HttpRequest{}, secure, "does not support this auth type"},
	} {
		test.req.Auth = test.auth
		got := ""
		if auth, err := amqpAuth(test.req, test.target); err != nil {
			got = err.Error()
		} else {
			got = auth.Mechanism() + " " + strings.TrimSpace(auth.Response())
		}
		if !strings.Contains(got, test.want) {
			t.Errorf("%+v: %q, want %q", test.auth, got, test.want)
		}
	}
}

func TestAmqpRejectsInvalidInputBeforeConnecting(t *testing.T) {
	t.Parallel()
	for want, request := range map[string]model.AmqpRequest{
		"enter a routing key":          {},
		"expiration must be a number":  {RoutingKey: "a", Expiration: "soon"},
		"priority must be a number":    {RoutingKey: "a", Priority: "300"},
		"longer than 255 bytes":        {RoutingKey: strings.Repeat("a", 256)},
		"choose Publish, Request":      {Mode: "purge"},
		"enter an exchange":            {Mode: "consume"},
		"enter the name of the queue":  {Mode: "consume", Source: "queue"},
		"only browsing a queue has an": {Mode: "consume", Exchange: "a", StopAfter: "end"},
		"browsing a queue stops after": {Mode: "consume", Source: "queue", Queue: "a", StopAfter: "idle", StopValue: "10"},
		"browse at most 1000":          {Mode: "consume", Source: "queue", Queue: "a", StopValue: "1001"},
		"message count must be":        {Mode: "consume", Source: "queue", Queue: "a", Read: "take", StopValue: "0"},
	} {
		if resp := NewApp().SendRequest(amqpCall("127.0.0.1:1", "", request)); !strings.Contains(resp.Error, want) {
			t.Errorf("%q, want %q", resp.Error, want)
		}
	}
}

func TestAmqpTemplateDoesNotMutateSavedKeys(t *testing.T) {
	t.Parallel()
	saved := &model.AmqpRequest{RoutingKey: "{{a}}", BindingKeys: []string{"{{a}}.*"}}
	resolved, err := resolveHTTPRequestTemplates(model.HttpRequest{Amqp: saved, BodyType: "json"}, map[string]string{"a": "orders"})
	if err != nil || resolved.Amqp.RoutingKey != "orders" || resolved.Amqp.BindingKeys[0] != "orders.*" || saved.BindingKeys[0] != "{{a}}.*" {
		t.Fatalf("resolved %+v saved %+v: %v", resolved.Amqp, saved, err)
	}
}

func amqpSavedRequest(t *testing.T, address, fields string) string {
	t.Helper()
	root := writeDefaultsWorkspace(t, address, "    settings: {}", "")
	path := filepath.Join(root, "workspaces/Demo/collections/Smoke/requests/GET-x.yml")
	data := fmt.Sprintf("version: 1\nrequest:\n  id: req\n  collectionId: col\n  name: Rabbit\n  requestType: amqp\n  url: %s\n  amqp:\n%s", address, fields)
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	return root
}

func TestAmqpSavedRequestRunsFromCLI(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	queue := amqpTestQueue(t, ch, "classic", 2)
	root := amqpSavedRequest(t, broker, fmt.Sprintf("    mode: consume\n    source: queue\n    queue: %s\n  testScriptJs: |\n    pm.test('CLI RabbitMQ queue', () => pm.expect(pm.response.messages.length).to.eql(2))\n", queue))
	var out bytes.Buffer
	if status := runCLI(cliOptions{workspace: root, iterations: 1, reporters: []string{"json"}, stdout: &out, stderr: &out}); status != 0 || !strings.Contains(out.String(), "CLI RabbitMQ queue") {
		t.Fatal(status, out.String())
	}
}

func TestAgentAsksBeforeTouchingBrokerMessages(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		kind, fields string
		ask          bool
	}{
		{"amqp", "routingKey: orders", true},
		{"amqp", "mode: request\n    routingKey: orders", true},
		{"amqp", "mode: consume\n    source: queue\n    queue: orders", true},
		{"amqp", "mode: consume\n    exchange: orders\n    queue: leftover", false},
		{"nats", "subject: orders.get", true},
		{"nats", "mode: publish\n    subject: orders", true},
		{"nats", "mode: subscribe\n    subjects: [orders]\n    queueGroup: billing", true},
		{"nats", "mode: subscribe\n    subjects: [orders]", false},
		{"nats", "mode: subscribe\n    source: stream\n    stream: ORDERS\n    queueGroup: leftover", false},
		{"kafka", "topic: orders", true},
		{"kafka", "mode: produce\n    topic: orders", true},
		{"kafka", "mode: consume\n    topics: [{name: orders}]", false},
	} {
		root := writeDefaultsWorkspace(t, "localhost:1", "    settings: {}", "")
		path := filepath.Join(root, "workspaces/Demo/collections/Smoke/requests/GET-x.yml")
		data := fmt.Sprintf("version: 1\nrequest:\n  id: req\n  collectionId: col\n  name: Broker\n  requestType: %s\n  url: localhost:1\n  %s:\n    %s\n", test.kind, test.kind, test.fields)
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
		server := newMCPServer(mcpServerOptions{workspace: root}, io.Discard)
		for tool, arguments := range map[string]string{"run_request": `{"request":"req"}`, "run_collection": `{"collection":"Smoke"}`} {
			methods, err := agentRunMethods(server, tool, json.RawMessage(arguments))
			if err != nil || len(methods) == 0 || (len(agentUnsafeMethods(methods)) > 0) != test.ask {
				t.Errorf("%s %s %q: %v %v", tool, test.kind, test.fields, methods, err)
			}
		}
		if decision := agentDecide(server, "run_request", json.RawMessage(`{"request":"req"}`)); test.ask && (!decision.ask || len(decision.methods) != 1) {
			t.Errorf("%s %q: %+v", test.kind, test.fields, decision)
		}
	}
}

func TestAmqpCollectionDocsDescribeTheMessage(t *testing.T) {
	t.Parallel()
	describe := func(body string, request model.AmqpRequest) string {
		endpoint := collectionDocsEndpoint(cliSavedRequest{ID: "a", Name: "Orders", RequestType: "amqp", URL: "amqp://localhost", BodyContent: body, Amqp: &request}, nil)
		out := endpoint.Message.Method
		for _, table := range endpoint.Message.Tables {
			out += "|" + table.Title
			for _, row := range table.Rows {
				out += ";" + row.Key + "=" + row.Value
			}
		}
		return out + "|" + endpoint.Curl
	}
	for want, request := range map[string]model.AmqpRequest{
		"RabbitMQ|Message;Mode=publish;Exchange=orders;Routing key=order.created;Format=json|Properties;Message ID=m-1;Persistent=false|": {Exchange: "orders", RoutingKey: "order.created", MessageID: "m-1", Transient: true},
		"RabbitMQ|Binding keys;order.*=|Consumer;Exchange=orders;Stop after=records 5|":                                                   {Mode: "consume", Exchange: "orders", BindingKeys: []string{"order.*"}, StopValue: "5"},
		"RabbitMQ|Consumer;Queue=billing;Read=browse;Stop after=end|":                                                                     {Mode: "consume", Source: "queue", Queue: "billing", BindingKeys: []string{"unused"}, StopAfter: "end"},
		"RabbitMQ|Consumer;Queue=billing;Read=browse;Stop after=message with value.id = 7|":                                               {Mode: "consume", Source: "queue", Queue: "billing", StopAfter: "match", StopField: "value.id", StopValue: "7"},
	} {
		if got := describe("", request); got != want {
			t.Errorf("got  %s\nwant %s", got, want)
		}
	}
}

func TestAmqpSettingsStayInTheRequestFile(t *testing.T) {
	t.Parallel()
	request := map[string]any{"requestType": "amqp", "method": "GET", "auth": map[string]any{"type": "clientcert"}, "amqp": map[string]any{"queue": "billing"}, "nats": map[string]any{"subject": "a"}, "settings": map[string]any{"clientCertPath": "client.pem", "followRedirects": true}}
	stripRequestForFilesystem(request)
	encoded, _ := json.Marshal(request)
	if got := string(encoded); !strings.Contains(got, `"auth":{"type":"clientcert"}`) || !strings.Contains(got, `"queue":"billing"`) || strings.Contains(got, "nats") || strings.Contains(got, "method") || !strings.Contains(got, "clientCertPath") || strings.Contains(got, "followRedirects") {
		t.Fatal(got)
	}
	other := map[string]any{"requestType": "http", "amqp": map[string]any{"queue": "billing"}}
	if stripRequestForFilesystem(other); other["amqp"] != nil {
		t.Fatal(other)
	}
}

func TestCLIReportsNameBrokerRequests(t *testing.T) {
	t.Parallel()
	results := []cliRunResult{
		{Method: "NATS", Name: "Shop/Create order", URL: "nats://localhost", StatusCode: 200},
		{Method: "KAFKA", Name: "Shop/Payment", URL: "localhost:9092", Error: "timeout"},
		{Method: "AMQP", Name: "Shop/Quote", URL: "amqp://localhost", StatusCode: 200},
		{Method: "GET", Name: "Shop/Health", URL: "https://api.test/health", StatusCode: 200},
	}
	var pretty, junit bytes.Buffer
	reportPretty(&pretty, results, time.Second)
	reportJUnit(&junit, results, time.Second)
	for _, want := range []string{"✓ NATS Shop/Create order → 200", "1. Kafka Shop/Payment", "✓ RabbitMQ Shop/Quote → 200", "✓ GET https://api.test/health → 200"} {
		if !strings.Contains(pretty.String(), want) {
			t.Errorf("no %q in %s", want, pretty.String())
		}
	}
	if !strings.Contains(junit.String(), `name="NATS Shop/Create order"`) {
		t.Error(junit.String())
	}
}
