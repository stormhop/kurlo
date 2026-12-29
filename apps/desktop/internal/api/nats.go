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
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/nats-io/nkeys"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

const (
	brokerNoTimeout     = 24 * time.Hour
	natsCredentialsMax  = 64 << 10
	natsServiceError    = "Nats-Service-Error"
	natsServiceCode     = "Nats-Service-Error-Code"
	natsCredentialsMark = "-----BEGIN NATS USER JWT-----"
)

type natsStreamKey struct{}

type brokerHeader struct {
	Key   string `json:"key"`
	Value string `json:"value"`
}

type natsMessage struct {
	Subject   string         `json:"subject"`
	Value     *string        `json:"value"`
	Encoding  string         `json:"encoding,omitempty"`
	Headers   []brokerHeader `json:"headers"`
	Reply     string         `json:"reply,omitempty"`
	Stream    string         `json:"stream,omitempty"`
	Sequence  string         `json:"sequence,omitempty"`
	Timestamp time.Time      `json:"timestamp"`
	Size      int            `json:"size"`
	Schema    string         `json:"schema,omitempty"`
	Issue     string         `json:"issue,omitempty"`
	raw       []byte
}

type natsReceipt struct {
	Subject   string `json:"subject"`
	Size      int    `json:"size"`
	Stream    string `json:"stream,omitempty"`
	Sequence  uint64 `json:"sequence,omitempty"`
	Duplicate bool   `json:"duplicate,omitempty"`
	MessageID string `json:"messageId,omitempty"`
}

type natsSession struct {
	*nats.Conn
	ctx    context.Context
	cancel context.CancelCauseFunc
}

type natsDialer struct {
	req     model.HttpRequest
	session context.Context
	connect context.Context
	secure  bool
	mu      sync.Mutex
	last    error
}

func (d *natsDialer) Dial(_, address string) (net.Conn, error) {
	scheme := "mqtt"
	if d.secure {
		scheme = "mqtts"
	}
	conn, err := dialMqttTCP(d.connect, d.req, mqttTarget{scheme: scheme, addr: address})
	if err != nil {
		d.mu.Lock()
		d.last = err
		d.mu.Unlock()
		return nil, err
	}
	context.AfterFunc(d.session, func() { _ = conn.Close() })
	return conn, nil
}

func (d *natsDialer) failure() error {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.last
}

func natsServers(raw string) ([]string, bool, error) {
	var servers []string
	secure := false
	web := 0
	for i, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		if !strings.Contains(part, "://") {
			part = "nats://" + part
		}
		u, err := url.Parse(part)
		if err != nil || u.Hostname() == "" || strings.ContainsAny(u.Host, "{} ") {
			return nil, false, fmt.Errorf("server %d must be an address such as nats://localhost:4222", i+1)
		}
		port := "4222"
		switch u.Scheme = strings.ToLower(u.Scheme); u.Scheme {
		case "nats":
		case "tls":
			secure = true
		case "ws":
			port = "80"
			web++
		case "wss":
			port, secure = "443", true
			web++
		default:
			return nil, false, fmt.Errorf("server %d uses %s://; use nats://, tls://, ws:// or wss://", i+1, u.Scheme)
		}
		if u.Port() == "" {
			u.Host = net.JoinHostPort(u.Hostname(), port)
		}
		servers = append(servers, u.String())
	}
	if web > 0 && web != len(servers) {
		return nil, false, errors.New("use either WebSocket or plain NATS addresses in one request, not both")
	}
	return servers, secure, nil
}

func natsCredentials(root, value string) ([]byte, error) {
	if strings.Contains(value, natsCredentialsMark) {
		return []byte(value), nil
	}
	path := resolveRequestFilePath(root, value)
	if path == "" {
		return nil, errors.New("choose a .creds file")
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("could not read the credentials file: %w", err)
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, natsCredentialsMax+1))
	if err != nil {
		return nil, fmt.Errorf("could not read the credentials file: %w", err)
	}
	if len(data) > natsCredentialsMax {
		return nil, errors.New("the credentials file is too large")
	}
	return data, nil
}

func natsCredentialSecrets(value string) []string {
	if !strings.Contains(value, natsCredentialsMark) {
		return nil
	}
	secrets := []string{value}
	for _, line := range strings.Split(value, "\n") {
		if line = strings.TrimSpace(line); len(line) > 40 && !strings.HasPrefix(line, "-") {
			secrets = append(secrets, line)
		}
	}
	return secrets
}

