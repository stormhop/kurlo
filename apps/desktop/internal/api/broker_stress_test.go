package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/nats-io/nats-server/v2/server"
	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/twmb/franz-go/pkg/kgo"
)

func brokerStressPayload(id, size int) []byte {
	return fmt.Appendf(nil, `{"id":%d,"pad":"%s"}`, id, strings.Repeat("x", size))
}

func requireWindowMessages(t *testing.T, resp model.HttpResponse, want int) {
	t.Helper()
	full := len(resp.Body)
	app := &App{pagedTextBodies: newPagedTextResponseCache()}
	shown := app.keepLargeBodyOutOfTheWindow("stress", resp)
	var messages []json.RawMessage
	if err := json.Unmarshal([]byte(shown.Body), &messages); err != nil {
		t.Fatalf("the window got %d of %d bytes and cannot read them: %v", len(shown.Body), full, err)
	}
	if len(messages) != want {
		t.Fatalf("the window got %d messages, want %d", len(messages), want)
	}
}

func TestKafkaStressReachesTheWindow(t *testing.T) {
	broker, topic := kafkaTestBroker(t)
	cl, err := kgo.NewClient(kgo.SeedBrokers(strings.Split(broker, ",")...))
	if err != nil {
		t.Fatal(err)
	}
	defer cl.Close()
	const count = 10000
	records := make([]*kgo.Record, count)
	for i := range records {
		records[i] = &kgo.Record{Topic: topic, Value: brokerStressPayload(i, 700)}
	}
	if err := cl.ProduceSync(t.Context(), records...).FirstErr(); err != nil {
		t.Fatal(err)
	}
	resp := executeKafka(t.Context(), model.HttpRequest{URL: broker, TimeoutMs: 5000, Kafka: &model.KafkaRequest{Mode: "consume", Topics: []model.KafkaTopic{{Name: topic}}, StartFrom: "earliest", StopAfter: "records", StopValue: "10000"}}, nil)
	if resp.Error != "" {
		t.Fatal(resp.Error)
	}
	requireWindowMessages(t, resp, count)
}

func TestNatsStressReachesTheWindow(t *testing.T) {
	url := natsTestServer(t, &server.Options{})
	nc := natsTestClient(t, url)
	const count = 10000
	stop := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		for i := 0; ; i++ {
			select {
			case <-stop:
				return
			default:
				_ = nc.Publish(fmt.Sprintf("load.%d", i%1000), brokerStressPayload(i, 700))
			}
		}
	}()
	resp := executeNats(t.Context(), natsCall(url, "", model.NatsRequest{Mode: "subscribe", Subjects: []string{"load.*"}, StopAfter: "records", StopValue: "10000"}), nil)
	close(stop)
	<-done
	if resp.Error != "" {
		t.Fatal(resp.Error)
	}
	requireWindowMessages(t, resp, count)
}

func amqpStressFlood(t *testing.T, url, exchange string, size int) func() {
	t.Helper()
	conn, err := amqp.Dial(url)
	if err != nil {
		t.Fatal(err)
	}
	ch, err := conn.Channel()
	if err != nil {
		t.Fatal(err)
	}
	stop, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(done)
		for i := 0; ; i++ {
			select {
			case <-stop:
				return
			default:
				if ch.Publish(exchange, fmt.Sprintf("load.%d", i%1000), false, false, amqp.Publishing{Body: brokerStressPayload(i, size)}) != nil {
					return
				}
			}
		}
	}()
	return func() { close(stop); <-done; _ = conn.Close() }
}

func TestAmqpStressReachesTheWindow(t *testing.T) {
	url, ch := amqpTestBroker(t)
	exchange := amqpTestExchange(t, ch, "topic")
	stop := amqpStressFlood(t, url, exchange, 700)
	resp := executeAmqp(t.Context(), amqpCall(url, "", model.AmqpRequest{Mode: "consume", Exchange: exchange, BindingKeys: []string{"load.#"}, StopAfter: "records", StopValue: "10000"}), nil)
	stop()
	if resp.Error != "" {
		t.Fatal(resp.Error)
	}
	requireWindowMessages(t, resp, 10000)
}

