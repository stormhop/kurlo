package api

import (
	"fmt"
	"slices"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func parsePromptVariable(key string) (label, fallback string, hasFallback, ok bool) {
	rest, ok := strings.CutPrefix(strings.TrimSpace(key), "?")
	if !ok {
		return "", "", false, false
	}
	label, fallback, hasFallback = strings.Cut(rest, "=")
	label = strings.TrimSpace(label)
	return label, strings.TrimSpace(fallback), hasFallback, label != ""
}

func promptVariableValue(key string, values map[string]string) (string, bool) {
	label, fallback, hasFallback, ok := parsePromptVariable(key)
	if !ok {
		return "", false
	}
	if value, found := values[label]; found {
		return value, true
	}
	return fallback, hasFallback
}

func unansweredPrompts(req model.HttpRequest, values map[string]string) []string {
	resolved, err := resolveHTTPRequestTemplates(req, values)
	if err != nil {
		return nil
	}
	var labels []string
	scan := func(texts ...string) {
		for _, text := range texts {
			for _, match := range templatePattern.FindAllStringSubmatch(text, -1) {
				if label, _, _, ok := parsePromptVariable(match[1]); ok && !slices.Contains(labels, label) {
					labels = append(labels, label)
				}
			}
		}
	}
	scan(resolved.URL, resolved.Body, resolved.BodyFilePath)
	for _, rows := range [][]model.KeyValue{resolved.Params, resolved.PathParams, resolved.Headers, resolved.FormData} {
		for _, row := range rows {
			if row.Enabled {
				scan(row.Key, row.Value)
			}
		}
	}
	scan(requestAuthSecrets(resolved.Auth)...)
	scan(resolved.Auth.Username)
	return labels
}

func unansweredPromptsError(labels []string) string {
	if len(labels) == 0 {
		return ""
	}
	quoted := make([]string, len(labels))
	for i, label := range labels {
		quoted[i] = fmt.Sprintf("%q", label)
	}
	return fmt.Sprintf("this request asks for %s when it is sent. Pass a value as a variable, such as --var %q", strings.Join(quoted, ", "), labels[0]+"=…")
}