func natsAuth(req model.HttpRequest) (nats.Option, error) {
	a := req.Auth
	switch a.Type {
	case "", "none", "inherit":
		return nil, nil
	case "basic":
		if a.Username == "" {
			return nil, errors.New("enter the NATS username")
		}
		return nats.UserInfo(a.Username, a.Password), nil
	case "bearer", "oauth2":
		if a.Token == "" {
			return nil, errors.New("enter the NATS token")
		}
		return nats.Token(a.Token), nil
	case "nkey":
		pair, err := nkeys.FromSeed([]byte(strings.TrimSpace(a.NatsSeed)))
		if err != nil {
			return nil, errors.New("the NKey seed is not valid; a user seed starts with SU")
		}
		public, err := pair.PublicKey()
		if err != nil || !nkeys.IsValidPublicUserKey(public) {
			return nil, errors.New("the NKey seed is not a user seed; a user seed starts with SU")
		}
		return nats.Nkey(public, pair.Sign), nil
	case "natscreds":
		data, err := natsCredentials(req.FileRoot, a.NatsCredentials)
		if err != nil {
			return nil, err
		}
		if _, err := nkeys.ParseDecoratedJWT(data); err != nil {
			return nil, errors.New("the credentials have no user JWT; use a .creds file created with nsc")
		}
		if _, err := nkeys.ParseDecoratedUserNKey(data); err != nil {
			return nil, errors.New("the credentials have no user NKey seed; use a .creds file created with nsc")
		}
		return nats.UserCredentialBytes(data), nil
	}
	return nil, errors.New("NATS does not support this auth type; choose a username and password, a token, an NKey or a credentials file")
}

func openNats(ctx context.Context, req model.HttpRequest, tolerant bool) (*natsSession, error) {
	servers, secure, err := natsServers(req.URL)
	if err != nil {
		return nil, err
	}
	authOption, err := natsAuth(req)
	if err != nil {
		return nil, err
	}
	certs, err := requestClientCertificates(req)
	if err != nil {
		return nil, err
	}
	tlsConfig := netcfg.ApplyRoots(&tls.Config{MinVersion: tls.VersionTLS12, InsecureSkipVerify: netcfg.SkipTLSVerify(req.EnableSSLVerification), Certificates: certs})
	target := natsTarget{servers: servers, secure: secure || req.Nats.HandshakeFirst, auth: authOption, tls: tlsConfig, tolerant: tolerant}
	session, err := connectNats(ctx, req, target)
	if err == nil || target.secure || ctx.Err() != nil {
		return session, err
	}
	if !errors.Is(err, nats.ErrTLS) && (len(certs) == 0 || natsSignInRefused(err)) {
		return nil, err
	}
	target.secure = true
	session, secureErr := connectNats(ctx, req, target)
	if errors.Is(secureErr, nats.ErrSecureConnWanted) {
		return nil, err
	}
	return session, secureErr
}

type natsTarget struct {
	servers  []string
	secure   bool
	auth     nats.Option
	tls      *tls.Config
	tolerant bool
}

func natsSignInRefused(err error) bool {
	return errors.Is(err, nats.ErrAuthorization) || errors.Is(err, nats.ErrAuthExpired) || errors.Is(err, nats.ErrAuthRevoked) || errors.Is(err, nats.ErrAccountAuthExpired)
}

func connectNats(ctx context.Context, req model.HttpRequest, target natsTarget) (*natsSession, error) {
	timeout := brokerNoTimeout
	if req.TimeoutMs > 0 {
		timeout = time.Duration(req.TimeoutMs) * time.Millisecond
	}
	session, cancel := context.WithCancelCause(ctx)
	connect, stop := context.WithTimeout(session, timeout)
	defer stop()
	dialer := &natsDialer{req: req, session: session, connect: connect, secure: target.secure}
	options := []nats.Option{
		nats.Name("kurlo"),
		nats.Timeout(timeout),
		nats.NoReconnect(),
		nats.SkipHostLookup(),
		nats.IgnoreDiscoveredServers(),
		nats.SetCustomDialer(dialer),
		nats.ErrorHandler(func(_ *nats.Conn, _ *nats.Subscription, err error) {
			if !target.tolerant {
				cancel(err)
			}
		}),
		nats.ClosedHandler(func(nc *nats.Conn) {
			err := nc.LastError()
			if err == nil {
				err = nats.ErrConnectionClosed
			}
			cancel(err)
		}),
	}
	if target.secure {
		options = append(options, nats.Secure(target.tls))
	}
	if target.auth != nil {
		options = append(options, target.auth)
	}
	if req.Nats.HandshakeFirst {
		options = append(options, nats.TLSHandshakeFirst())
	}
	if prefix := strings.TrimSpace(req.Nats.InboxPrefix); prefix != "" {
		options = append(options, nats.CustomInboxPrefix(prefix))
	}
	nc, err := nats.Connect(strings.Join(target.servers, ","), options...)
	if err != nil {
		timedOut := errors.Is(connect.Err(), context.DeadlineExceeded)
		cancel(err)
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if timedOut || errors.Is(err, os.ErrDeadlineExceeded) || errors.Is(err, nats.ErrTimeout) {
			return nil, fmt.Errorf("the server did not answer within %d ms; raise Request timeout in Settings or check the address", req.TimeoutMs)
		}
		if errors.Is(err, nats.ErrNoServers) && dialer.failure() != nil {
			err = dialer.failure()
		}
		return nil, natsConnectError(err, req)
	}
	return &natsSession{Conn: nc, ctx: session, cancel: cancel}, nil
}