func TestKafkaSendsSteadyRecordsToTheWindowInBatches(t *testing.T) {
	broker, topic := kafkaTestBroker(t)
	cl, err := kgo.NewClient(kgo.SeedBrokers(strings.Split(broker, ",")...), kgo.ProducerLinger(0))
	if err != nil {
		t.Fatal(err)
	}
	defer cl.Close()
	producing, stop := context.WithCancel(t.Context())
	defer stop()
	go func() {
		for producing.Err() == nil {
			cl.Produce(producing, &kgo.Record{Topic: topic, Value: []byte(`{"id":1}`)}, nil)
			time.Sleep(time.Millisecond)
		}
	}()
	events, shown := 0, 0
	ctx := context.WithValue(t.Context(), kafkaStreamKey{}, func(records []kafkaRecord) {
		events++
		shown += len(records)
	})
	resp := executeKafka(ctx, model.HttpRequest{URL: broker, TimeoutMs: 5000, Kafka: &model.KafkaRequest{Mode: "consume", Topics: []model.KafkaTopic{{Name: topic}}, StopAfter: "duration", StopValue: "1500"}}, nil)
	var records []kafkaRecord
	if err := json.Unmarshal([]byte(resp.Body), &records); err != nil || resp.Error != "" {
		t.Fatalf("%v, %q", err, resp.Error)
	}
	if shown == 0 || shown != len(records) || events > 45 {
		t.Fatalf("the window got %d of %d records in %d events", shown, len(records), events)
	}
}

func TestAmqpBrowsingShowsMessagesWhileItReads(t *testing.T) {
	url, ch := amqpTestBroker(t)
	queue := amqpTestQueue(t, ch, "classic", 1000)
	events, shown := 0, 0
	ctx := context.WithValue(t.Context(), amqpStreamKey{}, func(messages []amqpMessage) {
		events++
		shown += len(messages)
	})
	resp := executeAmqp(ctx, amqpCall(url, "", model.AmqpRequest{Mode: "consume", Source: "queue", Queue: queue, StopAfter: "records", StopValue: "1000"}), nil)
	if resp.Error != "" || shown != 1000 || events < 2 {
		t.Fatalf("%d messages in %d events, error %q", shown, events, resp.Error)
	}
	amqpWaitReady(t, ch, queue, 1000)
}

func TestBrokerBufferKeepsWhatArrivedAndStaysBounded(t *testing.T) {
	slow := errors.New("slow")
	for name, size := range map[string]int{"many small messages": 1, "a few large messages": 1 << 20} {
		incoming, items := make(chan int), make(chan brokerItem[int])
		go bufferItems(t.Context(), incoming, items, func(n int) (brokerItem[int], int) { return brokerItem[int]{message: n}, size }, slow, errors.New("closed"))
		sent := 0
		for full := false; !full; {
			select {
			case incoming <- sent:
				sent++
			case <-time.After(200 * time.Millisecond):
				full = true
			}
		}
		if sent > brokerPendingMax || sent*size > brokerPendingBytes+size {
			t.Fatalf("%s: buffered %d", name, sent)
		}
		for i := range sent {
			if item := <-items; item.err != nil || item.message != i {
				t.Fatalf("%s: item %d = %+v", name, i, item)
			}
		}
		if item := <-items; !errors.Is(item.err, slow) {
			t.Fatalf("%s: last item = %+v", name, item)
		}
	}
}

func TestMqttFeedStaysFastAndBoundedWhenTheWindowFallsBehind(t *testing.T) {
	feed := &mqttFeed{emit: func([]model.MqttMessage) {}}
	started := time.Now()
	for range 200000 {
		feed.add(model.MqttMessage{Payload: "x"})
	}
	if took := time.Since(started); took > 2*time.Second {
		t.Fatalf("200000 messages took %s", took)
	}
	large := strings.Repeat("y", mqttMaxShownBytes)
	for range 500 {
		feed.add(model.MqttMessage{Payload: large})
	}
	held := 0
	for _, message := range feed.pending {
		held += len(message.Payload)
	}
	if held > mqttFeedMaxBytes || held != feed.bytes || len(feed.pending)+feed.dropped != 200500 {
		t.Fatalf("holds %d bytes, counts %d, %d messages, dropped %d", held, feed.bytes, len(feed.pending), feed.dropped)
	}
}
