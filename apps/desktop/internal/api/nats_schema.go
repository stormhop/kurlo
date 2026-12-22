package api

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/kafkaschema"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

type natsDecoder struct {
	file    *kafkaschema.File
	message string
}

func openNatsSchema(ctx context.Context, req model.HttpRequest) (*kafkaschema.File, error) {
	path := strings.TrimSpace(req.Nats.SchemaPath)
	if path == "" {
		return nil, errors.New("choose the .proto file of the message")
	}
	if kafkaschema.FileType(path) != "PROTOBUF" {
		return nil, errors.New("NATS messages can use a .proto file only")
	}
	return kafkaschema.OpenFile(ctx, resolveRequestFilePath(req.FileRoot, path))
}

func natsProtobufBody(ctx context.Context, req model.HttpRequest) ([]byte, *natsDecoder, error) {
	file, err := openNatsSchema(ctx, req)
	if err != nil {
		return nil, nil, fmt.Errorf("the message was not sent: %w", err)
	}
	var replies *natsDecoder
	if message := strings.TrimSpace(req.Nats.ReplyMessage); message != "" && req.Nats.Mode != "publish" {
		if err := file.Check(message); err != nil {
			return nil, nil, fmt.Errorf("the message was not sent, because the reply type is wrong: %w", err)
		}
		replies = &natsDecoder{file: file, message: message}
	}
	data, err := file.Encode(defaultString(strings.TrimSpace(req.Body), "{}"), req.Nats.SchemaMessage)
	if err != nil {
		return nil, nil, fmt.Errorf("the message was not sent: %w", err)
	}
	return data, replies, nil
}

func natsMessageDecoder(ctx context.Context, req model.HttpRequest) (*natsDecoder, error) {
	if strings.TrimSpace(req.Nats.SchemaPath) == "" {
		return nil, nil
	}
	file, err := openNatsSchema(ctx, req)
	if err != nil {
		return nil, err
	}
	if err := file.Check(req.Nats.SchemaMessage); err != nil {
		return nil, err
	}
	return &natsDecoder{file: file, message: req.Nats.SchemaMessage}, nil
}

func (d *natsDecoder) apply(message *natsMessage) {
	if d == nil {
		return
	}
	for _, h := range message.Headers {
		if h.Key == natsServiceError || h.Key == natsServiceCode {
			return
		}
	}
	result, err := d.file.Decode(message.raw, d.message)
	if err != nil {
		raw := base64.StdEncoding.EncodeToString(message.raw)
		message.Value, message.Encoding, message.Issue = &raw, "base64", err.Error()
		return
	}
	text := string(result.JSON)
	message.Value, message.Encoding, message.Schema, message.Issue = &text, "", result.Info.Message, result.Mismatch
}
