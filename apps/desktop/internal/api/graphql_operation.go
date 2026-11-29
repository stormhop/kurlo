package api

import (
	"encoding/json"
	"strings"
)

type graphqlOperation struct {
	kind string
	name string
}

func graphqlDocumentOperations(query string) []graphqlOperation {
	var ops []graphqlOperation
	depth := 0
	pending := ""
	expectName := false
	for i := 0; i < len(query); {
		c := query[i]
		switch {
		case c == '#':
			for i < len(query) && query[i] != '\n' {
				i++
			}
			continue
		case strings.HasPrefix(query[i:], `"""`):
			end := strings.Index(query[i+3:], `"""`)
			if end < 0 {
				return ops
			}
			i += end + 6
			continue
		case c == '"':
			i++
			for i < len(query) && query[i] != '"' {
				if query[i] == '\\' {
					i++
				}
				i++
			}
			i++
			continue
		case c == '{':
			if depth == 0 {
				if pending == "" {
					ops = append(ops, graphqlOperation{kind: "query"})
				}
				pending = ""
				expectName = false
			}
			depth++
		case c == '}':
			if depth > 0 {
				depth--
			}
		case c == '_' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z':
			start := i
			for i < len(query) && (query[i] == '_' || query[i] >= 'a' && query[i] <= 'z' || query[i] >= 'A' && query[i] <= 'Z' || query[i] >= '0' && query[i] <= '9') {
				i++
			}
			word := query[start:i]
			if depth == 0 {
				switch {
				case expectName:
					ops[len(ops)-1].name = word
					expectName = false
				case pending == "" && (word == "query" || word == "mutation" || word == "subscription"):
					ops = append(ops, graphqlOperation{kind: word})
					pending = word
					expectName = true
				case pending == "" && word == "fragment":
					pending = word
				}
			}
			continue
		case c == '(' || c == '@' || c == '$':
			if depth == 0 {
				expectName = false
			}
		}
		i++
	}
	return ops
}

func graphqlOperationKind(body string) string {
	var payload struct {
		Query         string `json:"query"`
		OperationName string `json:"operationName"`
	}
	if json.Unmarshal([]byte(strings.TrimSpace(body)), &payload) != nil {
		payload.Query = body
	}
	ops := graphqlDocumentOperations(payload.Query)
	name := strings.TrimSpace(payload.OperationName)
	if name == "" {
		if len(ops) == 1 {
			return ops[0].kind
		}
		return ""
	}
	for _, op := range ops {
		if op.name == name {
			return op.kind
		}
	}
	return ""
}
