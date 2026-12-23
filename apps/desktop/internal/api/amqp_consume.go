package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const (
	amqpBrowseMax = 1000
	amqpPrefetch  = 100
	amqpPollEvery = 100 * time.Millisecond
	amqpConsumer  = "kurlo"
)

var (
	errAmqpStopped = errors.New("the broker stopped sending messages; the queue may have been deleted")
	errAmqpSlow    = errors.New("messages arrived faster than Kurlo could read them; narrow the binding keys or simplify the message script")
)

type amqpItem = brokerItem[amqpMessage]

func newAmqpCollector(ctx context.Context, onMessage func(amqpMessage)) *brokerCollector[amqpMessage] {
	emit, _ := ctx.Value(amqpStreamKey{}).(func([]amqpMessage))
	return &brokerCollector[amqpMessage]{ctx: ctx, onMessage: onMessage, emit: emit, records: []amqpMessage{}, prepare: func(message *amqpMessage) int {
		size := len(message.Exchange) + len(message.RoutingKey) + message.Size + 128
		if message.Value != nil {
			size += max(0, len(*message.Value)-message.Size)
		}
		for _, h := range message.Headers {
			size += len(h.Key) + len(h.Value) + 16
		}
		return size
	}}
}

func amqpBindingKeys(values []string) ([]string, error) {
	var keys []string
	seen := map[string]bool{}
	for _, value := range values {
		key, err := amqpName(value, "a binding key")
		if err != nil {
			return nil, err
		}
		if key != "" && !seen[key] {
			seen[key] = true
			keys = append(keys, key)
		}
	}
	if len(keys) == 0 {
		return []string{"#"}, nil
	}
	return keys, nil
}

func amqpConsume(ctx context.Context, req model.HttpRequest, onMessage func(amqpMessage), resp *model.HttpResponse) error {
	resp.AmqpMessages, resp.Body = true, "[]"
	a := req.Amqp
	collector := newAmqpCollector(ctx, onMessage)
	fromQueue := a.Source == "queue"
	browse := fromQueue && a.Read != "take"
	noEnd := ""
	if !browse {
		noEnd = "only browsing a queue has an end; stop after a message count, a duration or idle time"
	}
	stop, err := brokerStopRule(a.StopAfter, a.StopValue, a.StopField, req.TimeoutMs, collector.emit != nil, noEnd)
	if err != nil {
		return err
	}
	name, err := amqpName(a.Queue, "the queue name")
	if err != nil {
		return err
	}
	exchange, err := amqpName(a.Exchange, "the exchange")
	if err != nil {
		return err
	}
	keys, err := amqpBindingKeys(a.BindingKeys)
	switch {
	case err != nil:
		return err
	case fromQueue && name == "":
		return errors.New("enter the name of the queue to read")
	case !fromQueue && exchange == "":
		return errors.New("enter an exchange; to read messages sent straight to a queue, choose Queue")
	case browse && stop.reason != "records" && stop.reason != "end" && stop.match == nil:
		return errors.New("browsing a queue stops after a message count, at a matching message or when the queue is empty")
	case browse && stop.reason == "records" && stop.limit > amqpBrowseMax:
		return fmt.Errorf("browse at most %d messages at once; the queue holds them back from your services meanwhile", amqpBrowseMax)
	}
	session, err := openAmqp(ctx, req)
	if err != nil {
		return err
	}
	defer session.close()
	wait, cancel := brokerDeadline(session.ctx, req)
	defer cancel()
	ch, err := session.channel(wait)
	if err != nil {
		return session.explain(ctx, wait, req, err)
	}
	var reason string
	switch {
	case browse:
		cancel()
		reason, err = amqpBrowse(session, req, ch, name, stop, collector)
	case fromQueue:
		reason, err = amqpTake(session, wait, cancel, ch, name, stop, collector)
	default:
		reason, err = amqpListen(session, wait, cancel, ch, exchange, strings.TrimSpace(a.QueuePrefix), keys, stop, collector)
	}
	collector.flush()
	resp.Body, resp.Size = collector.body()
	if err != nil {
		return session.explain(ctx, wait, req, err)
	}
	resp.StatusCode, resp.Status, resp.AmqpStopReason = http.StatusOK, "Received", reason
	return nil
}

func amqpListen(session *amqpSession, wait context.Context, ready func(), ch *amqp.Channel, exchange, prefix string, keys []string, stop brokerStop, collector *brokerCollector[amqpMessage]) (string, error) {
	name := ""
	if prefix != "" {
		name = prefix + randomUUID()
	}
	var deliveries <-chan amqp.Delivery
	err := session.within(wait, func() error {
		queue, err := ch.QueueDeclare(name, false, true, true, false, nil)
		if err != nil {
			return err
		}
		for _, key := range keys {
			if err := ch.QueueBind(queue.Name, key, exchange, false, nil); err != nil {
				return err
			}
		}
		deliveries, err = ch.Consume(queue.Name, amqpConsumer, true, true, false, false, nil)
		return err
	})
	if err != nil {
		return "", err
	}
	ready()
	items := make(chan amqpItem)
	go func() {
		view := func(delivery amqp.Delivery) (amqpItem, int) {
			return amqpItem{message: amqpMessageView(delivery)}, len(delivery.Body)
		}
		bufferItems(session.ctx, deliveries, items, view, errAmqpSlow, errAmqpStopped)
	}()
	return collectMessages(session.ctx, items, stop, collector)
}

