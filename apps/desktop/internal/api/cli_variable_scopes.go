package api

import (
	"maps"
	"regexp"
	"slices"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func cliRequestCollectionScope(req cliSavedRequest, sm *state.Manager) cliSavedRequest {
	if req.CollectionID == "" {
		return req
	}
	req.CollectionVariables = sm.EnsureCollectionVariables(req.CollectionID, req.CollectionVariables)
	return req
}

func cliRequestValues(req cliSavedRequest, sm *state.Manager, dataRow map[string]string) map[string]string {
	req = cliRequestCollectionScope(req, sm)
	values := sm.GetVariables()
	for key, value := range req.CollectionVariables {
		values[key] = value
	}
	for key, value := range sm.GetEnvironment() {
		values[key] = value
	}
	maps.Copy(values, dataRow)
	maps.Copy(values, cliRequestVariableValues(req.Vars, values))
	maps.Copy(values, dataRow)
	return values
}

func withVariableOverrides[V any](req cliSavedRequest, overrides map[string]V) cliSavedRequest {
	if len(overrides) == 0 || len(req.Vars) == 0 {
		return req
	}
	names := make(map[string]bool, len(overrides))
	for name := range overrides {
		names[strings.TrimSpace(name)] = true
	}
	req.Vars = slices.Clone(req.Vars)
	for i, row := range req.Vars {
		if key := strings.TrimSpace(row.Key); key != "" && names[key] {
			req.Vars[i].Value = "{{" + key + "}}"
		}
	}
	return req
}

var requestVariableReference = regexp.MustCompile(`\{\{([^{}]*)\}\}`)

func substituteKnownVariables(value string, values map[string]string) string {
	for depth := 0; depth < 20 && strings.Contains(value, "{{"); depth++ {
		next := requestVariableReference.ReplaceAllStringFunc(value, func(match string) string {
			key := model.TemplateVariableKey(match[2 : len(match)-2])
			if resolved, ok := values[key]; ok && key != "" {
				return resolved
			}
			return match
		})
		if next == value {
			break
		}
		value = next
	}
	return value
}

func cliRequestVariableValues(rows []cliKV, scope map[string]string) map[string]string {
	if len(rows) == 0 {
		return nil
	}
	lookup := make(map[string]string, len(scope)+len(rows))
	for key, value := range scope {
		lookup[key] = value
	}
	out := make(map[string]string, len(rows))
	for _, row := range rows {
		key := strings.TrimSpace(row.Key)
		if !row.Enabled || key == "" {
			continue
		}
		value := substituteKnownVariables(row.Value, lookup)
		out[key] = value
		lookup[key] = value
	}
	return out
}

func cliRequestVariablesForSend(rows []cliKV, values map[string]string) map[string]string {
	var out map[string]string
	for _, row := range rows {
		key := strings.TrimSpace(row.Key)
		if !row.Enabled || key == "" {
			continue
		}
		if value, ok := values[key]; ok {
			if out == nil {
				out = make(map[string]string)
			}
			out[key] = value
		}
	}
	return out
}

func cliRequestVariableSecrets(rows []cliKV) []string {
	var out []string
	for _, row := range rows {
		if row.Enabled && row.Secret && row.Value != "" {
			out = append(out, row.Value)
		}
	}
	return out
}

func cliRequestSecretValues(req cliSavedRequest, values map[string]string, extra []string) []string {
	out := append([]string(nil), extra...)
	out = append(out, req.CollectionSecretValues...)
	out = append(out, cliRequestVariableSecrets(req.Vars)...)
	out = append(out, cliRowSecretValues(req.Vars, values)...)
	out = append(out, cliRowSecretValues(req.Headers, values)...)
	out = append(out, cliRowSecretValues(req.Params, values)...)
	out = append(out, cliRowSecretValues(req.PathParams, values)...)
	out = append(out, cliRowSecretValues(req.FormRows, values)...)
	return out
}

func cliRowSecretValues(rows []cliKV, values map[string]string) []string {
	var out []string
	for _, row := range rows {
		if !row.Enabled || !row.Secret || strings.TrimSpace(row.Value) == "" {
			continue
		}
		out = append(out, row.Value)
		if resolved := resolveTemplateValue(row.Value, values); resolved != row.Value && resolved != "" {
			out = append(out, resolved)
		}
	}
	return out
}

func cliPostResponseVars(rows []cliKV) []model.KeyValue {
	var out []model.KeyValue
	for _, row := range rows {
		key := strings.TrimSpace(row.Key)
		if row.Enabled && key != "" && strings.TrimSpace(row.Value) != "" {
			out = append(out, model.KeyValue{Key: key, Value: row.Value, Enabled: true})
		}
	}
	return out
}

func applyCLICollectionUpdates(sm *state.Manager, collectionID string, updates map[string]string, removed []string) {
	if collectionID == "" || (len(updates) == 0 && len(removed) == 0) {
		return
	}
	sm.ApplyCollectionVariableChanges(collectionID, updates, removed)
}
