package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"runtime/debug"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const (
	natsPendingBuffer = 1 << 16
	natsPollEvery     = 500 * time.Millisecond
	natsConsumerIdle  = 30 * time.Second
	natsCleanupWait   = 2 * time.Second
)

type natsItem = brokerItem[natsMessage]

func newNatsCollector(ctx context.Context, onMessage func(natsMessage), decoder *natsDecoder) *brokerCollector[natsMessage] {
	emit, _ := ctx.Value(natsStreamKey{}).(func([]natsMessage))
	return &brokerCollector[natsMessage]{ctx: ctx, onMessage: onMessage, emit: emit, records: []natsMessage{}, prepare: func(message *natsMessage) int {
		decoder.apply(message)
		message.raw = nil
		size := len(message.Subject) + message.Size + 64
		if message.Value != nil {
			size += max(0, len(*message.Value)-message.Size)
		}
		for _, h := range message.Headers {
			size += len(h.Key) + len(h.Value) + 16
		}
		return size
	}}
}

func natsSubjects(values []string, required bool) ([]string, error) {
	var subjects []string
	seen := map[string]bool{}
	for _, value := range values {
		if strings.TrimSpace(value) == "" {
			continue
		}
		subject, err := natsSubject(value, true)
		if err != nil {
			return nil, err
		}
		if !seen[subject] {
			seen[subject] = true
			subjects = append(subjects, subject)
		}
	}
	if required && len(subjects) == 0 {
		return nil, errors.New("add at least one subject to listen to")
	}
	return subjects, nil
}

func natsSubscribe(ctx context.Context, req model.HttpRequest, onMessage func(natsMessage), resp *model.HttpResponse) error {
	resp.NatsMessages, resp.Body = true, "[]"
	stream := req.Nats.Source == "stream"
	subjects, err := natsSubjects(req.Nats.Subjects, !stream)
	if err != nil {
		return err
	}
	decoder, err := natsMessageDecoder(ctx, req)
	if err != nil {
		return err
	}
	collector := newNatsCollector(ctx, onMessage, decoder)
	noEnd := ""
	if !stream {
		noEnd = "live subjects have no end; stop after a message count, a duration or idle time"
	}
	stop, err := brokerStopRule(req.Nats.StopAfter, req.Nats.StopValue, req.Nats.StopField, req.TimeoutMs, collector.emit != nil, noEnd)
	if err != nil {
		return err
	}
	session, err := openNats(ctx, req, false)
	if err != nil {
		return err
	}
	defer session.close()
	var items <-chan natsItem
	if stream {
		var release func()
		items, release, err = natsReadStream(session, req, subjects)
		if release != nil {
			defer release()
		}
	} else {
		items, err = natsListen(session, req, subjects)
	}
	if err != nil {
		return session.explain(ctx, err)
	}
	reason, err := collectMessages(session.ctx, items, stop, collector)
	collector.flush()
	resp.Body, resp.Size = collector.body()
	if err != nil {
		return session.explain(ctx, err)
	}
	resp.StatusCode, resp.Status, resp.NatsStopReason = http.StatusOK, "Received", reason
	return nil
}

func natsListen(session *natsSession, req model.HttpRequest, subjects []string) (<-chan natsItem, error) {
	incoming := make(chan *nats.Msg, natsPendingBuffer)
	group := strings.TrimSpace(req.Nats.QueueGroup)
	if strings.ContainsAny(group, " \t\r\n") {
		return nil, errors.New("the queue group must not contain spaces")
	}
	for _, subject := range subjects {
		var err error
		if group == "" {
			_, err = session.ChanSubscribe(subject, incoming)
		} else {
			_, err = session.ChanQueueSubscribe(subject, group, incoming)
		}
		if err != nil {
			return nil, err
		}
	}
	ready, cancel := brokerDeadline(session.ctx, req)
	defer cancel()
	if err := session.FlushWithContext(ready); err != nil {
		return nil, err
	}
	if err := session.LastError(); err != nil {
		return nil, err
	}
	items := make(chan natsItem)
	go bufferItems(session.ctx, incoming, items, func(msg *nats.Msg) (natsItem, int) {
		return natsItem{message: natsMessageView(msg.Subject, msg.Reply, msg.Header, msg.Data)}, len(msg.Data)
	}, nats.ErrSlowConsumer, nats.ErrConnectionClosed)
	return items, nil
}

