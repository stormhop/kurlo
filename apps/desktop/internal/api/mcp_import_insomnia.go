package api

import (
	"cmp"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/google/uuid"
)

var (
	insomniaV5Type      = regexp.MustCompile(`(?i)^([a-z]+)\.insomnia(?:\.rest)?/5\.\d+$`)
	insomniaReference   = regexp.MustCompile(`\{\{\s*_\s*((?:\.[^\s{}|\[\].]+|\[\s*(?:'[^']*'|"[^"]*")\s*\])+)\s*\}\}`)
	insomniaPathPart    = regexp.MustCompile(`\.([^.\[\]]+)|\[\s*(?:'([^']*)'|"([^"]*)")\s*\]`)
	insomniaTag         = regexp.MustCompile(`\{%-?\s*(\w+)\s*(.*?)\s*-?%\}`)
	insomniaTagArgument = regexp.MustCompile(`'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"`)
	insomniaBaseEnv     = regexp.MustCompile(`\binsomnia\.baseEnvironment\b`)
	insomniaObject      = regexp.MustCompile(`\binsomnia\.`)
)

func insomniaV5Kind(doc map[string]any) string {
	match := insomniaV5Type.FindStringSubmatch(stringValue(doc, "type"))
	if match == nil {
		return ""
	}
	return strings.ToLower(match[1])
}

func convertInsomniaTemplates(source string) string {
	source = insomniaReference.ReplaceAllStringFunc(source, func(match string) string {
		parts := []string{}
		for _, part := range insomniaPathPart.FindAllStringSubmatch(insomniaReference.FindStringSubmatch(match)[1], -1) {
			parts = append(parts, part[1]+part[2]+part[3])
		}
		return "{{" + strings.Join(parts, ".") + "}}"
	})
	return insomniaTag.ReplaceAllStringFunc(source, func(match string) string {
		tag := insomniaTag.FindStringSubmatch(match)
		args := []string{}
		for _, arg := range insomniaTagArgument.FindAllStringSubmatch(tag[2], -1) {
			args = append(args, arg[1]+arg[2])
		}
		first := ""
		if len(args) > 0 {
			first = args[0]
		}
		switch tag[1] {
		case "uuid":
			return "{{$guid}}"
		case "now", "timestamp":
			switch lower := strings.ToLower(first); {
			case lower == "" || strings.HasPrefix(lower, "iso"):
				return "{{$isoTimestamp}}"
			case strings.HasPrefix(lower, "unix"):
				return "{{$timestamp}}"
			}
		case "prompt":
			label := first
			if len(args) > 1 && args[1] != "" {
				label = args[1]
			}
			if label = strings.TrimSpace(strings.NewReplacer("{", "", "}", "").Replace(label)); label != "" {
				if len(args) > 2 && !strings.ContainsAny(args[2], "{}") {
					if fallback := strings.TrimSpace(args[2]); fallback != "" {
						label += "=" + fallback
					}
				}
				return "{{?" + label + "}}"
			}
		}
		return match
	})
}

func convertInsomniaDeep(value any) any {
	switch node := value.(type) {
	case string:
		return convertInsomniaTemplates(node)
	case []any:
		out := make([]any, len(node))
		for i, child := range node {
			out[i] = convertInsomniaDeep(child)
		}
		return out
	case map[string]any:
		out := make(map[string]any, len(node))
		for key, child := range node {
			out[key] = convertInsomniaDeep(child)
		}
		return out
	}
	return value
}

func insomniaScript(source string) string {
	return insomniaObject.ReplaceAllString(insomniaBaseEnv.ReplaceAllString(source, "pm.environment"), "pm.")
}

func insomniaDataRows(data map[string]any, confidential []any, prefix string) []any {
	rows := []any{}
	for _, name := range sortedKeysAny(data) {
		key := prefix + name
		if nested, ok := data[name].(map[string]any); ok {
			rows = append(rows, insomniaDataRows(nested, confidential, key+".")...)
			continue
		}
		text := importText(data[name])
		if list, ok := data[name].([]any); ok {
			if encoded, err := json.Marshal(list); err == nil {
				text = string(encoded)
			}
		}
		row := importRow(key, text)
		if slices.Contains(confidential, any(strings.SplitN(key, ".", 2)[0])) {
			row["secret"] = true
		}
		rows = append(rows, row)
	}
	return rows
}

