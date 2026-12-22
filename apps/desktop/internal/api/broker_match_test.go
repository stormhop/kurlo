package api

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/nats-io/nats-server/v2/server"
	"github.com/nats-io/nats.go/jetstream"
	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestBrokerMatchFindsTheMessage(t *testing.T) {
	t.Parallel()
	text := func(value string) *string { return &value }
	message := kafkaRecord{Topic: "orders", Key: text("o-17"), Headers: []kafkaHeader{{Key: "X-Trace.Id", Value: text("abc")}}, Value: text(`{"orderId":"o-17","amount":19.00,"big":9007199254740993,"paid":true,"note":null,"topic":"inner","items":[{"id":5}],"a.b":{"c":"dotted"},"nested":{"id":"n"}}`)}
	for _, test := range []struct {
		field, want string
		found       bool
	}{
		{"value.orderId", "o-17", true},
		{"pm.message.value.orderId", " o-17 ", true},
		{"orderId", "o-17", true},
		{"orderId", "o-1", false},
		{"value.big", "9007199254740993", true},
		{"value.big", "9007199254740992", false},
		{"value.amount", "19.00", true},
		{"value.paid", "true", true},
		{"value.note", "null", true},
		{"value.items.0.id", "5", true},
		{"value.items.1.id", "5", false},
		{"value.a.b.c", "dotted", true},
		{"value.nested", `{"id":"n"}`, true},
		{"value.missing", "null", false},
		{"key", "o-17", true},
		{"topic", "orders", true},
		{"value.topic", "inner", true},
		{"headers.x-trace.id", "abc", true},
		{"headers.other", "abc", false},
		{"", "o-17", true},
		{"", "abc", true},
		{"", "nowhere", false},
	} {
		match, err := newBrokerMatch(test.field, test.want)
		if err != nil || match.matches(message) != test.found {
			t.Errorf("%q = %q: want %v, %v", test.field, test.want, test.found, err)
		}
	}
	plain, _ := newBrokerMatch("value", "hello")
	if !plain.matches(natsMessage{Value: text("hello")}) || plain.matches(natsMessage{}) {
		t.Error("text values")
	}
	for want, input := range map[string][2]string{"enter the value": {"key", " "}, "{{orderId}} has no value": {"key", "{{orderId}}"}, "{{field}} has no value": {"{{field}}", "1"}} {
		if _, err := newBrokerMatch(input[0], input[1]); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%v: %v", input, err)
		}
	}
}

func requireMatched(t *testing.T, resp model.HttpResponse, reason, id string) {
	t.Helper()
	if resp.Error != "" || reason != "match" || strings.Count(resp.Body, `\"id\":`) != 1 || !strings.Contains(resp.Body, fmt.Sprintf(`{\"id\":%s}`, id)) {
		t.Fatalf("reason %q: %+v", reason, resp)
	}
}

func requireMissed(t *testing.T, resp model.HttpResponse, others string) {
	t.Helper()
	if !strings.Contains(resp.Error, `no message has value.id = "nobody" within 300 ms`) || !strings.Contains(resp.Error, others) || resp.Body != "[]" || resp.StatusCode != 0 {
		t.Fatalf("missing message: %+v", resp)
	}
}

func TestKafkaStopsAtTheMatchingRecord(t *testing.T) {
	t.Parallel()
	broker, topic := kafkaTestBroker(t)
	app := NewApp()
	for i := range 30 {
		if resp := app.SendRequest(model.HttpRequest{URL: broker, TimeoutMs: 3000, Body: fmt.Sprintf(`{"id":%d}`, i), Kafka: &model.KafkaRequest{Topic: topic, Partition: "0"}}); resp.Error != "" {
			t.Fatal(resp.Error)
		}
	}
	consume := func(id string, timeout int, row model.KafkaTopic) model.HttpRequest {
		row.Name = topic
		return model.HttpRequest{URL: broker, TimeoutMs: timeout, Kafka: &model.KafkaRequest{Mode: "consume", Topics: []model.KafkaTopic{row}, StartFrom: "earliest", StopAfter: "match", StopField: "value.id", StopValue: id, OnMessage: `pm.test("only the match", () => pm.expect(pm.message.value.id).to.eql(17));`}}
	}
	req := consume("{{orderId}}", 5000, model.KafkaTopic{})
	req.ResolveTemplates, req.TemplateValues = true, map[string]string{"orderId": "17"}
	resp := app.SendRequest(req)
	requireMatched(t, resp, resp.KafkaStopReason, "17")
	requirePassed(t, resp, 1)
	requireMissed(t, app.SendRequest(consume("nobody", 300, model.KafkaTopic{})), "other messages read: 30")
	bounded := app.SendRequest(consume("nobody", 5000, model.KafkaTopic{Partitions: "0", StartOffset: "0", EndOffset: "5"}))
	if !strings.Contains(bounded.Error, "before the end of the selected range; other messages read: 5") {
		t.Fatalf("bounded: %q", bounded.Error)
	}
	unset := consume("{{orderId}}", 5000, model.KafkaTopic{})
	unset.ResolveTemplates = true
	if resp := app.SendRequest(unset); !strings.Contains(resp.Error, "{{orderId}} has no value") {
		t.Fatalf("unset variable: %q", resp.Error)
	}
}