func natsReadStream(session *natsSession, req model.HttpRequest, subjects []string) (<-chan natsItem, func(), error) {
	n := req.Nats
	name := strings.TrimSpace(n.Stream)
	if name == "" {
		return nil, nil, errors.New("choose a JetStream stream")
	}
	js, err := jetstream.New(session.Conn)
	if err != nil {
		return nil, nil, err
	}
	ready, cancel := brokerDeadline(session.ctx, req)
	defer cancel()
	stream, err := js.Stream(ready, name)
	switch {
	case errors.Is(err, jetstream.ErrStreamNotFound):
		return nil, nil, fmt.Errorf("stream %q does not exist in this account", name)
	case errors.Is(err, jetstream.ErrInvalidStreamName):
		return nil, nil, fmt.Errorf("%q is not a valid stream name", name)
	case errors.Is(err, nats.ErrNoResponders):
		return nil, nil, jetstream.ErrJetStreamNotEnabled
	case err != nil:
		return nil, nil, err
	}
	info := stream.CachedInfo()
	config := jetstream.ConsumerConfig{AckPolicy: jetstream.AckNonePolicy, InactiveThreshold: natsConsumerIdle, MemoryStorage: true}
	if len(subjects) == 1 {
		config.FilterSubject = subjects[0]
	} else {
		config.FilterSubjects = subjects
	}
	first := info.State.FirstSeq
	var since time.Time
	switch defaultString(n.StartFrom, "all") {
	case "all":
		config.DeliverPolicy = jetstream.DeliverAllPolicy
	case "new":
		config.DeliverPolicy, first = jetstream.DeliverNewPolicy, info.State.LastSeq+1
	case "last":
		count, err := kafkaNumber(defaultString(n.StartValue, "100"), "message count")
		if err != nil || count < 1 {
			return nil, nil, errors.New("the number of last messages must be above 0")
		}
		if last := info.State.LastSeq; last >= uint64(count) {
			first = max(first, last-uint64(count)+1)
		}
		config.DeliverPolicy, config.OptStartSeq = jetstream.DeliverByStartSequencePolicy, max(first, 1)
	case "lastPerSubject":
		config.DeliverPolicy = jetstream.DeliverLastPerSubjectPolicy
		if len(subjects) == 0 {
			config.FilterSubject = ">"
		}
	case "sequence":
		sequence, err := strconv.ParseUint(strings.TrimSpace(n.StartValue), 10, 64)
		if err != nil || sequence == 0 {
			return nil, nil, errors.New("the start sequence must be a number above 0")
		}
		config.DeliverPolicy, config.OptStartSeq = jetstream.DeliverByStartSequencePolicy, sequence
		first = max(first, sequence)
	case "time":
		ms, err := kafkaTimestamp(n.StartValue)
		if err != nil {
			return nil, nil, err
		}
		since = time.UnixMilli(ms)
		config.DeliverPolicy, config.OptStartTime = jetstream.DeliverByStartTimePolicy, &since
	default:
		return nil, nil, errors.New("unknown start position")
	}
	items := make(chan natsItem)
	if info.Config.Retention == jetstream.WorkQueuePolicy {
		if config.DeliverPolicy == jetstream.DeliverLastPerSubjectPolicy {
			return nil, nil, errors.New("a work queue stream cannot be read by last message per subject; choose another start position")
		}
		go natsWalkStream(session.ctx, stream, name, subjects, max(first, 1), since, items)
		return items, nil, nil
	}
	consumer, err := stream.CreateConsumer(ready, config)
	if err != nil {
		return nil, nil, err
	}
	consumerName := consumer.CachedInfo().Name
	release := func() {
		cleanup, cancel := context.WithTimeout(context.Background(), natsCleanupWait)
		defer cancel()
		_ = stream.DeleteConsumer(cleanup, consumerName)
	}
	if consumer.CachedInfo().NumPending == 0 {
		go sendItem(session.ctx, items, natsItem{empty: true, last: true})
	}
	consuming, err := consumer.Consume(func(msg jetstream.Msg) {
		defer recoverItems(session.ctx, items)
		view := natsMessageView(msg.Subject(), "", msg.Headers(), msg.Data())
		view.Stream = name
		last := false
		if meta, err := msg.Metadata(); err == nil {
			view.Sequence, view.Timestamp = strconv.FormatUint(meta.Sequence.Stream, 10), meta.Timestamp.UTC()
			last = meta.NumPending == 0
		}
		sendItem(session.ctx, items, natsItem{message: view, last: last})
	}, jetstream.ConsumeErrHandler(func(_ jetstream.ConsumeContext, err error) {
		if errors.Is(err, jetstream.ErrConsumerDeleted) || errors.Is(err, jetstream.ErrConsumerNotFound) {
			sendItem(session.ctx, items, natsItem{err: errors.New("the server removed the reader of this stream; read it again")})
		}
	}))
	if err != nil {
		release()
		return nil, nil, err
	}
	return items, func() {
		consuming.Stop()
		release()
	}, nil
}

