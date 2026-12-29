package api

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

const (
	amqpCloseWait  = time.Second
	amqpSettleWait = 250 * time.Millisecond
	amqpReplyTo    = "amq.rabbitmq.reply-to"
	amqpNameMax    = 255
)

var amqpReasonCode = regexp.MustCompile(`^[A-Z_]+ - `)

type amqpStreamKey struct{}

type amqpTarget struct {
	addr   string
	host   string
	vhost  string
	secure bool
	user   *url.Userinfo
}

type amqpSession struct {
	conn    *amqp.Connection
	raw     net.Conn
	ctx     context.Context
	cancel  context.CancelCauseFunc
	blocked atomic.Pointer[string]
}

type amqpProperties struct {
	ContentType     string     `json:"contentType,omitempty"`
	ContentEncoding string     `json:"contentEncoding,omitempty"`
	MessageID       string     `json:"messageId,omitempty"`
	CorrelationID   string     `json:"correlationId,omitempty"`
	ReplyTo         string     `json:"replyTo,omitempty"`
	Type            string     `json:"type,omitempty"`
	AppID           string     `json:"appId,omitempty"`
	UserID          string     `json:"userId,omitempty"`
	Expiration      string     `json:"expiration,omitempty"`
	Priority        uint8      `json:"priority,omitempty"`
	Persistent      bool       `json:"persistent,omitempty"`
	Timestamp       *time.Time `json:"timestamp,omitempty"`
}

type amqpMessage struct {
	Exchange    string         `json:"exchange"`
	RoutingKey  string         `json:"routingKey"`
	Value       *string        `json:"value"`
	Encoding    string         `json:"encoding,omitempty"`
	Headers     []brokerHeader `json:"headers"`
	Properties  amqpProperties `json:"properties"`
	Redelivered bool           `json:"redelivered,omitempty"`
	Timestamp   time.Time      `json:"timestamp"`
	Size        int            `json:"size"`
}

type amqpReceipt struct {
	Exchange   string `json:"exchange"`
	RoutingKey string `json:"routingKey"`
	Size       int    `json:"size"`
	MessageID  string `json:"messageId,omitempty"`
}

func amqpAddress(raw string) (amqpTarget, error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") {
		raw = "amqp://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || strings.ContainsAny(u.Host, "{} ") {
		return amqpTarget{}, errors.New("enter a broker address such as amqp://localhost:5672")
	}
	port := "5672"
	target := amqpTarget{host: u.Hostname(), vhost: strings.TrimPrefix(u.Path, "/"), user: u.User}
	switch strings.ToLower(u.Scheme) {
	case "amqp":
	case "amqps":
		port, target.secure = "5671", true
	default:
		return amqpTarget{}, fmt.Errorf("the address uses %s://; use amqp:// or amqps://", u.Scheme)
	}
	if target.vhost == "" {
		target.vhost = "/"
	}
	target.addr = net.JoinHostPort(target.host, defaultString(u.Port(), port))
	return target, nil
}

func amqpAuth(req model.HttpRequest, target amqpTarget) (amqp.Authentication, error) {
	a := req.Auth
	switch a.Type {
	case "", "none", "inherit":
		if target.user != nil {
			password, _ := target.user.Password()
			return &amqp.PlainAuth{Username: target.user.Username(), Password: password}, nil
		}
		return &amqp.PlainAuth{Username: "guest", Password: "guest"}, nil
	case "basic":
		if a.Username == "" {
			return nil, errors.New("enter the RabbitMQ username")
		}
		return &amqp.PlainAuth{Username: a.Username, Password: a.Password}, nil
	case "bearer", "oauth2":
		if a.Token == "" {
			return nil, errors.New("enter the access token")
		}
		return &amqp.PlainAuth{Password: a.Token}, nil
	case "clientcert":
		if !target.secure {
			return nil, errors.New("signing in with a client certificate needs an amqps:// address")
		}
		if !clientCertConfigFor(req).enabled() {
			return nil, errors.New("choose the client certificate in Settings to sign in with it")
		}
		return &amqp.ExternalAuth{}, nil
	}
	return nil, errors.New("RabbitMQ does not support this auth type; choose a username and password, a token or a client certificate")
}

