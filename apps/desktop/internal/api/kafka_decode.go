package api

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/kafkaschema"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
	"github.com/twmb/franz-go/pkg/kgo"
)

const (
	kafkaNotDecoded       = "Not decoded"
	kafkaPlausibleMaxID   = 10_000_000
	schemaRegistryTimeout = 10 * time.Second
)

type kafkaFileSchema struct {
	file    *kafkaschema.File
	message string
	err     error
}

type kafkaFilePart struct {
	topic string
	key   bool
}

type kafkaDecoder struct {
	req      model.HttpRequest
	skipTLS  bool
	registry *kafkaschema.Registry
	files    map[kafkaFilePart]kafkaFileSchema
}

type schemaRegistryTransport struct {
	verify bool
}

func (t schemaRegistryTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if netcfg.SkipTLSVerify(t.verify) {
		return appInsecureHTTPTransport.RoundTrip(req)
	}
	return appHTTPTransport.RoundTrip(req)
}

func (d *kafkaDecoder) followTLSVerification() {
	skipTLS := netcfg.SkipTLSVerify(d.req.EnableSSLVerification)
	if d.registry == nil || skipTLS == d.skipTLS {
		return
	}
	if registry, err := schemaRegistryClient(d.req, skipTLS); err == nil {
		d.registry, d.skipTLS = registry, skipTLS
	}
}

func (d *kafkaDecoder) link(ctx context.Context, root, path, message string, part kafkaFilePart) kafkaFileSchema {
	file, err := kafkaschema.OpenFile(ctx, resolveRequestFilePath(root, path))
	linked := kafkaFileSchema{file: file, message: message, err: err}
	d.files[part] = linked
	return linked
}

func (d *kafkaDecoder) linkFiles(ctx context.Context, root, topic string, row model.KafkaTopic) {
	if kafkaschema.FileType(row.SchemaPath) != "" {
		d.link(ctx, root, row.SchemaPath, row.SchemaMessage, kafkaFilePart{topic, false})
	}
	if strings.TrimSpace(row.KeySchemaPath) != "" {
		d.link(ctx, root, row.KeySchemaPath, row.KeySchemaMessage, kafkaFilePart{topic, true})
	}
}

var kafkaRegistryTypes = map[string]string{"avro": "AVRO", "protobuf": "PROTOBUF", "jsonschema": "JSON"}

func kafkaSchemaSelection(k *model.KafkaRequest, key bool) kafkaschema.Selection {
	topic := strings.TrimSpace(k.Topic)
	if key {
		return kafkaschema.Selection{Subject: defaultString(strings.TrimSpace(k.KeySchemaSubject), topic+"-key"), Version: k.KeySchemaVersion, Message: k.KeySchemaMessage}
	}
	return kafkaschema.Selection{Subject: defaultString(strings.TrimSpace(k.SchemaSubject), topic+"-value"), Version: k.SchemaVersion, Message: k.SchemaMessage}
}

func (d *kafkaDecoder) fieldBytes(ctx context.Context, req model.HttpRequest, key bool) ([]byte, error) {
	k := req.Kafka
	text, format, field := req.Body, defaultString(k.Format, "json"), "value"
	if key {
		text, format, field = k.Key, defaultString(k.KeyFormat, "text"), "key"
	}
	kind := kafkaRegistryTypes[format]
	if kind == "" {
		return kafkaFieldBytes(text, format, field)
	}
	source, path, message := k.SchemaSource, k.SchemaPath, k.SchemaMessage
	if key {
		source, path, message = k.KeySchemaSource, k.KeySchemaPath, k.KeySchemaMessage
	}
	if source == "file" {
		if strings.TrimSpace(path) == "" {
			return nil, fmt.Errorf("choose the schema file of the message %s", field)
		}
		if kafkaschema.FileType(path) != kind {
			return nil, fmt.Errorf("the message %s needs %s for this format", field, map[string]string{"AVRO": "an .avsc file", "PROTOBUF": "a .proto file", "JSON": "a Schema Registry"}[kind])
		}
		linked := d.link(ctx, req.FileRoot, path, message, kafkaFilePart{strings.TrimSpace(k.Topic), key})
		data, err := []byte(nil), linked.err
		if err == nil {
			data, err = linked.file.Encode(text, message)
		}
		if err != nil {
			return nil, fmt.Errorf("the message %s was not sent: %w", field, err)
		}
		return data, nil
	}
	if d.registry == nil {
		return nil, fmt.Errorf("add a Schema Registry in Settings to send the message %s in this format", field)
	}
	data, _, err := d.registry.Encode(ctx, kind, text, kafkaSchemaSelection(k, key))
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, fmt.Errorf("the message %s was not sent: %w", field, err)
	}
	return data, nil
}

