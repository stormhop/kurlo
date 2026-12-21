package kafkaschema

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

const jsonSchemaBase = "https://schema-registry.invalid/root.json"

func jsonSchemaCodec(schema string, refs []reference) (codec, error) {
	root, err := jsonschema.UnmarshalJSON(strings.NewReader(schema))
	if err != nil {
		return codec{}, err
	}
	base, _ := url.Parse(jsonSchemaBase)
	if object, ok := root.(map[string]any); ok {
		if id, ok := object["$id"].(string); ok {
			if parsed, err := url.Parse(id); err == nil {
				base = base.ResolveReference(parsed)
			}
		}
	}
	base.Fragment = ""
	compiler := jsonschema.NewCompiler()
	compiler.UseLoader(jsonschema.SchemeURLLoader{})
	if err := compiler.AddResource(base.String(), root); err != nil {
		return codec{}, err
	}
	for _, ref := range refs {
		document, err := jsonschema.UnmarshalJSON(strings.NewReader(ref.schema))
		if err != nil {
			return codec{}, fmt.Errorf("reference %s: %w", ref.name, err)
		}
		location, err := url.Parse(ref.name)
		if err != nil {
			return codec{}, fmt.Errorf("reference %s: %w", ref.name, err)
		}
		if err := compiler.AddResource(base.ResolveReference(location).String(), document); err != nil {
			return codec{}, fmt.Errorf("reference %s: %w", ref.name, err)
		}
	}
	compiled, err := compiler.Compile(base.String())
	if err != nil {
		return codec{}, err
	}
	decode := func(payload message) (Result, error) {
		var compact bytes.Buffer
		if err := json.Compact(&compact, payload.body); err != nil {
			return Result{}, errors.New("the message is not valid JSON")
		}
		value, err := jsonschema.UnmarshalJSON(bytes.NewReader(payload.body))
		if err != nil {
			return Result{}, err
		}
		result := Result{JSON: compact.Bytes()}
		if err := compiled.Validate(value); err != nil {
			result.Mismatch = strings.ReplaceAll(err.Error(), jsonSchemaBase, "the registry schema")
		}
		return result, nil
	}
	encode := func(text, _ string) (encoded, error) {
		result, err := decode(message{body: []byte(text)})
		if err == nil && result.Mismatch != "" {
			err = errors.New(result.Mismatch)
		}
		return encoded{payload: []byte(text)}, err
	}
	return codec{decode: decode, encode: encode}, nil
}