func openAmqp(ctx context.Context, req model.HttpRequest) (*amqpSession, error) {
	target, err := amqpAddress(req.URL)
	if err != nil {
		return nil, err
	}
	auth, err := amqpAuth(req, target)
	if err != nil {
		return nil, err
	}
	certs, err := requestClientCertificates(req)
	if err != nil {
		return nil, err
	}
	connect, stop := brokerDeadline(ctx, req)
	defer stop()
	session, err := connectAmqp(ctx, connect, req, target, auth, certs)
	switch {
	case err == nil:
		return session, nil
	case ctx.Err() != nil:
		return nil, ctx.Err()
	case errors.Is(connect.Err(), context.DeadlineExceeded):
		return nil, fmt.Errorf("the broker did not answer within %d ms; raise Request timeout in Settings or check the address", req.TimeoutMs)
	}
	return nil, amqpConnectError(err, req, target)
}

func connectAmqp(ctx, connect context.Context, req model.HttpRequest, target amqpTarget, auth amqp.Authentication, certs []tls.Certificate) (*amqpSession, error) {
	scheme := "mqtt"
	if target.secure {
		scheme = "mqtts"
	}
	raw, err := dialMqttTCP(connect, req, mqttTarget{scheme: scheme, addr: target.addr})
	if err != nil {
		return nil, err
	}
	if target.secure {
		secured := tls.Client(raw, netcfg.ApplyRoots(&tls.Config{MinVersion: tls.VersionTLS12, ServerName: target.host, InsecureSkipVerify: netcfg.SkipTLSVerify(req.EnableSSLVerification), Certificates: certs}))
		if err := secured.HandshakeContext(connect); err != nil {
			_ = raw.Close()
			return nil, err
		}
		raw = secured
	}
	abort := context.AfterFunc(connect, func() { _ = raw.Close() })
	properties := amqp.NewConnectionProperties()
	properties.SetClientConnectionName("kurlo")
	conn, err := amqp.Open(raw, amqp.Config{Vhost: target.vhost, SASL: []amqp.Authentication{auth}, Locale: "en_US", Properties: properties})
	if !abort() && err == nil {
		err = connect.Err()
	}
	if err != nil {
		_ = raw.Close()
		return nil, err
	}
	session := &amqpSession{conn: conn, raw: raw}
	session.ctx, session.cancel = context.WithCancelCause(ctx)
	blocking := conn.NotifyBlocked(make(chan amqp.Blocking, 4))
	go func() {
		for notice := range blocking {
			if notice.Active {
				session.blocked.Store(&notice.Reason)
			} else {
				session.blocked.Store(nil)
			}
		}
	}()
	session.watch(conn.NotifyClose(make(chan *amqp.Error, 1)))
	return session, nil
}

func (s *amqpSession) watch(closed <-chan *amqp.Error) {
	go func() {
		if err := <-closed; err != nil {
			s.cancel(err)
		}
	}()
}

func (s *amqpSession) channel(wait context.Context) (*amqp.Channel, error) {
	var ch *amqp.Channel
	err := s.within(wait, func() (err error) {
		ch, err = s.conn.Channel()
		return err
	})
	if err != nil {
		return nil, err
	}
	s.watch(ch.NotifyClose(make(chan *amqp.Error, 1)))
	return ch, nil
}

func (s *amqpSession) within(wait context.Context, call func() error) error {
	done := make(chan struct{})
	defer close(done)
	stop := context.AfterFunc(wait, func() {
		select {
		case <-done:
		case <-time.After(amqpSettleWait):
			_ = s.raw.Close()
		}
	})
	defer stop()
	return call()
}

func (s *amqpSession) close() {
	if s.blocked.Load() == nil {
		abort := time.AfterFunc(amqpCloseWait, func() { _ = s.raw.Close() })
		_ = s.conn.Close()
		abort.Stop()
	}
	_ = s.raw.Close()
	s.cancel(context.Canceled)
}

