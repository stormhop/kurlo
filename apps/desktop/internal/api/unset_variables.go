package api

import (
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

var variableNamePattern = regexp.MustCompile(`\{\{\s*([\p{L}\p{N}_.:$-]+)\s*\}\}`)

func sentTemplateTexts(req model.HttpRequest) []string {
	texts := []string{req.URL}
	for _, rows := range [][]model.KeyValue{req.Params, req.PathParams, req.Headers, req.FormData} {
		for _, row := range rows {
			if row.Enabled {
				texts = append(texts, row.Key, row.Value)
			}
		}
	}
	switch strings.ToLower(req.BodyType) {
	case "none", "form", "urlencoded", "binary":
	default:
		texts = append(texts, req.Body)
	}
	if req.GraphQL != nil {
		texts = append(texts, req.GraphQL.Query, req.GraphQL.Variables, req.GraphQL.OperationName)
	}
	switch strings.ToLower(req.Auth.Type) {
	case "bearer":
		texts = append(texts, req.Auth.Token)
	case "basic", "digest", "ntlm":
		texts = append(texts, req.Auth.Username, req.Auth.Password)
	case "apikey":
		texts = append(texts, req.Auth.KeyName, req.Auth.KeyValue)
	}
	return texts
}

func unsetVariableWarnings(template, sent model.HttpRequest, values map[string]string) []string {
	var missing, empty []string
	for _, text := range sentTemplateTexts(sent) {
		for _, match := range variableNamePattern.FindAllStringSubmatch(text, -1) {
			name := model.TemplateVariableKey(match[1])
			if name != "" && !strings.HasPrefix(name, "kurloSecret:") && !slices.Contains(missing, name) {
				missing = append(missing, name)
			}
		}
	}
	visited := map[string]bool{}
	var visit func(text string)
	visit = func(text string) {
		for _, match := range variableNamePattern.FindAllStringSubmatch(text, -1) {
			name := model.TemplateVariableKey(match[1])
			value, ok := values[name]
			if !ok || visited[name] {
				continue
			}
			visited[name] = true
			if value == "" {
				empty = append(empty, name)
				continue
			}
			visit(value)
		}
	}
	for _, text := range sentTemplateTexts(template) {
		visit(text)
	}
	var warnings []string
	if len(missing) == 1 {
		warnings = append(warnings, fmt.Sprintf("%s has no value, so its name was sent as text. Set it in an environment, or remove it from the request.", variableNameList(missing)))
	} else if len(missing) > 1 {
		warnings = append(warnings, fmt.Sprintf("%s have no value, so their names were sent as text. Set them in an environment, or remove them from the request.", variableNameList(missing)))
	}
	if len(empty) == 1 {
		warnings = append(warnings, fmt.Sprintf("%s is empty, so nothing was sent in its place.", variableNameList(empty)))
	} else if len(empty) > 1 {
		warnings = append(warnings, fmt.Sprintf("%s are empty, so nothing was sent in their place.", variableNameList(empty)))
	}
	return warnings
}

func variableNameList(names []string) string {
	quoted := make([]string, 0, len(names))
	for index, name := range names {
		if index == 5 {
			quoted = append(quoted, fmt.Sprintf("%d more", len(names)-index))
			break
		}
		quoted = append(quoted, "{{"+name+"}}")
	}
	if len(quoted) == 1 {
		return quoted[0]
	}
	return strings.Join(quoted[:len(quoted)-1], ", ") + " and " + quoted[len(quoted)-1]
}
