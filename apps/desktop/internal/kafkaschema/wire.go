package kafkaschema

import (
	"context"

	"github.com/twmb/franz-go/pkg/sr"
)

const (
	KeyHeader   = "__key_schema_id"
	ValueHeader = "__value_schema_id"
)

var confluent sr.ConfluentHeader

type message struct {
	index []byte
	body  []byte
}

func headerIndex(index []byte) []byte {
	if len(index) == 0 {
		return []byte{0}
	}
	return index
}

func SchemaID(data []byte) (int, bool) {
	id, _, err := confluent.DecodeID(data)
	return id, err == nil && id > 0
}

func (r *Registry) Decode(ctx context.Context, data, header []byte, subject string) (Result, bool, error) {
	if len(header) > 0 {
		if guid, index, err := confluent.DecodeGUID(header); err == nil {
			result, err := r.decode(ctx, message{index: headerIndex(index), body: data}, 0, guid, subject)
			return result, true, err
		}
		if id, ok := SchemaID(header); ok {
			result, err := r.decode(ctx, message{index: headerIndex(header[5:]), body: data}, id, "", subject)
			return result, true, err
		}
	}
	id, ok := SchemaID(data)
	if !ok {
		return Result{}, false, nil
	}
	result, err := r.decode(ctx, message{body: data[5:]}, id, "", subject)
	return result, true, err
}

func (r *Registry) decode(ctx context.Context, payload message, id int, guid, subject string) (Result, error) {
	schema, err := r.schema(ctx, id, guid)
	if err != nil {
		return Result{}, err
	}
	info := schema.infoFor(subject)
	result, err := schema.decode(payload)
	info.Message = result.Info.Message
	result.Info = info
	return result, err
}