func registrySecrets(r *model.SchemaRegistry) []string {
	if r == nil || r.Password == "" {
		return nil
	}
	return []string{r.Password, base64.StdEncoding.EncodeToString([]byte(r.User + ":" + r.Password))}
}

func schemaRegistryClient(req model.HttpRequest, skipTLS bool) (*kafkaschema.Registry, error) {
	r := req.SchemaRegistry
	var transport http.RoundTripper = appHTTPTransport
	if skipTLS {
		transport = schemaRegistryTransport{verify: req.EnableSSLVerification}
	}
	return kafkaschema.NewRegistry(kafkaschema.Config{URL: r.URL, Auth: r.Auth, User: r.User, Password: r.Password, Transport: transport, Insecure: skipTLS})
}

func newKafkaDecoder(req model.HttpRequest) (*kafkaDecoder, error) {
	decoder := &kafkaDecoder{req: req, skipTLS: netcfg.SkipTLSVerify(req.EnableSSLVerification), files: map[kafkaFilePart]kafkaFileSchema{}}
	if req.SchemaRegistry == nil || req.SchemaRegistry.URL == "" {
		return decoder, nil
	}
	registry, err := schemaRegistryClient(req, decoder.skipTLS)
	decoder.registry = registry
	return decoder, err
}

func kafkaSchemaHeader(r *kgo.Record, name string) []byte {
	for _, h := range r.Headers {
		if h.Key == name {
			return h.Value
		}
	}
	return nil
}

func (d *kafkaDecoder) part(ctx context.Context, r *kgo.Record, key bool) (kafkaschema.Result, bool, error) {
	data, header, suffix := r.Value, kafkaschema.ValueHeader, "-value"
	if key {
		data, header, suffix = r.Key, kafkaschema.KeyHeader, "-key"
	}
	if data == nil {
		return kafkaschema.Result{}, false, nil
	}
	linked, hasFile := d.files[kafkaFilePart{r.Topic, key}]
	d.followTLSVerification()
	if d.registry != nil {
		result, framed, err := d.registry.Decode(ctx, data, kafkaSchemaHeader(r, header), r.Topic+suffix)
		if framed && (err == nil || !hasFile || ctx.Err() != nil) {
			return result, true, err
		}
	}
	if !hasFile {
		return kafkaschema.Result{}, false, nil
	}
	if linked.err != nil {
		return kafkaschema.Result{}, true, linked.err
	}
	result, err := linked.file.Decode(data, linked.message)
	return result, true, err
}

func (d *kafkaDecoder) decode(ctx context.Context, r *kgo.Record, record *kafkaRecord) {
	switch result, handled, err := d.part(ctx, r, true); {
	case !handled:
	case err != nil:
		record.KeyIssue = err.Error()
	default:
		text := string(result.JSON)
		record.Key, record.KeyEncoding, record.KeySchema, record.KeyIssue = &text, "", &result.Info, result.Mismatch
	}
	result, handled, err := d.part(ctx, r, false)
	if !handled {
		if id, ok := kafkaschema.SchemaID(r.Value); d.registry == nil && ok && id <= kafkaPlausibleMaxID {
			record.keepRawValue(r)
			record.SchemaIssue = fmt.Sprintf("This looks like schema ID %d. Add a Schema Registry in Settings to decode it.", id)
		}
		return
	}
	if result.Info.Type != "" {
		record.ValueSchema = &result.Info
	}
	if err != nil {
		record.keepRawValue(r)
		record.SchemaIssue = err.Error()
		return
	}
	text := string(result.JSON)
	record.Value, record.Encoding = &text, ""
	record.Validation = "Valid"
	if result.Mismatch != "" {
		record.Validation, record.SchemaIssue = "Invalid", result.Mismatch
	}
}