func TestNatsStopsAtTheMatchingMessage(t *testing.T) {
	t.Parallel()
	url := natsTestServer(t, &server.Options{JetStream: true})
	nc := natsTestClient(t, url)
	for name, retention := range map[string]jetstream.RetentionPolicy{"LIMITS": jetstream.LimitsPolicy, "WORK": jetstream.WorkQueuePolicy} {
		natsTestStream(t, nc, jetstream.StreamConfig{Name: name, Subjects: []string{name + ".*"}, Retention: retention}, 20)
		read := func(id string, timeout int) model.HttpResponse {
			req := natsCall(url, "", model.NatsRequest{Mode: "subscribe", Source: "stream", Stream: name, StopAfter: "match", StopField: "id", StopValue: id})
			req.TimeoutMs = timeout
			return NewApp().SendRequest(req)
		}
		resp := read("17", 3000)
		requireMatched(t, resp, resp.NatsStopReason, "17")
		missed := read("nobody", 300)
		if !strings.Contains(missed.Error, `no message has id = "nobody" within 300 ms; other messages read: 20`) {
			t.Fatalf("%s: %q", name, missed.Error)
		}
	}
	stop := make(chan struct{})
	t.Cleanup(func() { close(stop) })
	go func() {
		for i := 0; ; i++ {
			select {
			case <-stop:
				return
			case <-time.After(2 * time.Millisecond):
				_ = nc.Publish("live", fmt.Appendf(nil, `{"id":%d}`, i))
			}
		}
	}()
	ctx := context.WithValue(t.Context(), natsStreamKey{}, func([]natsMessage) {})
	live := natsCall(url, "", model.NatsRequest{Mode: "subscribe", Subjects: []string{"live"}, StopAfter: "match", StopField: "value.id", StopValue: "nobody"})
	live.TimeoutMs = 300
	requireMissed(t, executeNats(ctx, live, nil), "other messages read: ")
}

func TestAmqpStopsAtTheMatchingMessage(t *testing.T) {
	broker, ch := amqpTestBroker(t)
	read := func(request model.AmqpRequest, id string, timeout int) model.HttpResponse {
		request.Mode, request.StopAfter, request.StopField, request.StopValue = "consume", "match", "value.id", id
		req := amqpCall(broker, "", request)
		req.TimeoutMs = timeout
		return NewApp().SendRequest(req)
	}
	queue := amqpTestQueue(t, ch, "quorum", 10)
	browse, take := model.AmqpRequest{Source: "queue", Queue: queue}, model.AmqpRequest{Source: "queue", Queue: queue, Read: "take"}
	resp := read(browse, "7", 3000)
	requireMatched(t, resp, resp.AmqpStopReason, "7")
	amqpWaitReady(t, ch, queue, 10)
	requireMissed(t, read(browse, "nobody", 300), "other messages read: 10")
	amqpWaitReady(t, ch, queue, 10)
	requireMissed(t, read(take, "nobody", 300), "other messages read: 10")
	amqpWaitReady(t, ch, queue, 10)
	resp = read(take, "7", 3000)
	requireMatched(t, resp, resp.AmqpStopReason, "7")
	amqpWaitReady(t, ch, queue, 9)
	time.AfterFunc(300*time.Millisecond, func() {
		_ = ch.Publish("", queue, false, false, amqp.Publishing{Body: []byte(`{"id":99}`)})
	})
	resp = read(browse, "99", 3000)
	requireMatched(t, resp, resp.AmqpStopReason, "99")
	amqpWaitReady(t, ch, queue, 10)
	exchange := amqpTestExchange(t, ch, "fanout")
	time.AfterFunc(300*time.Millisecond, func() {
		for i := range 20 {
			_ = ch.Publish(exchange, "", false, false, amqp.Publishing{Body: fmt.Appendf(nil, `{"id":%d}`, i)})
		}
	})
	resp = read(model.AmqpRequest{Exchange: exchange}, "17", 3000)
	requireMatched(t, resp, resp.AmqpStopReason, "17")
}