func (s *natsSession) close() {
	s.Conn.Close()
	s.cancel(context.Canceled)
}

func natsConnectError(err error, req model.HttpRequest) error {
	switch {
	case natsSignInRefused(err):
		if req.Auth.Type == "" || req.Auth.Type == "none" || req.Auth.Type == "inherit" {
			return fmt.Errorf("the server requires sign-in; choose the auth type in Auth: %w", err)
		}
		return fmt.Errorf("the server rejected the sign-in: %w", err)
	case errors.Is(err, nats.ErrSecureConnWanted):
		return fmt.Errorf("the server does not offer TLS; use nats:// instead of tls://: %w", err)
	}
	return fmt.Errorf("could not connect to the NATS server: %w", err)
}

func (s *natsSession) explain(parent context.Context, err error) error {
	if parent.Err() != nil {
		return parent.Err()
	}
	if cause := context.Cause(s.ctx); cause != nil && !errors.Is(cause, context.Canceled) && !errors.Is(cause, context.DeadlineExceeded) {
		err = cause
	}
	switch {
	case errors.Is(err, nats.ErrPermissionViolation) && strings.Contains(err.Error(), "_INBOX"):
		return fmt.Errorf("the account may not receive replies on _INBOX; set the allowed prefix in Settings, Inbox prefix: %w", err)
	case errors.Is(err, nats.ErrPermissionViolation):
		return fmt.Errorf("the account is not allowed to use this subject: %w", err)
	case errors.Is(err, nats.ErrSlowConsumer):
		return errors.New("messages arrived faster than Kurlo could read them, so some were dropped; narrow the subjects or simplify the message script")
	case errors.Is(err, nats.ErrConnectionClosed):
		return errors.New("the server closed the connection")
	case errors.Is(err, jetstream.ErrJetStreamNotEnabled), errors.Is(err, jetstream.ErrJetStreamNotEnabledForAccount):
		return fmt.Errorf("JetStream is not enabled on this server or account: %w", err)
	}
	return err
}

func natsSubject(value string, wildcards bool) (string, error) {
	subject := strings.TrimSpace(value)
	if subject == "" {
		return "", errors.New("enter a NATS subject")
	}
	if strings.ContainsAny(subject, " \t\r\n") {
		return "", fmt.Errorf("subject %q must not contain spaces", subject)
	}
	tokens := strings.Split(subject, ".")
	for i, token := range tokens {
		switch {
		case token == "":
			return "", fmt.Errorf("subject %q has an empty part between dots", subject)
		case token == "*" || token == ">":
			if !wildcards {
				return "", fmt.Errorf("subject %q has a wildcard; send to one exact subject", subject)
			}
			if token == ">" && i != len(tokens)-1 {
				return "", fmt.Errorf("subject %q can use > only at the end", subject)
			}
		}
	}
	return subject, nil
}

func natsOutgoing(ctx context.Context, req model.HttpRequest) (*nats.Msg, *natsDecoder, error) {
	subject, err := natsSubject(req.Nats.Subject, false)
	if err != nil {
		return nil, nil, err
	}
	msg := nats.NewMsg(subject)
	var replies *natsDecoder
	switch format := defaultString(req.Nats.Format, "json"); {
	case format == "protobuf":
		if msg.Data, replies, err = natsProtobufBody(ctx, req); err != nil {
			return nil, nil, err
		}
	case format != "json" || strings.TrimSpace(req.Body) != "":
		if msg.Data, err = kafkaFieldBytes(req.Body, format, "body"); err != nil {
			return nil, nil, err
		}
	}
	for _, h := range req.Headers {
		if !h.Enabled {
			continue
		}
		key := strings.TrimSpace(h.Key)
		if key == "" || strings.ContainsAny(key, ": \t\r\n") || strings.ContainsAny(h.Value, "\r\n") {
			return nil, nil, fmt.Errorf("header %q is not valid in NATS; use a name without spaces or colons and a value on one line", h.Key)
		}
		msg.Header.Add(key, h.Value)
	}
	return msg, replies, nil
}

