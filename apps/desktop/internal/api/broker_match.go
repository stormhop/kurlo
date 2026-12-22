package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

type brokerMatch struct {
	field string
	want  string
	seen  int
	plain bool
}

var plainMatch = regexp.MustCompile(`^[A-Za-z0-9_.-]+$`)

func newBrokerMatch(field, want string) (*brokerMatch, error) {
	field, want = strings.TrimSpace(field), strings.TrimSpace(want)
	for _, text := range []string{field, want} {
		if name := templatePattern.FindString(text); name != "" {
			return nil, fmt.Errorf("%s has no value, so Kurlo cannot tell which message to wait for", name)
		}
	}
	if want == "" {
		return nil, errors.New("enter the value of the message to wait for")
	}
	return &brokerMatch{field: strings.TrimPrefix(field, "pm.message."), want: want, plain: plainMatch.MatchString(want)}, nil
}

func (m *brokerMatch) matches(message any) bool {
	m.seen++
	encoded, err := json.Marshal(message)
	if err != nil {
		return false
	}
	if m.plain && !bytes.Contains(encoded, []byte(m.want)) && !bytes.Contains(encoded, []byte(`\u`)) {
		return false
	}
	fields, _ := decodeMatchJSON(encoded).(map[string]any)
	if m.field == "" {
		return m.contains(fields)
	}
	for _, name := range []string{"value", "key"} {
		if text, ok := fields[name].(string); ok && fields[map[string]string{"value": "encoding", "key": "keyEncoding"}[name]] == nil {
			if parsed := decodeMatchJSON([]byte(text)); parsed != nil {
				fields[name] = parsed
			}
		}
	}
	root, rest, _ := strings.Cut(m.field, ".")
	if root == "headers" {
		return m.header(fields["headers"], rest)
	}
	found, ok := matchPath(fields, m.field)
	if !ok {
		found, ok = matchPath(fields["value"], m.field)
	}
	return ok && matchText(found) == m.want
}

func (m *brokerMatch) contains(value any) bool {
	switch v := value.(type) {
	case string:
		return strings.Contains(v, m.want)
	case []any:
		for _, item := range v {
			if m.contains(item) {
				return true
			}
		}
	case map[string]any:
		for _, item := range v {
			if m.contains(item) {
				return true
			}
		}
	}
	return false
}

func (m *brokerMatch) header(rows any, name string) bool {
	list, _ := rows.([]any)
	for _, item := range list {
		row, _ := item.(map[string]any)
		key, _ := row["key"].(string)
		if strings.EqualFold(key, name) && matchText(row["value"]) == m.want {
			return true
		}
	}
	return false
}

func (m *brokerMatch) missing(timeoutMs int) error {
	what := fmt.Sprintf("no message contains %q", m.want)
	if m.field != "" {
		what = fmt.Sprintf("no message has %s = %q", m.field, m.want)
	}
	wait := "before the end of the selected range"
	if timeoutMs > 0 {
		wait = fmt.Sprintf("within %d ms", timeoutMs)
	}
	if m.seen == 0 {
		return fmt.Errorf("%s %s; no messages arrived at all", what, wait)
	}
	return fmt.Errorf("%s %s; other messages read: %d", what, wait, m.seen)
}

func decodeMatchJSON(data []byte) any {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var out any
	if decoder.Decode(&out) != nil || decoder.More() {
		return nil
	}
	return out
}

func matchPath(value any, path string) (any, bool) {
	if path == "" {
		return value, true
	}
	switch v := value.(type) {
	case map[string]any:
		if found, ok := v[path]; ok {
			return found, true
		}
		for i := strings.LastIndex(path, "."); i > 0; i = strings.LastIndex(path[:i], ".") {
			if next, ok := v[path[:i]]; ok {
				if found, ok := matchPath(next, path[i+1:]); ok {
					return found, true
				}
			}
		}
	case []any:
		head, rest, _ := strings.Cut(path, ".")
		if i, err := strconv.Atoi(head); err == nil && i >= 0 && i < len(v) {
			return matchPath(v[i], rest)
		}
	}
	return nil, false
}

func matchText(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case json.Number:
		return v.String()
	case nil:
		return "null"
	}
	encoded, _ := json.Marshal(value)
	return string(encoded)
}