func natsWalkStream(ctx context.Context, stream jetstream.Stream, name string, subjects []string, next uint64, since time.Time, items chan<- natsItem) {
	defer recoverItems(ctx, items)
	filters := subjects
	if len(filters) == 0 {
		filters = []string{">"}
	}
	heads := map[string]*jetstream.RawStreamMsg{}
	fail := func(err error) { sendItem(ctx, items, natsItem{err: err}) }
	for {
		for _, filter := range filters {
			if head := heads[filter]; head != nil && head.Sequence >= next {
				continue
			}
			head, err := stream.GetMsg(ctx, next, jetstream.WithGetMsgSubject(filter))
			if errors.Is(err, jetstream.ErrMsgNotFound) {
				delete(heads, filter)
				continue
			}
			if err != nil {
				fail(err)
				return
			}
			heads[filter] = head
		}
		if len(heads) == 0 {
			if !sendItem(ctx, items, natsItem{empty: true, last: true}) {
				return
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(natsPollEvery):
			}
			continue
		}
		var found *jetstream.RawStreamMsg
		for _, head := range heads {
			if found == nil || head.Sequence < found.Sequence {
				found = head
			}
		}
		next = found.Sequence + 1
		if found.Time.Before(since) {
			continue
		}
		view := natsMessageView(found.Subject, "", found.Header, found.Data)
		view.Stream, view.Sequence, view.Timestamp = name, strconv.FormatUint(found.Sequence, 10), found.Time.UTC()
		if !sendItem(ctx, items, natsItem{message: view}) {
			return
		}
	}
}

func (a *App) InspectNats(req model.HttpRequest) (model.NatsDiscovery, error) {
	var found model.NatsDiscovery
	if req.Nats == nil {
		return found, errors.New("expected a NATS request")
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
	found, err := discoverNats(ctx, req)
	if err != nil {
		return found, errors.New(redactRequestError(err.Error(), append(requestAuthSecrets(req.Auth), req.SecretEnvironmentValues...)))
	}
	return found, nil
}

func discoverNats(ctx context.Context, req model.HttpRequest) (model.NatsDiscovery, error) {
	found := model.NatsDiscovery{Endpoints: []model.NatsEndpoint{}, Streams: []model.NatsStream{}}
	session, err := openNats(ctx, req, true)
	if err != nil {
		return found, err
	}
	defer session.close()
	found.Server, found.Version = session.ConnectedServerName(), session.ConnectedServerVersion()
	streams := make(chan []model.NatsStream, 1)
	go func() {
		var listed []model.NatsStream
		defer func() {
			if r := recover(); r != nil {
				log.Printf("kurlo: listing NATS streams panicked: %v\n%s", r, debug.Stack())
				listed = []model.NatsStream{}
			}
			streams <- listed
		}()
		listed = natsStreams(session)
	}()
	found.Endpoints = natsEndpoints(session)
	found.Streams = <-streams
	return found, nil
}

func natsStreams(session *natsSession) []model.NatsStream {
	list := []model.NatsStream{}
	js, err := jetstream.New(session.Conn)
	if err != nil {
		return list
	}
	ctx, cancel := context.WithTimeout(session.ctx, natsCleanupWait)
	defer cancel()
	for info := range js.ListStreams(ctx).Info() {
		subjects := info.Config.Subjects
		if subjects == nil {
			subjects = []string{}
		}
		list = append(list, model.NatsStream{Name: info.Config.Name, Subjects: subjects, Messages: info.State.Msgs})
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Name < list[j].Name })
	return list
}

func natsEndpoints(session *natsSession) []model.NatsEndpoint {
	list := []model.NatsEndpoint{}
	replies := make(chan *nats.Msg, 256)
	inbox := session.NewRespInbox()
	if _, err := session.ChanSubscribe(inbox, replies); err != nil {
		return list
	}
	if err := session.PublishRequest("$SRV.INFO", inbox, nil); err != nil {
		return list
	}
	seen := map[string]bool{}
	wait := time.NewTimer(time.Second)
	defer wait.Stop()
	for {
		select {
		case <-session.ctx.Done():
			return list
		case <-wait.C:
			sort.Slice(list, func(i, j int) bool { return list[i].Subject < list[j].Subject })
			return list
		case reply := <-replies:
			if len(reply.Data) == 0 {
				return list
			}
			var info struct {
				Name        string `json:"name"`
				Description string `json:"description"`
				Endpoints   []struct {
					Name    string `json:"name"`
					Subject string `json:"subject"`
				} `json:"endpoints"`
			}
			wait.Reset(300 * time.Millisecond)
			if json.Unmarshal(reply.Data, &info) != nil {
				continue
			}
			for _, endpoint := range info.Endpoints {
				if seen[endpoint.Subject] {
					continue
				}
				seen[endpoint.Subject] = true
				list = append(list, model.NatsEndpoint{Subject: endpoint.Subject, Service: info.Name, Name: endpoint.Name, Description: info.Description})
			}
		}
	}
}