func amqpConnectError(err error, req model.HttpRequest, target amqpTarget) error {
	anonymous := target.user == nil && (req.Auth.Type == "" || req.Auth.Type == "none" || req.Auth.Type == "inherit")
	var refused *amqp.Error
	switch {
	case errors.Is(err, amqp.ErrSASL):
		return errors.New("the broker does not accept this way of signing in; choose another auth type or enable it on the broker")
	case errors.As(err, &refused) && refused.Code == amqp.AccessRefused && anonymous:
		return errors.New("the broker rejected guest, which usually works only on the broker's own machine; choose the auth type in Auth")
	case errors.As(err, &refused) && refused.Code == amqp.AccessRefused:
		return fmt.Errorf("the broker rejected the sign-in: %s", amqpReason(refused))
	case errors.As(err, &refused) && refused.Code == amqp.NotAllowed:
		return fmt.Errorf("the broker refused virtual host %q: %s", target.vhost, amqpReason(refused))
	case refused != nil, errors.Is(err, io.EOF), errors.Is(err, io.ErrUnexpectedEOF):
		return errors.New("this port does not answer as RabbitMQ; use 5672 for amqp:// and 5671 for amqps://, not the management port 15672")
	}
	return fmt.Errorf("could not connect to RabbitMQ: %w", err)
}

func amqpReason(err *amqp.Error) string {
	return amqpReasonCode.ReplaceAllString(err.Reason, "")
}

func (s *amqpSession) explain(ctx, wait context.Context, req model.HttpRequest, err error) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	var refused *amqp.Error
	if !errors.As(context.Cause(s.ctx), &refused) || !refused.Server {
		if !errors.As(err, &refused) || !refused.Server {
			refused = nil
		}
	}
	if refused == nil {
		if reason := s.blocked.Load(); reason != nil {
			return fmt.Errorf("the broker is not taking messages right now: it is %s", *reason)
		}
		if errors.Is(wait.Err(), context.DeadlineExceeded) {
			return fmt.Errorf("the broker did not answer within %d ms", req.TimeoutMs)
		}
		var lost *amqp.Error
		if s.ctx.Err() != nil || errors.As(err, &lost) {
			return errors.New("the broker closed the connection")
		}
		return err
	}
	reason := amqpReason(refused)
	switch refused.Code {
	case amqp.NotFound:
		return fmt.Errorf("the broker has %s", reason)
	case amqp.AccessRefused:
		if strings.Contains(reason, "configure access to queue") {
			return fmt.Errorf("the account may not create a temporary queue with this name; set the allowed prefix in Settings, Temporary queue prefix: %s", reason)
		}
		return fmt.Errorf("the account is not allowed to do this: %s", reason)
	case amqp.ResourceLocked:
		return fmt.Errorf("another connection keeps this queue to itself: %s", reason)
	case amqp.NotImplemented:
		return fmt.Errorf("this queue cannot be read here; RabbitMQ streams are not supported: %s", reason)
	}
	return fmt.Errorf("the broker refused: %s", reason)
}

func amqpName(value, what string) (string, error) {
	value = strings.TrimSpace(value)
	if len(value) > amqpNameMax {
		return "", fmt.Errorf("%s is longer than %d bytes", what, amqpNameMax)
	}
	return value, nil
}

func amqpOutgoing(req model.HttpRequest) (string, string, amqp.Publishing, error) {
	var msg amqp.Publishing
	a := req.Amqp
	exchange, err := amqpName(a.Exchange, "the exchange")
	if err != nil {
		return "", "", msg, err
	}
	key, err := amqpName(a.RoutingKey, "the routing key")
	if err != nil {
		return "", "", msg, err
	}
	if exchange == "" && key == "" {
		return "", "", msg, errors.New("enter a routing key; without an exchange it is the name of the queue")
	}
	format := defaultString(a.Format, "json")
	if format != "json" || strings.TrimSpace(req.Body) != "" {
		if msg.Body, err = kafkaFieldBytes(req.Body, format, "body"); err != nil {
			return "", "", msg, err
		}
	}
	msg.ContentType = strings.TrimSpace(a.ContentType)
	if msg.ContentType == "" {
		msg.ContentType = map[string]string{"json": "application/json", "text": "text/plain"}[format]
	}
	msg.ContentType = defaultString(msg.ContentType, "application/octet-stream")
	msg.DeliveryMode = amqp.Persistent
	if a.Transient {
		msg.DeliveryMode = amqp.Transient
	}
	msg.MessageId, msg.CorrelationId = strings.TrimSpace(a.MessageID), strings.TrimSpace(a.CorrelationID)
	msg.Type, msg.AppId = strings.TrimSpace(a.MessageType), strings.TrimSpace(a.AppID)
	for _, property := range []string{msg.ContentType, msg.MessageId, msg.CorrelationId, msg.Type, msg.AppId} {
		if len(property) > amqpNameMax {
			return "", "", msg, fmt.Errorf("a message property is longer than %d bytes", amqpNameMax)
		}
	}
	if value := strings.TrimSpace(a.Expiration); value != "" {
		if _, err := strconv.ParseUint(value, 10, 32); err != nil {
			return "", "", msg, errors.New("the expiration must be a number of milliseconds")
		}
		msg.Expiration = value
	}
	if value := strings.TrimSpace(a.Priority); value != "" {
		priority, err := strconv.ParseUint(value, 10, 8)
		if err != nil {
			return "", "", msg, errors.New("the priority must be a number from 0 to 255")
		}
		msg.Priority = uint8(priority)
	}
	for _, h := range req.Headers {
		if !h.Enabled {
			continue
		}
		name, err := amqpName(h.Key, "a header name")
		if err != nil {
			return "", "", msg, err
		}
		if name == "" {
			return "", "", msg, errors.New("a header has no name")
		}
		if msg.Headers == nil {
			msg.Headers = amqp.Table{}
		}
		msg.Headers[name] = h.Value
	}
	return exchange, key, msg, nil
}

