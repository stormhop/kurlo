package protospec

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/bufbuild/protocompile"
	"github.com/stormhop/kurlo/apps/desktop/internal/kafkaschema"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/descriptorpb"
)

type object []member

type member struct {
	key   string
	value any
}

func (o object) MarshalJSON() ([]byte, error) {
	var out bytes.Buffer
	out.WriteByte('{')
	for i, entry := range o {
		if i > 0 {
			out.WriteByte(',')
		}
		key, err := json.Marshal(entry.key)
		if err != nil {
			return nil, err
		}
		value, err := json.Marshal(entry.value)
		if err != nil {
			return nil, err
		}
		out.Write(key)
		out.WriteByte(':')
		out.Write(value)
	}
	out.WriteByte('}')
	return out.Bytes(), nil
}

func (o *object) add(key string, value any) { *o = append(*o, member{key, value}) }

func (o *object) text(key, value string) {
	if value != "" {
		o.add(key, value)
	}
}

func (o *object) flag(key string, value bool) {
	if value {
		o.add(key, true)
	}
}

func (s *Set) Compile(ctx context.Context) (protoreflect.FileDescriptor, error) {
	open := func(name string) (io.ReadCloser, error) {
		source, ok := s.Files[name]
		if name == s.RootName {
			source, ok = s.Source, true
		}
		if !ok {
			return nil, os.ErrNotExist
		}
		return io.NopCloser(strings.NewReader(source)), nil
	}
	compiler := protocompile.Compiler{
		SourceInfoMode: protocompile.SourceInfoStandard,
		Resolver:       protocompile.WithStandardImports(&protocompile.SourceResolver{Accessor: open}),
	}
	files, err := compiler.Compile(ctx, s.RootName)
	if err != nil {
		if len(s.Warnings) > 0 {
			return nil, fmt.Errorf("%w. %s Add the folder that holds the missing files to the import paths of the source", err, s.Warnings[0])
		}
		return nil, err
	}
	return files[0], nil
}

type documenter struct {
	schemas object
	queue   []protoreflect.Descriptor
	seen    map[protoreflect.FullName]bool
	samples map[protoreflect.FullName]bool
}

func (s *Set) Document(ctx context.Context) ([]byte, string, error) {
	file, err := s.Compile(ctx)
	if err != nil {
		return nil, "", err
	}
	outline := Outline{Package: string(file.Package()), Messages: file.Messages().Len()}
	d := &documenter{schemas: object{}, seen: map[protoreflect.FullName]bool{}, samples: map[protoreflect.FullName]bool{}}
	services := []object{}
	for i := range file.Services().Len() {
		service := file.Services().Get(i)
		outline.Services = append(outline.Services, string(service.Name()))
		methods := []object{}
		for j := range service.Methods().Len() {
			method := service.Methods().Get(j)
			entry := object{{"name", method.Name()}, {"fullName", string(service.FullName()) + "/" + string(method.Name())}}
			entry.text("description", comment(method))
			options, _ := method.Options().(*descriptorpb.MethodOptions)
			entry.flag("deprecated", options.GetDeprecated())
			entry.flag("clientStreaming", method.IsStreamingClient())
			entry.flag("serverStreaming", method.IsStreamingServer())
			entry.add("input", d.message(method.Input()))
			entry.add("output", d.message(method.Output()))
			d.samples[method.Input().FullName()], d.samples[method.Output().FullName()] = true, true
			methods = append(methods, entry)
		}
		entry := object{{"name", service.Name()}, {"fullName", service.FullName()}}
		entry.text("description", comment(service))
		entry.add("methods", methods)
		services = append(services, entry)
	}
	messages := []string{}
	d.declared(file.Messages(), &messages)
	for i := range file.Enums().Len() {
		d.enum(file.Enums().Get(i))
	}
	d.drain()
	title := Title(outline, s.Root)
	document := object{{"protobuf", file.Syntax().String()}, {"info", object{{"title", title}}}}
	document.text("package", string(file.Package()))
	document.add("services", services)
	document.add("messages", messages)
	document.add("components", object{{"schemas", d.schemas}})
	encoded, err := json.Marshal(document)
	return encoded, title, err
}

func comment(d protoreflect.Descriptor) string {
	location := d.ParentFile().SourceLocations().ByDescriptor(d)
	text := location.LeadingComments
	if strings.TrimSpace(text) == "" {
		text = location.TrailingComments
	}
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		lines[i] = strings.TrimRight(strings.TrimPrefix(line, " "), " \t")
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}

func ref(name protoreflect.FullName) object {
	return object{{"$ref", "#/components/schemas/" + string(name)}}
}

func (d *documenter) declared(messages protoreflect.MessageDescriptors, names *[]string) {
	for i := range messages.Len() {
		message := messages.Get(i)
		if message.IsMapEntry() {
			continue
		}
		*names = append(*names, string(message.FullName()))
		d.samples[message.FullName()] = true
		d.message(message)
		d.declared(message.Messages(), names)
		for j := range message.Enums().Len() {
			d.enum(message.Enums().Get(j))
		}
	}
}

func (d *documenter) want(descriptor protoreflect.Descriptor) object {
	if !d.seen[descriptor.FullName()] {
		d.seen[descriptor.FullName()] = true
		d.queue = append(d.queue, descriptor)
	}
	return ref(descriptor.FullName())
}

func (d *documenter) enum(enum protoreflect.EnumDescriptor) object { return d.want(enum) }

func (d *documenter) message(message protoreflect.MessageDescriptor) object {
	if known, ok := wellKnown(message.FullName()); ok {
		return known
	}
	return d.want(message)
}