func natsHeaderRows(headers nats.Header) []brokerHeader {
	rows := []brokerHeader{}
	keys := make([]string, 0, len(headers))
	for key := range headers {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		for _, value := range headers[key] {
			rows = append(rows, brokerHeader{key, value})
		}
	}
	return rows
}

func natsMessageView(subject, reply string, headers nats.Header, data []byte) natsMessage {
	if data == nil {
		data = []byte{}
	}
	value, encoding := kafkaBytes(data)
	return natsMessage{Subject: subject, Reply: reply, Value: value, Encoding: encoding, Headers: natsHeaderRows(headers), Timestamp: time.Now().UTC(), Size: len(data), raw: data}
}

func executeNats(ctx context.Context, req model.HttpRequest, onMessage func(natsMessage)) model.HttpResponse {
	start := time.Now()
	resp := model.HttpResponse{Headers: []model.KeyValue{}, Connection: model.ConnectionInfo{Protocol: "NATS"}}
	var err error
	switch mode := defaultString(req.Nats.Mode, "request"); {
	case mode == "request" && req.Nats.Replies == "all":
		err = natsRequestAll(ctx, req, &resp)
	case mode == "request":
		err = natsRequest(ctx, req, &resp)
	case mode == "publish":
		err = natsPublish(ctx, req, &resp)
	case mode == "subscribe":
		err = natsSubscribe(ctx, req, onMessage, &resp)
	default:
		err = errors.New("choose Request, Publish or Subscribe")
	}
	if resp.Duration == 0 {
		resp.Duration = time.Since(start).Milliseconds()
	}
	if err != nil {
		resp.Error, resp.StatusCode, resp.Status = err.Error(), 0, ""
	}
	return resp
}

func brokerDeadline(ctx context.Context, req model.HttpRequest) (context.Context, context.CancelFunc) {
	if req.TimeoutMs > 0 {
		return context.WithTimeout(ctx, time.Duration(req.TimeoutMs)*time.Millisecond)
	}
	return context.WithTimeout(ctx, brokerNoTimeout)
}

func natsNoListener(subject string) error {
	return fmt.Errorf("nobody is listening on %s: the server is reachable, but no service subscribes to this subject", subject)
}

func natsRequest(ctx context.Context, req model.HttpRequest, resp *model.HttpResponse) error {
	msg, replies, err := natsOutgoing(ctx, req)
	if err != nil {
		return err
	}
	session, err := openNats(ctx, req, false)
	if err != nil {
		return err
	}
	defer session.close()
	waitCtx, cancel := brokerDeadline(session.ctx, req)
	defer cancel()
	sent := time.Now()
	reply, err := session.RequestMsgWithContext(waitCtx, msg)
	resp.Duration = max(time.Since(sent).Milliseconds(), 1)
	switch {
	case errors.Is(err, nats.ErrNoResponders):
		return natsNoListener(msg.Subject)
	case errors.Is(err, context.DeadlineExceeded) && session.ctx.Err() == nil:
		return fmt.Errorf("no reply on %s within %d ms; a service may be listening without answering, or raise Request timeout in Settings", msg.Subject, req.TimeoutMs)
	case err != nil:
		return session.explain(ctx, err)
	}
	for _, h := range natsHeaderRows(reply.Header) {
		resp.Headers = append(resp.Headers, model.KeyValue{Key: h.Key, Value: h.Value, Enabled: true})
	}
	data := reply.Data
	if replies != nil && !natsServiceFailed(reply.Header) {
		result, err := replies.file.Decode(data, replies.message)
		if err != nil {
			return fmt.Errorf("the reply on %s could not be decoded: %w; set Reply type to Not decoded to see its bytes", msg.Subject, err)
		}
		if result.Mismatch != "" {
			resp.Warnings = append(resp.Warnings, "The reply does not fully match the schema: "+result.Mismatch+".")
		}
		data = result.JSON
	}
	resp.Body, resp.Size = string(data), int64(len(data))
	resp.BodyIsBinary, resp.BodySniffedType = classifyResponseBody(data, resp.Headers)
	resp.StatusCode, resp.Status = natsReplyStatus(reply.Header)
	return nil
}

func natsServiceFailed(headers nats.Header) bool {
	return headers.Get(natsServiceError) != "" || headers.Get(natsServiceCode) != ""
}

