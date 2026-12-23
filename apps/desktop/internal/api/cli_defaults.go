package api

import (
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/script"
)

func applyCollectionDefaults(req cliSavedRequest, collection *cliCollection) cliSavedRequest {
	if collection == nil {
		if strings.EqualFold(req.Auth.Type, "inherit") {
			req.Auth = cliAuth{Type: "none"}
		}
		return req
	}
	req.WorkspaceID = collection.WorkspaceID
	defaults := collection.Defaults
	req.CollectionVariables = enabledRowValues(defaults.Variables)
	for _, row := range defaults.Variables {
		if row.Enabled && row.Secret && row.Value != "" {
			req.CollectionSecretValues = append(req.CollectionSecretValues, row.Value)
		}
	}
	folders := folderDefaultsChain(collection, req.FolderPath)

	auth := defaults.Auth
	headers := defaults.Headers
	pre := []string{defaults.PreRequestScriptJs}
	tests := []string{defaults.TestScriptJs}
	for _, folder := range folders {
		if folder.Auth.Type != "" && !strings.EqualFold(folder.Auth.Type, "inherit") {
			auth = folder.Auth
		}
		headers = mergeDefaultRows(headers, folder.Headers)
		pre = append(pre, folder.PreRequestScriptJs)
		tests = append(tests, folder.TestScriptJs)
	}

	req.Auth = withOAuth2Profile(mergeCollectionAuth(auth, req.Auth), collection)
	req.Headers = mergeDefaultRows(headers, req.Headers)
	req.PreRequestScriptJs = script.JoinLevels(append(pre, req.PreRequestScriptJs)...)
	req.TestScriptJs = script.JoinLevels(append(tests, req.TestScriptJs)...)
	req.Settings = mergeCollectionSettings(defaults.Settings, req.Settings, req.SettingsOverrides)
	if req.RequestType == "kafka" {
		req.Settings = mergeRegistrySettings(defaults.Settings, req.Settings, req.SettingsOverrides)
	}
	req.Settings = mergeBrowserSettings(defaults.Settings, req.Settings, req.SettingsOverrides)
	return req
}

func folderDefaultsChain(collection *cliCollection, folderPath []string) []cliFolderDefaults {
	path := make([]string, 0, len(folderPath))
	for _, part := range folderPath {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			path = append(path, trimmed)
		}
	}
	chain := []cliFolderDefaults{}
	for depth := 1; depth <= len(path); depth++ {
		for _, folder := range collection.FolderDefaults {
			if sameFolderPath(folder.Path, path[:depth]) {
				chain = append(chain, folder)
				break
			}
		}
	}
	return chain
}

func sameFolderPath(left, right []string) bool {
	trimmed := make([]string, 0, len(left))
	for _, part := range left {
		if part = strings.TrimSpace(part); part != "" {
			trimmed = append(trimmed, part)
		}
	}
	if len(trimmed) != len(right) {
		return false
	}
	for i := range trimmed {
		if trimmed[i] != right[i] {
			return false
		}
	}
	return true
}

func mergeBrowserSettings(defaults, req cliSettings, overrides map[string]bool) cliSettings {
	inheritSetting(&req.BrowserEmulation, defaults.BrowserEmulation, overrides, "browserEmulation", req.BrowserEmulation)
	inheritSetting(&req.BrowserOrigin, defaults.BrowserOrigin, overrides, "browserOrigin", req.BrowserOrigin != "")
	inheritSetting(&req.BrowserWithCredentials, defaults.BrowserWithCredentials, overrides, "browserWithCredentials", req.BrowserWithCredentials)
	inheritSetting(&req.BrowserEnforceCORS, defaults.BrowserEnforceCORS, overrides, "browserEnforceCORS", req.BrowserEnforceCORS)
	inheritSetting(&req.BrowserEnforceCSP, defaults.BrowserEnforceCSP, overrides, "browserEnforceCSP", req.BrowserEnforceCSP)
	inheritSetting(&req.BrowserCSP, defaults.BrowserCSP, overrides, "browserCSP", req.BrowserCSP != "")
	return req
}

func mergeCollectionAuth(defaultAuth, requestAuth cliAuth) cliAuth {
	if !strings.EqualFold(requestAuth.Type, "inherit") {
		return requestAuth
	}
	if defaultAuth.Type != "" && !strings.EqualFold(defaultAuth.Type, "none") && !strings.EqualFold(defaultAuth.Type, "inherit") {
		return defaultAuth
	}
	return cliAuth{Type: "none"}
}