func insomniaV5Children(value any) []map[string]any {
	items := mapSlice(value)
	type sortable struct {
		key  float64
		item map[string]any
	}
	ordered := make([]sortable, 0, len(items))
	for _, item := range items {
		key, err := strconv.ParseFloat(importText(nestedMap(item, "meta")["sortKey"]), 64)
		if err != nil {
			return items
		}
		ordered = append(ordered, sortable{key, item})
	}
	slices.SortStableFunc(ordered, func(a, b sortable) int { return cmp.Compare(a.key, b.key) })
	out := make([]map[string]any, 0, len(ordered))
	for _, entry := range ordered {
		out = append(out, entry.item)
	}
	return out
}

func insomniaV5Auth(value map[string]any) map[string]any {
	kind := strings.ToLower(stringValue(value, "type"))
	switch {
	case kind == "":
		return map[string]any{"type": "inherit"}
	case value["disabled"] == true:
		return map[string]any{"type": "none"}
	case kind == "iam":
		return map[string]any{"type": "aws", "awsAccessKey": importText(value["accessKeyId"]), "awsSecretKey": importText(value["secretAccessKey"]), "awsSessionToken": importText(value["sessionToken"]), "awsRegion": importText(value["region"]), "awsService": importText(value["service"])}
	}
	auth := importAuth(kind, value)
	switch kind {
	case "apikey":
		if strings.HasPrefix(importText(value["addTo"]), "query") {
			auth["apiKeyIn"] = "query"
		} else {
			auth["apiKeyIn"] = "header"
		}
	case "oauth1":
		if token := importText(value["tokenKey"]); token != "" {
			auth["oauth1Token"] = token
		}
	case "oauth2":
		if audience := importText(value["audience"]); audience != "" {
			auth["oauth2Audience"] = audience
		}
		if value["credentialsInBody"] == true {
			auth["oauth2ClientAuth"] = "body"
		}
	}
	return auth
}

func insomniaV5Defaults(item map[string]any) map[string]any {
	scripts := nestedMap(item, "scripts")
	out := map[string]any{}
	if rows := importRows(item["headers"]); len(rows) > 0 {
		out["headers"] = rows
	}
	if auth := insomniaV5Auth(nestedMap(item, "authentication")); auth["type"] != "inherit" {
		out["auth"] = auth
	}
	if script := insomniaScript(stringValue(scripts, "preRequest")); script != "" {
		out["preRequestScriptJs"] = script
	}
	if script := insomniaScript(stringValue(scripts, "afterResponse")); script != "" {
		out["testScriptJs"] = script
	}
	return out
}

func insomniaV5RequestKind(item map[string]any) string {
	id := stringValue(nestedMap(item, "meta"), "id")
	switch {
	case strings.HasPrefix(id, "greq") || item["protoMethodName"] != nil || item["protoFileId"] != nil || item["reflectionApi"] != nil:
		return "grpc_request"
	case strings.HasPrefix(id, "ws-req"):
		return "websocket_request"
	case strings.HasPrefix(id, "socketio-req") || item["eventListeners"] != nil:
		return "socketio_request"
	}
	return "request"
}