func (d *documenter) drain() {
	for len(d.queue) > 0 {
		next := d.queue[0]
		d.queue = d.queue[1:]
		switch descriptor := next.(type) {
		case protoreflect.MessageDescriptor:
			d.schemas.add(string(next.FullName()), d.messageSchema(descriptor))
		case protoreflect.EnumDescriptor:
			d.schemas.add(string(next.FullName()), enumSchema(descriptor))
		}
	}
}

func enumSchema(enum protoreflect.EnumDescriptor) object {
	schema := object{{"type", "string"}}
	schema.text("description", comment(enum))
	names := []string{}
	for i := range enum.Values().Len() {
		names = append(names, string(enum.Values().Get(i).Name()))
	}
	schema.add("enum", names)
	options, _ := enum.Options().(*descriptorpb.EnumOptions)
	schema.flag("deprecated", options.GetDeprecated())
	return schema
}

func (d *documenter) messageSchema(message protoreflect.MessageDescriptor) object {
	schema := object{{"type", "object"}}
	schema.text("description", comment(message))
	options, _ := message.Options().(*descriptorpb.MessageOptions)
	schema.flag("deprecated", options.GetDeprecated())
	properties, required := object{}, []string{}
	for i := range message.Fields().Len() {
		field := message.Fields().Get(i)
		properties.add(field.JSONName(), d.field(field))
		if field.Cardinality() == protoreflect.Required {
			required = append(required, field.JSONName())
		}
	}
	schema.add("properties", properties)
	if len(required) > 0 {
		schema.add("required", required)
	}
	if d.samples[message.FullName()] {
		if example, err := kafkaschema.ProtobufExample(message); err == nil {
			schema.add("example", json.RawMessage(example))
		}
	}
	return schema
}

func (d *documenter) field(field protoreflect.FieldDescriptor) object {
	var schema object
	switch {
	case field.IsMap():
		schema = object{{"type", "object"}, {"additionalProperties", d.value(field.MapValue())}}
	case field.IsList():
		schema = object{{"type", "array"}, {"items", d.value(field)}}
	default:
		schema = append(object{}, d.value(field)...)
	}
	schema.text("description", comment(field))
	options, _ := field.Options().(*descriptorpb.FieldOptions)
	schema.flag("deprecated", options.GetDeprecated())
	schema.add("x-proto-number", field.Number())
	if name := string(field.Name()); name != field.JSONName() {
		schema.add("x-proto-name", name)
	}
	if oneof := field.ContainingOneof(); oneof != nil && !oneof.IsSynthetic() {
		schema.add("x-proto-oneof", oneof.Name())
	}
	schema.flag("x-proto-optional", field.HasOptionalKeyword())
	return schema
}

func (d *documenter) value(field protoreflect.FieldDescriptor) object {
	switch field.Kind() {
	case protoreflect.MessageKind, protoreflect.GroupKind:
		return d.message(field.Message())
	case protoreflect.EnumKind:
		if field.Enum().FullName() == "google.protobuf.NullValue" {
			return object{{"type", "null"}}
		}
		return d.enum(field.Enum())
	case protoreflect.BoolKind:
		return object{{"type", "boolean"}}
	case protoreflect.StringKind:
		return object{{"type", "string"}}
	case protoreflect.BytesKind:
		return object{{"type", "string"}, {"format", "base64"}}
	case protoreflect.FloatKind, protoreflect.DoubleKind:
		return object{{"type", "number"}, {"format", field.Kind().String()}}
	case protoreflect.Int64Kind, protoreflect.Uint64Kind, protoreflect.Sint64Kind, protoreflect.Fixed64Kind, protoreflect.Sfixed64Kind:
		return object{{"type", "string"}, {"format", field.Kind().String()}}
	}
	return object{{"type", "integer"}, {"format", field.Kind().String()}}
}

func wellKnown(name protoreflect.FullName) (object, bool) {
	kind, found := strings.CutPrefix(string(name), "google.protobuf.")
	if !found {
		return nil, false
	}
	switch kind {
	case "Timestamp":
		return object{{"type", "string"}, {"format", "date-time"}}, true
	case "Duration":
		return object{{"type", "string"}, {"format", "duration"}}, true
	case "FieldMask":
		return object{{"type", "string"}, {"format", "field-mask"}}, true
	case "Empty":
		return object{{"type", "object"}, {"properties", object{}}}, true
	case "Struct":
		return object{{"type", "object"}, {"additionalProperties", true}}, true
	case "ListValue":
		return object{{"type", "array"}, {"items", object{}}}, true
	case "Value":
		return object{}, true
	case "Any":
		return object{{"type", "object"}, {"properties", object{{"@type", object{{"type", "string"}}}}}, {"additionalProperties", true}}, true
	case "BoolValue":
		return object{{"type", "boolean"}, {"nullable", true}}, true
	case "StringValue":
		return object{{"type", "string"}, {"nullable", true}}, true
	case "BytesValue":
		return object{{"type", "string"}, {"format", "base64"}, {"nullable", true}}, true
	case "Int32Value", "UInt32Value":
		return object{{"type", "integer"}, {"format", strings.ToLower(strings.TrimSuffix(kind, "Value"))}, {"nullable", true}}, true
	case "Int64Value", "UInt64Value":
		return object{{"type", "string"}, {"format", strings.ToLower(strings.TrimSuffix(kind, "Value"))}, {"nullable", true}}, true
	case "FloatValue", "DoubleValue":
		return object{{"type", "number"}, {"format", strings.ToLower(strings.TrimSuffix(kind, "Value"))}, {"nullable", true}}, true
	}
	return nil, false
}