func amqpPump(ctx context.Context, deliveries <-chan amqp.Delivery, items chan<- amqpItem, taken func(tag uint64) error) {
	defer recoverItems(ctx, items)
	for delivery := range deliveries {
		sendItem(ctx, items, amqpItem{message: amqpMessageView(delivery), taken: func() error { return taken(delivery.DeliveryTag) }})
	}
	sendItem(ctx, items, amqpItem{err: errAmqpStopped})
}

func amqpTake(session *amqpSession, wait context.Context, ready func(), ch *amqp.Channel, name string, stop brokerStop, collector *brokerCollector[amqpMessage]) (string, error) {
	counted := stop.reason == "records"
	prefetch := amqpPrefetch
	if counted {
		prefetch = stop.limit
	}
	if stop.match != nil {
		prefetch = amqpBrowseMax
	}
	var deliveries <-chan amqp.Delivery
	err := session.within(wait, func() error {
		err := ch.Qos(prefetch, 0, false)
		if err == nil {
			deliveries, err = ch.Consume(name, amqpConsumer, false, false, false, false, nil)
		}
		return err
	})
	if err != nil {
		return "", err
	}
	ready()
	var last uint64
	reading, finish := context.WithCancel(session.ctx)
	defer finish()
	items := make(chan amqpItem)
	go amqpPump(reading, deliveries, items, func(tag uint64) error {
		if counted {
			last = tag
			return nil
		}
		return ch.Ack(tag, false)
	})
	reason, err := collectMessages(session.ctx, items, stop, collector)
	finish()
	settled := session.settle(func() error {
		if last > 0 {
			if err := ch.Ack(last, true); err != nil {
				return err
			}
		}
		if err := ch.Cancel(amqpConsumer, false); err != nil {
			return err
		}
		return ch.Nack(0, true, true)
	})
	if err == nil {
		err = settled
	}
	return reason, err
}

func amqpBrowse(session *amqpSession, req model.HttpRequest, ch *amqp.Channel, name string, stop brokerStop, collector *brokerCollector[amqpMessage]) (string, error) {
	reason := "records"
	limit, read := min(stop.limit, amqpBrowseMax), 0
	var last uint64
	var failed error
	var deadline time.Time
	flushed := time.Now()
	if collector.match = stop.match; stop.duration > 0 {
		deadline = time.Now().Add(stop.duration)
	}
	for read < limit && failed == nil {
		if time.Since(flushed) >= brokerFlushEvery {
			collector.flush()
			flushed = time.Now()
		}
		var delivery amqp.Delivery
		var found bool
		if failed = session.ctx.Err(); failed != nil {
			break
		}
		if !deadline.IsZero() && time.Now().After(deadline) {
			failed = stop.match.missing(int(stop.duration.Milliseconds()))
			break
		}
		reading, stopReading := brokerDeadline(session.ctx, req)
		failed = session.within(reading, func() (err error) {
			delivery, found, err = ch.Get(name, false)
			return err
		})
		stopReading()
		if failed != nil {
			break
		}
		if !found && stop.match != nil {
			select {
			case <-session.ctx.Done():
			case <-time.After(amqpPollEvery):
			}
			continue
		}
		if !found {
			reason = "end"
			break
		}
		last = delivery.DeliveryTag
		read++
		var kept bool
		if kept, failed = collector.add(amqpMessageView(delivery)); kept && stop.match != nil {
			reason = "match"
			break
		}
	}
	if stop.match != nil && failed == nil && reason != "match" {
		failed = fmt.Errorf("none of the first %d messages in the queue is the one to wait for; watch the exchange instead", limit)
	}
	if last > 0 {
		if err := session.settle(func() error { return ch.Nack(last, true, true) }); failed == nil {
			failed = err
		}
	}
	return reason, failed
}

func (s *amqpSession) settle(call func() error) error {
	abort := time.AfterFunc(amqpCloseWait, func() { _ = s.raw.Close() })
	defer abort.Stop()
	return call()
}

func (a *App) InspectAmqp(req model.HttpRequest) (model.AmqpBroker, error) {
	var found model.AmqpBroker
	if req.Amqp == nil {
		return found, errors.New("expected a RabbitMQ request")
	}
	req = withRequestFileRoot(req, fileWorkspaceStorePath())
	ctx, cancel := context.WithTimeout(updateBaseContext(a.ctx), 10*time.Second)
	defer cancel()
	if _, failed := a.linkSecretsIntoHTTP(ctx, &req); failed != nil {
		return found, errors.New(failed.Error)
	}
	if req.ResolveTemplates {
		resolved, err := resolveHTTPRequestTemplates(req, req.TemplateValues)
		if err != nil {
			return found, err
		}
		req = resolved
	}
	session, err := openAmqp(ctx, req)
	if err != nil {
		return found, errors.New(redactRequestError(err.Error(), append(requestAuthSecrets(req.Auth), req.SecretEnvironmentValues...)))
	}
	defer session.close()
	property := func(name string) string { return amqpHeaderText(session.conn.Properties[name]) }
	return model.AmqpBroker{Product: property("product"), Version: property("version"), Cluster: property("cluster_name")}, nil
}