func (record *kafkaRecord) keepRawValue(r *kgo.Record) {
	raw := base64.StdEncoding.EncodeToString(r.Value)
	record.Value, record.Encoding, record.Validation = &raw, "base64", kafkaNotDecoded
}

func (record *kafkaRecord) decodedGrowth(r *kgo.Record) int {
	growth := 0
	if record.KeySchema != nil && record.Key != nil {
		growth += max(0, len(*record.Key)-len(r.Key))
	}
	if record.ValueSchema != nil && record.Value != nil {
		growth += max(0, len(*record.Value)-len(r.Value))
	}
	return growth
}

func (a *App) withSchemaRegistry(req model.HttpRequest, use func(context.Context, *kafkaschema.Registry, model.HttpRequest) error) error {
	ctx, cancel := context.WithTimeout(updateBaseContext(a.ctx), schemaRegistryTimeout)
	defer cancel()
	linked, failed := a.linkSecretsIntoHTTP(ctx, &req)
	if failed != nil {
		return errors.New(failed.Error)
	}
	if req.ResolveTemplates {
		resolved, err := resolveHTTPRequestTemplates(req, req.TemplateValues)
		if err != nil {
			return err
		}
		req = resolved
	}
	if req.SchemaRegistry == nil || req.SchemaRegistry.URL == "" {
		return errors.New("enter the Schema Registry URL")
	}
	registry, err := schemaRegistryClient(req, netcfg.SkipTLSVerify(req.EnableSSLVerification))
	if err == nil {
		err = use(ctx, registry, req)
	}
	if err != nil {
		return errors.New(redactRequestError(err.Error(), append(linked.values, registrySecrets(req.SchemaRegistry)...)))
	}
	return nil
}

func (a *App) ListSchemaSubjects(req model.HttpRequest) ([]string, error) {
	subjects := []string{}
	err := a.withSchemaRegistry(req, func(ctx context.Context, registry *kafkaschema.Registry, _ model.HttpRequest) error {
		found, err := registry.Subjects(ctx)
		subjects = append(subjects, found...)
		sort.Strings(subjects)
		return err
	})
	return subjects, err
}

func (a *App) DescribeKafkaSchema(req model.HttpRequest, key bool) (kafkaschema.Details, error) {
	var details kafkaschema.Details
	if req.Kafka == nil {
		return details, errors.New("expected a Kafka request")
	}
	err := a.withSchemaRegistry(req, func(ctx context.Context, registry *kafkaschema.Registry, resolved model.HttpRequest) error {
		var err error
		details, err = registry.Describe(ctx, kafkaSchemaSelection(resolved.Kafka, key))
		return err
	})
	return details, err
}

func (a *App) DescribeKafkaSchemaFile(path, message string) (kafkaschema.Details, error) {
	return a.DescribeSpecSchema(path, message, "", nil)
}

func (a *App) DescribeSpecSchema(path, message, topic string, specs map[string]model.SpecSource) (kafkaschema.Details, error) {
	base := updateBaseContext(a.ctx)
	root := fileWorkspaceStorePath()
	var choices []string
	if isSpecReference(path) {
		found, err := resolveSpecFile(base, root, path, specs, specFileWant{topic: topic, message: message})
		if err != nil && found.choices == nil {
			return kafkaschema.Details{}, err
		}
		if err != nil {
			return kafkaschema.Details{Type: found.kind, Versions: []int{}, Messages: found.choices}, nil
		}
		path, message, choices = found.path, found.message, found.choices
	}
	ctx, cancel := context.WithTimeout(base, schemaRegistryTimeout)
	defer cancel()
	file, err := kafkaschema.OpenFile(ctx, resolveRequestFilePath(root, path))
	if err != nil {
		return kafkaschema.Details{}, err
	}
	details, err := file.Describe(message)
	if len(choices) > 1 {
		details.Messages = choices
	}
	return details, err
}
