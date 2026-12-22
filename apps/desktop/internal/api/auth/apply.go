package auth

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func Apply(req *http.Request, cfg model.AuthConfig) error {
	switch strings.ToLower(strings.TrimSpace(cfg.Type)) {
	case "", "none":
	case "bearer", "oauth2":
		if err := CheckOAuth2Profile(cfg); err != nil {
			return err
		}
		if cfg.Token != "" {
			req.Header.Set("Authorization", "Bearer "+cfg.Token)
		}
	case "basic":
		req.SetBasicAuth(cfg.Username, cfg.Password)
	case "digest", "ntlm":
		if cfg.Username == "" {
			return fmt.Errorf("%s auth requires a username", cfg.Type)
		}
	case "apikey":
		if cfg.KeyIn == "header" && cfg.KeyName != "" {
			req.Header.Set(cfg.KeyName, cfg.KeyValue)
		}
	case "aws":
		return Sign(req, cfg)
	case "oauth1":
		return SignOAuth1(req, cfg)
	case "jwt":
		return ApplyJWTBearer(req, cfg)
	default:
		return fmt.Errorf("unsupported auth type %q", cfg.Type)
	}
	return nil
}