func importInsomniaV5(raw map[string]any, fallback string) (workspaceImport, error) {
	kind := insomniaV5Kind(raw)
	if kind == "mock" || kind == "mcpclient" {
		return workspaceImport{}, fmt.Errorf("Kurlo cannot import an Insomnia %s file; export a collection instead", kind)
	}
	doc, _ := convertInsomniaDeep(raw).(map[string]any)
	name := defaultString(stringValue(doc, "name"), fallback)
	resources := []any{map[string]any{"_id": "root", "_type": "workspace", "name": name, "description": stringValue(nestedMap(doc, "meta"), "description")}}
	items := []map[string]any{}
	folderDefaults := []any{}
	var visit func(children any, parent string, path []any, variables []any)
	visit = func(children any, parent string, path []any, variables []any) {
		for _, item := range insomniaV5Children(children) {
			id := fmt.Sprintf("item_%d", len(resources))
			if item["children"] != nil || (item["url"] == nil && item["method"] == nil) {
				label := defaultString(stringValue(item, "name"), "Folder")
				next := append(slices.Clone(path), label)
				if defaults := insomniaV5Defaults(item); len(defaults) > 0 {
					defaults["id"], defaults["path"] = uuid.NewString(), next
					if defaults["auth"] == nil {
						defaults["auth"] = map[string]any{"type": "inherit"}
					}
					folderDefaults = append(folderDefaults, defaults)
				}
				resources = append(resources, map[string]any{"_id": id, "_type": "request_group", "parentId": parent, "name": label})
				own := insomniaDataRows(nestedMap(item, "environment"), importArray(item["confidentialKeys"]), "")
				visit(item["children"], id, next, mergeInsomniaRows(variables, own))
				continue
			}
			requestKind := insomniaV5RequestKind(item)
			scripts := nestedMap(item, "scripts")
			resource := map[string]any{}
			for key, value := range item {
				resource[key] = value
			}
			resource["_id"], resource["_type"], resource["parentId"] = id, requestKind, parent
			resource["description"] = stringValue(nestedMap(item, "meta"), "description")
			resource["preRequestScript"], resource["afterResponseScript"] = insomniaScript(stringValue(scripts, "preRequest")), insomniaScript(stringValue(scripts, "afterResponse"))
			body := nestedMap(item, "body")
			switch requestKind {
			case "websocket_request":
				resource["body"] = map[string]any{"mimeType": stringValue(body, "mode"), "text": stringValue(body, "value")}
			case "grpc_request":
				resource["protoMethodName"] = strings.TrimPrefix(stringValue(item, "protoMethodName"), "/")
				resource["body"] = map[string]any{"mimeType": "application/json", "text": stringValue(body, "text")}
			case "socketio_request":
				args := []any{}
				for _, arg := range mapSlice(body["args"]) {
					mode := "text"
					if strings.Contains(stringValue(arg, "mode"), "json") {
						mode = "json"
					}
					args = append(args, map[string]any{"id": uuid.NewString(), "content": stringValue(arg, "value"), "bodyType": mode, "encoding": "base64"})
				}
				events := []any{}
				for _, event := range mapSlice(item["eventListeners"]) {
					events = append(events, map[string]any{"key": stringValue(event, "eventName"), "description": stringValue(event, "desc"), "enabled": event["isOpen"] != false})
				}
				resource["body"] = map[string]any{}
				resource["kurlo"] = map[string]any{"requestType": "socketio", "sioEventName": stringValue(body, "eventName"), "sioAck": body["ack"] == true, "sioArgs": args, "sioEvents": events}
			}
			resources = append(resources, resource)
			items = append(items, map[string]any{"item": item, "variables": variables})
		}
	}
	visit(doc["collection"], "root", nil, nil)

	out, err := importInsomnia(map[string]any{"resources": resources}, name)
	if err != nil {
		return workspaceImport{}, err
	}
	index := 0
	for _, entry := range items {
		item := entry["item"].(map[string]any)
		if stringValue(item, "url") == "" {
			continue
		}
		req := out.requests[index]
		index++
		req["auth"] = insomniaV5Auth(nestedMap(item, "authentication"))
		if rows := entry["variables"].([]any); len(rows) > 0 {
			req["vars"] = rows
		}
		source := nestedMap(item, "settings")
		settings := map[string]any{}
		if source["followRedirects"] == "off" {
			settings["followRedirects"] = false
		}
		if source["encodeUrl"] == false {
			settings["encodeUrlAutomatically"] = false
		}
		if nestedMap(source, "cookies")["send"] == false {
			settings["disableCookieJar"] = true
		}
		if len(settings) > 0 {
			req["settings"] = settings
		}
	}
	out.defaults = insomniaV5Defaults(doc)
	out.folderDefaults = folderDefaults
	out.environments = insomniaV5Environments(nestedMap(doc, "environments"), name)
	if len(out.requests) == 0 && len(out.environments) == 0 {
		return workspaceImport{}, fmt.Errorf("expected an Insomnia export with requests or environments")
	}
	return out, nil
}

func mergeInsomniaRows(inherited, own []any) []any {
	keys := map[any]bool{}
	for _, row := range own {
		keys[row.(map[string]any)["key"]] = true
	}
	out := []any{}
	for _, row := range inherited {
		if !keys[row.(map[string]any)["key"]] {
			out = append(out, row)
		}
	}
	return append(out, own...)
}

func insomniaV5Environments(base map[string]any, name string) []map[string]any {
	if base == nil {
		return nil
	}
	rows := insomniaDataRows(nestedMap(base, "data"), importArray(base["confidentialKeys"]), "")
	out := []map[string]any{}
	parent := ""
	if len(rows) > 0 {
		label := stringValue(base, "name")
		if label == "" || strings.EqualFold(label, "Base Environment") {
			label = name
		}
		parent = uuid.NewString()
		out = append(out, map[string]any{"id": parent, "name": label, "values": rows})
	}
	for _, child := range insomniaV5Children(base["subEnvironments"]) {
		environment := map[string]any{"id": uuid.NewString(), "name": defaultString(stringValue(child, "name"), name), "values": insomniaDataRows(nestedMap(child, "data"), importArray(child["confidentialKeys"]), "")}
		if parent != "" {
			environment["parentId"] = parent
		}
		out = append(out, environment)
	}
	return out
}