func natsReplyStatus(headers nats.Header) (int, string) {
	description, code := headers.Get(natsServiceError), headers.Get(natsServiceCode)
	if description == "" && code == "" {
		return http.StatusOK, "Replied"
	}
	status, err := strconv.Atoi(code)
	if err != nil || status < 100 || status > 599 {
		status = http.StatusInternalServerError
	}
	return status, defaultString(description, "Service error")
}

func natsRequestAll(ctx context.Context, req model.HttpRequest, resp *model.HttpResponse) error {
	resp.NatsMessages, resp.Body = true, "[]"
	msg, replies, err := natsOutgoing(ctx, req)
	if err != nil {
		return err
	}
	wait, err := kafkaNumber(defaultString(req.Nats.ReplyWaitMs, "1000"), "reply window")
	if err != nil || wait < 1 {
		return errors.New("the reply window must be a number of milliseconds above 0")
	}
	session, err := openNats(ctx, req, false)
	if err != nil {
		return err
	}
	defer session.close()
	incoming := make(chan *nats.Msg, 1024)
	msg.Reply = session.NewRespInbox()
	if _, err := session.ChanSubscribe(msg.Reply, incoming); err != nil {
		return session.explain(ctx, err)
	}
	collector := newNatsCollector(ctx, nil, replies)
	if err := session.PublishMsg(msg); err != nil {
		return session.explain(ctx, err)
	}
	timer := time.NewTimer(time.Duration(wait) * time.Millisecond)
	defer timer.Stop()
	for {
		select {
		case <-timer.C:
			resp.Body, resp.Size = collector.body()
			resp.StatusCode, resp.Status, resp.NatsStopReason = http.StatusOK, "Replied", "duration"
			return nil
		case <-session.ctx.Done():
			resp.Body, resp.Size = collector.body()
			return session.explain(ctx, session.ctx.Err())
		case reply := <-incoming:
			if len(reply.Data) == 0 && reply.Header.Get("Status") == "503" {
				return natsNoListener(msg.Subject)
			}
			if _, err := collector.add(natsMessageView(reply.Subject, reply.Reply, reply.Header, reply.Data)); err != nil {
				resp.Body, resp.Size = collector.body()
				return err
			}
			collector.flush()
		}
	}
}

func natsPublish(ctx context.Context, req model.HttpRequest, resp *model.HttpResponse) error {
	msg, _, err := natsOutgoing(ctx, req)
	if err != nil {
		return err
	}
	session, err := openNats(ctx, req, false)
	if err != nil {
		return err
	}
	defer session.close()
	waitCtx, cancel := brokerDeadline(session.ctx, req)
	defer cancel()
	receipt := natsReceipt{Subject: msg.Subject, Size: len(msg.Data)}
	resp.StatusCode, resp.Status = http.StatusOK, "Sent"
	if id := strings.TrimSpace(req.Nats.MessageID); id != "" {
		msg.Header.Set(nats.MsgIdHdr, id)
		receipt.MessageID = id
	}
	if req.Nats.JetStream {
		js, err := jetstream.New(session.Conn)
		if err != nil {
			return session.explain(ctx, err)
		}
		ack, err := js.PublishMsg(waitCtx, msg)
		if errors.Is(err, jetstream.ErrNoStreamResponse) {
			return fmt.Errorf("no JetStream stream stores %s; create a stream for this subject or turn off Wait for JetStream ack", msg.Subject)
		}
		if err != nil {
			return natsPublishError(ctx, session, req, err)
		}
		receipt.Stream, receipt.Sequence, receipt.Duplicate = ack.Stream, ack.Sequence, ack.Duplicate
		resp.Status = "Stored"
	} else {
		if err := session.PublishMsg(msg); err != nil {
			return natsPublishError(ctx, session, req, err)
		}
		if err := session.FlushWithContext(waitCtx); err != nil {
			return natsPublishError(ctx, session, req, err)
		}
		if err := session.LastError(); err != nil {
			return session.explain(ctx, err)
		}
	}
	body, _ := json.Marshal(receipt)
	resp.Body, resp.Size = string(body), int64(len(body))
	return nil
}

func natsPublishError(ctx context.Context, session *natsSession, req model.HttpRequest, err error) error {
	if errors.Is(err, nats.ErrMaxPayload) {
		return fmt.Errorf("the message is larger than the %d bytes this server accepts", session.MaxPayload())
	}
	if errors.Is(err, context.DeadlineExceeded) && session.ctx.Err() == nil {
		return fmt.Errorf("the server did not confirm the message within %d ms", req.TimeoutMs)
	}
	return session.explain(ctx, err)
}
