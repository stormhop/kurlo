package api

import (
	"fmt"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

type authSecretField struct {
	label string
	value string
}

func usedAuthSecrets(cfg model.AuthConfig) []authSecretField {
	switch strings.ToLower(strings.TrimSpace(cfg.Type)) {
	case "bearer":
		return []authSecretField{{"bearer token", cfg.Token}}
	case "basic", "digest", "ntlm":
		return []authSecretField{{"password", cfg.Password}}
	case "apikey":
		return []authSecretField{{"API key", cfg.KeyValue}}
	case "aws":
		return []authSecretField{{"AWS access key", cfg.AWSAccessKey}, {"AWS secret key", cfg.AWSSecretKey}, {"AWS session token", cfg.AWSSessionToken}}
	case "jwt":
		if algorithm := strings.ToUpper(strings.TrimSpace(cfg.JWTAlgorithm)); algorithm == "" || strings.HasPrefix(algorithm, "HS") {
			return []authSecretField{{"JWT secret", cfg.JWTSecret}}
		}
		return []authSecretField{{"JWT private key", cfg.JWTPrivateKey}}
	case "oauth1":
		fields := []authSecretField{{"OAuth 1.0 token", cfg.OAuth1Token}}
		if strings.HasPrefix(strings.ToUpper(strings.TrimSpace(cfg.OAuth1SignatureMethod)), "RSA-") {
			return append(fields, authSecretField{"OAuth 1.0 private key", cfg.OAuth1PrivateKey})
		}
		return append(fields, authSecretField{"OAuth 1.0 consumer secret", cfg.OAuth1ConsumerSecret}, authSecretField{"OAuth 1.0 token secret", cfg.OAuth1TokenSecret})
	case "oauth2":
		fields := []authSecretField{{"OAuth 2.0 client secret", cfg.OAuth2Secret}}
		if strings.EqualFold(strings.TrimSpace(cfg.OAuth2ClientAuth), "private_key_jwt") {
			fields = []authSecretField{{"OAuth 2.0 private key", cfg.OAuth2AssertionPrivateKey}}
		}
		if strings.EqualFold(strings.TrimSpace(cfg.OAuth2GrantType), "password") {
			fields = append(fields, authSecretField{"OAuth 2.0 password", cfg.OAuth2Password})
		}
		return fields
	}
	return nil
}

func storedOnDevice(value string) bool {
	_, placeholder := kurloSecretKeyFromPlaceholder(strings.TrimSpace(value))
	return placeholder
}

func checkDeviceSecrets(cfg model.AuthConfig) error {
	for _, field := range usedAuthSecrets(cfg) {
		if storedOnDevice(field.value) {
			return fmt.Errorf("auth error: the %s is not in the workspace, because Kurlo keeps secrets on the device where they were entered. "+
				"Use a {{variable}} in Auth and pass its value to the run, for example with --var or --env-file", field.label)
		}
	}
	return nil
}

func checkRequestDeviceSecrets(req model.HttpRequest, resolved model.AuthConfig) error {
	if strings.EqualFold(strings.TrimSpace(req.Auth.Type), "oauth2") {
		return nil
	}
	if strings.TrimSpace(req.PreRequestScript) != "" && !issuesAuthToken(req.Auth) {
		return checkDeviceSecrets(req.Auth)
	}
	return checkDeviceSecrets(resolved)
}

func issuesAuthToken(cfg model.AuthConfig) bool {
	kind := strings.ToLower(strings.TrimSpace(cfg.Type))
	return kind == "oauth2" || kind == "jwt"
}