func amqpHeaderText(value any) string {
	switch v := value.(type) {
	case nil:
		return ""
	case string:
		return v
	case []byte:
		return string(v)
	case time.Time:
		return v.UTC().Format(time.RFC3339)
	case amqp.Table, []any:
		if text, err := json.Marshal(v); err == nil {
			return string(text)
		}
	}
	return fmt.Sprint(value)
}

func amqpHeaderRows(headers amqp.Table) []brokerHeader {
	rows := make([]brokerHeader, 0, len(headers))
	for key, value := range headers {
		rows = append(rows, brokerHeader{key, amqpHeaderText(value)})
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Key < rows[j].Key })
	return rows
}

func amqpMessageView(d amqp.Delivery) amqpMessage {
	data := d.Body
	if data == nil {
		data = []byte{}
	}
	value, encoding := kafkaBytes(data)
	view := amqpMessage{Exchange: d.Exchange, RoutingKey: d.RoutingKey, Value: value, Encoding: encoding, Headers: amqpHeaderRows(d.Headers), Redelivered: d.Redelivered, Timestamp: time.Now().UTC(), Size: len(data), Properties: amqpProperties{
		ContentType: d.ContentType, ContentEncoding: d.ContentEncoding, MessageID: d.MessageId, CorrelationID: d.CorrelationId, ReplyTo: d.ReplyTo,
		Type: d.Type, AppID: d.AppId, UserID: d.UserId, Expiration: d.Expiration, Priority: d.Priority, Persistent: d.DeliveryMode == amqp.Persistent,
	}}
	if !d.Timestamp.IsZero() {
		sent := d.Timestamp.UTC()
		view.Properties.Timestamp = &sent
	}
	return view
}

func executeAmqp(ctx context.Context, req model.HttpRequest, onMessage func(amqpMessage)) model.HttpResponse {
	start := time.Now()
	resp := model.HttpResponse{Headers: []model.KeyValue{}, Connection: model.ConnectionInfo{Protocol: "AMQP 0-9-1"}}
	var err error
	switch defaultString(req.Amqp.Mode, "publish") {
	case "publish":
		err = amqpPublish(ctx, req, &resp)
	case "request":
		err = amqpRequest(ctx, req, &resp)
	case "consume":
		err = amqpConsume(ctx, req, onMessage, &resp)
	default:
		err = errors.New("choose Publish, Request or Consume")
	}
	if resp.Duration == 0 {
		resp.Duration = time.Since(start).Milliseconds()
	}
	if err != nil {
		resp.Error, resp.StatusCode, resp.Status = err.Error(), 0, ""
	}
	return resp
}

func amqpUnrouted(exchange, key string) error {
	if exchange == "" {
		return fmt.Errorf("no queue is named %q, so the message was dropped", key)
	}
	return fmt.Errorf("no queue is bound to exchange %q for routing key %q, so the message was dropped", exchange, key)
}