func mergeDefaultRows(defaultRows, requestRows []cliKV) []cliKV {
	taken := make(map[string]struct{}, len(requestRows))
	for _, row := range requestRows {
		if key := strings.ToLower(strings.TrimSpace(row.Key)); key != "" {
			taken[key] = struct{}{}
		}
	}
	merged := make([]cliKV, 0, len(defaultRows)+len(requestRows))
	for _, row := range defaultRows {
		key := strings.ToLower(strings.TrimSpace(row.Key))
		if key == "" {
			continue
		}
		if _, exists := taken[key]; exists {
			continue
		}
		merged = append(merged, row)
	}
	return append(merged, requestRows...)
}

func inheritSetting[T any](value *T, inherited T, overrides map[string]bool, key string, isSet bool) {
	if overrides != nil {
		isSet = overrides[key]
	}
	if !isSet {
		*value = inherited
	}
}

func mergeCollectionSettings(defaults, req cliSettings, overrides map[string]bool) cliSettings {
	inheritSetting(&req.HTTPVersion, defaults.HTTPVersion, overrides, "httpVersion", req.HTTPVersion != "")
	inheritSetting(&req.EnableSSLVerification, defaults.EnableSSLVerification, overrides, "enableSSLVerification", req.EnableSSLVerification != nil)
	inheritSetting(&req.FollowRedirects, defaults.FollowRedirects, overrides, "followRedirects", req.FollowRedirects != nil)
	inheritSetting(&req.FollowOriginalMethod, defaults.FollowOriginalMethod, overrides, "followOriginalMethod", req.FollowOriginalMethod)
	inheritSetting(&req.FollowAuthorizationHeader, defaults.FollowAuthorizationHeader, overrides, "followAuthorizationHeader", req.FollowAuthorizationHeader)
	inheritSetting(&req.RemoveRefererHeader, defaults.RemoveRefererHeader, overrides, "removeRefererHeader", req.RemoveRefererHeader)
	inheritSetting(&req.EncodeURLAutomatically, defaults.EncodeURLAutomatically, overrides, "encodeUrlAutomatically", req.EncodeURLAutomatically != nil)
	inheritSetting(&req.DisableCookieJar, defaults.DisableCookieJar, overrides, "disableCookieJar", req.DisableCookieJar)
	inheritSetting(&req.MaxRedirects, defaults.MaxRedirects, overrides, "maxRedirects", req.MaxRedirects != 0)
	inheritSetting(&req.TimeoutMs, defaults.TimeoutMs, overrides, "timeoutMs", req.TimeoutMs != nil)
	inheritSetting(&req.ScriptTimeoutMs, defaults.ScriptTimeoutMs, overrides, "scriptTimeoutMs", req.ScriptTimeoutMs != 0)
	inheritSetting(&req.AllowSendRequest, defaults.AllowSendRequest, overrides, "allowSendRequest", req.AllowSendRequest)
	inheritSetting(&req.CompressRequestBody, defaults.CompressRequestBody, overrides, "compressRequestBody", req.CompressRequestBody)
	inheritSetting(&req.HostOverrides, defaults.HostOverrides, overrides, "hostOverrides", req.HostOverrides != "")
	inheritSetting(&req.ProxyURL, defaults.ProxyURL, overrides, "proxyUrl", req.ProxyURL != "")
	inheritSetting(&req.ClientCertPath, defaults.ClientCertPath, overrides, "clientCertPath", req.ClientCertPath != "")
	inheritSetting(&req.ClientKeyPath, defaults.ClientKeyPath, overrides, "clientKeyPath", req.ClientKeyPath != "")
	inheritSetting(&req.ClientKeyPassword, defaults.ClientKeyPassword, overrides, "clientKeyPassword", req.ClientKeyPassword != "")
	return req
}

func mergeRegistrySettings(defaults, req cliSettings, overrides map[string]bool) cliSettings {
	own := req.SchemaRegistryURL != "" || req.SchemaRegistryAuth != "" || req.SchemaRegistryUser != "" || req.SchemaRegistryPassword != ""
	for _, key := range schemaRegistrySettingFields {
		own = own || overrides[key]
	}
	if !own {
		req.SchemaRegistryURL, req.SchemaRegistryAuth = defaults.SchemaRegistryURL, defaults.SchemaRegistryAuth
		req.SchemaRegistryUser, req.SchemaRegistryPassword = defaults.SchemaRegistryUser, defaults.SchemaRegistryPassword
	}
	return req
}

func joinScripts(parts ...string) string {
	kept := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			kept = append(kept, trimmed)
		}
	}
	return strings.Join(kept, "\n\n")
}
