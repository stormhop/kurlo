package api

import (
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"
)

type asyncAPIPayload struct {
	name   string
	kind   string
	source string
}

var asyncAPIParameter = regexp.MustCompile(`\\\{[^{}]+\\\}`)

func asyncAPIOutline(root *yaml.Node) (int, []string) {
	seen := map[string]bool{}
	protocols := []string{}
	eachAPISpecEntry(root, apiSpecMapGet(root, "servers"), func(_ string, server *yaml.Node) {
		if protocol := strings.ToLower(apiSpecScalar(server, "protocol")); protocol != "" && !seen[protocol] {
			seen[protocol] = true
			protocols = append(protocols, protocol)
		}
	})
	sort.Strings(protocols)
	operations := 0
	eachAPISpecEntry(root, apiSpecMapGet(root, "operations"), func(string, *yaml.Node) { operations++ })
	if operations > 0 {
		return operations, protocols
	}
	modern := !strings.HasPrefix(apiSpecScalar(root, "asyncapi"), "2")
	eachAPISpecEntry(root, apiSpecMapGet(root, "channels"), func(_ string, channel *yaml.Node) {
		if modern {
			operations++
			return
		}
		for _, action := range []string{"publish", "subscribe"} {
			if apiSpecMapGet(channel, action) != nil {
				operations++
			}
		}
	})
	return operations, protocols
}

func eachAPISpecEntry(root, entries *yaml.Node, visit func(string, *yaml.Node)) {
	if entries == nil || entries.Kind != yaml.MappingNode {
		return
	}
	for i := 0; i+1 < len(entries.Content); i += 2 {
		if entry := apiSpecLocalTarget(root, entries.Content[i+1]); entry != nil && entry.Kind == yaml.MappingNode {
			visit(entries.Content[i].Value, entry)
		}
	}
}

func asyncAPIAddressMatches(address, topic string) bool {
	if address == topic {
		return true
	}
	if !strings.Contains(address, "{") {
		return false
	}
	pattern, err := regexp.Compile("^" + asyncAPIParameter.ReplaceAllString(regexp.QuoteMeta(address), "[^/]+?") + "$")
	return err == nil && pattern.MatchString(topic)
}

func asyncAPISchemaKind(format string) string {
	format = strings.ToLower(format)
	switch {
	case strings.Contains(format, "avro"):
		return "AVRO"
	case strings.Contains(format, "protobuf"):
		return "PROTOBUF"
	}
	return ""
}

func asyncAPIChannel(root *yaml.Node, topic string) *yaml.Node {
	var exact, templated *yaml.Node
	eachAPISpecEntry(root, apiSpecMapGet(root, "channels"), func(key string, channel *yaml.Node) {
		address := defaultString(apiSpecScalar(channel, "address"), key)
		bound := apiSpecScalar(apiSpecMapGet(apiSpecMapGet(channel, "bindings"), "kafka"), "topic")
		switch {
		case exact == nil && (address == topic || bound == topic):
			exact = channel
		case templated == nil && asyncAPIAddressMatches(address, topic):
			templated = channel
		}
	})
	if exact != nil {
		return exact
	}
	return templated
}

func asyncAPIPayloads(root *yaml.Node, topic string) ([]asyncAPIPayload, error) {
	channel := asyncAPIChannel(root, topic)
	if channel == nil {
		return nil, fmt.Errorf("the spec has no channel for %s", topic)
	}
	var payloads []asyncAPIPayload
	seen := map[*yaml.Node]bool{}
	var failure error
	var add func(name string, message *yaml.Node)
	add = func(name string, message *yaml.Node) {
		message = apiSpecLocalTarget(root, message)
		if message == nil || seen[message] {
			return
		}
		seen[message] = true
		if options := apiSpecMapGet(message, "oneOf"); options != nil && options.Kind == yaml.SequenceNode {
			for i, option := range options.Content {
				add(fmt.Sprintf("%s %d", name, i+1), option)
			}
			return
		}
		name = defaultString(defaultString(apiSpecScalar(message, "name"), apiSpecScalar(message, "messageId")), name)
		payload := apiSpecLocalTarget(root, apiSpecMapGet(message, "payload"))
		format := apiSpecScalar(message, "schemaFormat")
		if inner := apiSpecMapGet(payload, "schema"); inner != nil && apiSpecMapGet(payload, "schemaFormat") != nil {
			format, payload = apiSpecScalar(payload, "schemaFormat"), apiSpecLocalTarget(root, inner)
		}
		kind := asyncAPISchemaKind(format)
		if kind == "" || payload == nil {
			return
		}
		source := payload.Value
		if payload.Kind != yaml.ScalarNode {
			encoded, err := apiSpecJSON(payload)
			if err != nil {
				failure = err
				return
			}
			source = string(encoded)
		}
		payloads = append(payloads, asyncAPIPayload{name: name, kind: kind, source: source})
	}
	eachAPISpecEntry(root, apiSpecMapGet(channel, "messages"), func(name string, message *yaml.Node) { add(name, message) })
	for _, action := range []string{"publish", "subscribe"} {
		if message := apiSpecMapGet(apiSpecLocalTarget(root, apiSpecMapGet(channel, action)), "message"); message != nil {
			add(action, message)
		}
	}
	return payloads, failure
}

func asyncAPIPayloadFor(root *yaml.Node, topic, kind, message string) (asyncAPIPayload, error) {
	payloads, err := asyncAPIPayloads(root, topic)
	if err != nil {
		return asyncAPIPayload{}, err
	}
	var matching []asyncAPIPayload
	var names []string
	for _, payload := range payloads {
		if kind != "" && payload.kind != kind {
			continue
		}
		if payload.name == message {
			return payload, nil
		}
		matching = append(matching, payload)
		names = append(names, payload.name)
	}
	switch len(matching) {
	case 0:
		return asyncAPIPayload{}, errNoAsyncAPIPayload
	case 1:
		return matching[0], nil
	}
	return asyncAPIPayload{}, fmt.Errorf("%s has several messages; choose %s", topic, strings.Join(names, " or "))
}

var errNoAsyncAPIPayload = errors.New("the channel has no Avro or Protobuf payload")