func amqpPublish(ctx context.Context, req model.HttpRequest, resp *model.HttpResponse) error {
	exchange, key, msg, err := amqpOutgoing(req)
	if err != nil {
		return err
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
	returned := ch.NotifyReturn(make(chan amqp.Return, 1))
	var confirm *amqp.DeferredConfirmation
	err = session.within(wait, func() (err error) {
		if err = ch.Confirm(false); err == nil {
			confirm, err = ch.PublishWithDeferredConfirm(exchange, key, true, false, msg)
		}
		return err
	})
	if err != nil {
		return session.explain(ctx, wait, req, err)
	}
	select {
	case <-wait.Done():
		return session.explain(ctx, wait, req, wait.Err())
	case <-confirm.Done():
	}
	if !confirm.Acked() {
		select {
		case <-session.ctx.Done():
			return session.explain(ctx, wait, req, session.ctx.Err())
		case <-time.After(amqpSettleWait):
			return errors.New("the broker could not store the message and rejected it")
		}
	}
	select {
	case message, ok := <-returned:
		if ok && message.ReplyCode == amqp.NoRoute {
			return amqpUnrouted(exchange, key)
		}
	default:
	}
	resp.StatusCode, resp.Status = http.StatusOK, "Accepted"
	body, _ := json.Marshal(amqpReceipt{Exchange: exchange, RoutingKey: key, Size: len(msg.Body), MessageID: msg.MessageId})
	resp.Body, resp.Size = string(body), int64(len(body))
	return nil
}

func amqpRequest(ctx context.Context, req model.HttpRequest, resp *model.HttpResponse) error {
	exchange, key, msg, err := amqpOutgoing(req)
	if err != nil {
		return err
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
	msg.ReplyTo, msg.CorrelationId = amqpReplyTo, defaultString(msg.CorrelationId, randomUUID())
	returned := ch.NotifyReturn(make(chan amqp.Return, 1))
	var replies <-chan amqp.Delivery
	sent := time.Now()
	err = session.within(wait, func() (err error) {
		if replies, err = ch.Consume(amqpReplyTo, "", true, false, false, false, nil); err == nil {
			sent = time.Now()
			err = ch.Publish(exchange, key, true, false, msg)
		}
		return err
	})
	if err != nil {
		return session.explain(ctx, wait, req, err)
	}
	foreign := 0
	for {
		select {
		case message, ok := <-returned:
			if ok && message.ReplyCode == amqp.NoRoute {
				return amqpUnrouted(exchange, key)
			}
			returned = nil
		case reply, ok := <-replies:
			if !ok {
				replies = nil
				continue
			}
			if reply.CorrelationId != "" && reply.CorrelationId != msg.CorrelationId {
				foreign++
				continue
			}
			resp.Duration = max(time.Since(sent).Milliseconds(), 1)
			if reply.CorrelationId == "" {
				resp.Warnings = append(resp.Warnings, "The service did not copy correlation-id into its reply. Most RabbitMQ clients would ignore such a reply.")
			}
			amqpReply(reply, resp)
			return nil
		case <-wait.Done():
			if ctx.Err() == nil && session.ctx.Err() == nil && session.blocked.Load() == nil {
				resp.Duration = time.Since(sent).Milliseconds()
				if foreign > 0 {
					return fmt.Errorf("no matching reply within %d ms: the service answered with another correlation-id, but it must return the one it received", req.TimeoutMs)
				}
				return fmt.Errorf("no reply within %d ms; the message is in a queue, but no service answered to its reply-to address. Check that the service is running, or raise Request timeout in Settings", req.TimeoutMs)
			}
			return session.explain(ctx, wait, req, wait.Err())
		}
	}
}

func amqpReply(reply amqp.Delivery, resp *model.HttpResponse) {
	add := func(name, value string) {
		if value != "" {
			resp.Headers = append(resp.Headers, model.KeyValue{Key: name, Value: value, Enabled: true})
		}
	}
	add("content-type", reply.ContentType)
	add("content-encoding", reply.ContentEncoding)
	add("correlation-id", reply.CorrelationId)
	add("message-id", reply.MessageId)
	add("type", reply.Type)
	add("app-id", reply.AppId)
	for _, h := range amqpHeaderRows(reply.Headers) {
		resp.Headers = append(resp.Headers, model.KeyValue{Key: h.Key, Value: h.Value, Enabled: true})
	}
	resp.Body, resp.Size = string(reply.Body), int64(len(reply.Body))
	resp.BodyIsBinary, resp.BodySniffedType = classifyResponseBody(reply.Body, resp.Headers)
	resp.StatusCode, resp.Status = http.StatusOK, "Replied"
}
