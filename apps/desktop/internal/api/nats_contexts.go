package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/nats-io/nkeys"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const natsDefaultServer = "nats://127.0.0.1:4222"

type natsContextFile struct {
	Description string `json:"description"`
	URL         string `json:"url"`
	SocksProxy  string `json:"socks_proxy"`
	Token       string `json:"token"`
	User        string `json:"user"`
	Password    string `json:"password"`
	Creds       string `json:"creds"`
	NKey        string `json:"nkey"`
	Cert        string `json:"cert"`
	Key         string `json:"key"`
	CA          string `json:"ca"`
	NSC         string `json:"nsc"`
	Domain      string `json:"jetstream_domain"`
	APIPrefix   string `json:"jetstream_api_prefix"`
	InboxPrefix string `json:"inbox_prefix"`
	UserJWT     string `json:"user_jwt"`
	TLSFirst    bool   `json:"tls_first"`
	CertStore   string `json:"windows_cert_store"`
}

func natsConfigDir() (string, error) {
	root := os.Getenv("XDG_CONFIG_HOME")
	if root == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		root = filepath.Join(home, ".config")
	}
	return filepath.Join(root, "nats"), nil
}

func readNatsContext(dir, name string) (natsContextFile, error) {
	var found natsContextFile
	if name == "" || name != filepath.Base(name) || strings.ContainsAny(name, `/\`) || strings.HasPrefix(name, ".") {
		return found, fmt.Errorf("%q is not a valid context name", name)
	}
	data, err := readNatsFile(filepath.Join(dir, "context", name+".json"))
	if errors.Is(err, os.ErrNotExist) {
		return found, fmt.Errorf("the context %s no longer exists", name)
	}
	if err != nil {
		return found, fmt.Errorf("could not read the context %s: %w", name, err)
	}
	if json.Unmarshal(data, &found) != nil {
		return found, fmt.Errorf("the context %s is not valid JSON", name)
	}
	return found, nil
}

func readNatsFile(path string) ([]byte, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > natsCredentialsMax {
		return nil, errors.New("it must be a regular file under 64 KiB")
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	return io.ReadAll(io.LimitReader(file, natsCredentialsMax))
}

func (a *App) ListNatsContexts() ([]model.NatsContext, error) {
	found := []model.NatsContext{}
	dir, err := natsConfigDir()
	if err != nil {
		return found, err
	}
	entries, err := os.ReadDir(filepath.Join(dir, "context"))
	if errors.Is(err, os.ErrNotExist) {
		return found, nil
	}
	if err != nil {
		return found, fmt.Errorf("could not read the nats CLI contexts: %w", err)
	}
	selected, _ := readNatsFile(filepath.Join(dir, "context.txt"))
	current := strings.TrimSpace(string(selected))
	for _, entry := range entries {
		name, ok := strings.CutSuffix(entry.Name(), ".json")
		if !ok || entry.IsDir() || name == "" || strings.HasPrefix(name, ".") {
			continue
		}
		file, _ := readNatsContext(dir, name)
		found = append(found, model.NatsContext{Name: name, Description: strings.TrimSpace(file.Description), Selected: name == current})
	}
	sort.SliceStable(found, func(i, j int) bool {
		if found[i].Selected != found[j].Selected {
			return found[i].Selected
		}
		return found[i].Name < found[j].Name
	})
	return found, nil
}

func (a *App) ReadNatsContext(name string) (model.NatsContextSettings, error) {
	settings := model.NatsContextSettings{Notes: []string{}}
	dir, err := natsConfigDir()
	if err != nil {
		return settings, err
	}
	file, err := readNatsContext(dir, name)
	if err != nil {
		return settings, err
	}
	return natsContextSettings(file), nil
}

func natsContextPath(value string) string {
	path := os.ExpandEnv(strings.TrimPrefix(strings.TrimSpace(value), "file://"))
	home, err := os.UserHomeDir()
	if err != nil || path == "" {
		return path
	}
	if path == "~" || strings.HasPrefix(path, "~/") || strings.HasPrefix(path, `~\`) {
		path = filepath.Join(home, path[1:])
	}
	if relative, ok := relativeInside(home, path); ok {
		return "~/" + relative
	}
	return path
}

func natsContextScheme(value string) string {
	for _, scheme := range []string{"op://", "nsc://", "data:", "env://", "file://"} {
		if strings.HasPrefix(value, scheme) {
			return scheme
		}
	}
	return ""
}

func natsContextSecret(value, label string) (string, string) {
	switch scheme := natsContextScheme(value); scheme {
	case "":
		return value, ""
	case "env://":
		name := strings.TrimPrefix(value, scheme)
		if secret := os.Getenv(name); secret != "" {
			return secret, ""
		}
		return "", fmt.Sprintf("The %s comes from the environment variable %s, which Kurlo cannot see. Enter it in Auth.", label, name)
	}
	return "", fmt.Sprintf("The %s is stored outside the context. Enter it in Auth.", label)
}

func natsContextServers(raw string) (string, *url.Userinfo) {
	var servers []string
	var shared *url.Userinfo
	for i, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		address := part
		if !strings.Contains(address, "://") {
			address = "nats://" + address
		}
		u, err := url.Parse(address)
		if err != nil {
			return raw, nil
		}
		if i == 0 {
			shared = u.User
		}
		if (u.User == nil) != (shared == nil) || u.User != nil && *u.User != *shared {
			return raw, nil
		}
		if u.User != nil {
			u.User = nil
			part = u.String()
		}
		servers = append(servers, part)
	}
	return strings.Join(servers, ","), shared
}

func natsContextSettings(file natsContextFile) model.NatsContextSettings {
	out := model.NatsContextSettings{AuthType: "none", InboxPrefix: file.InboxPrefix, HandshakeFirst: file.TLSFirst, Notes: []string{}}
	note := func(text string) {
		if text != "" {
			out.Notes = append(out.Notes, text)
		}
	}
	secret := func(value, label string) string {
		found, problem := natsContextSecret(value, label)
		note(problem)
		return found
	}
	servers, user := natsContextServers(defaultString(strings.TrimSpace(file.URL), natsDefaultServer))
	out.URL = servers
	creds, seed := strings.TrimSpace(file.Creds), strings.TrimSpace(file.NKey)
	switch {
	case user != nil:
		if password, ok := user.Password(); ok {
			out.AuthType, out.Username, out.Password = "basic", user.Username(), password
		} else {
			out.AuthType, out.Token = "bearer", user.Username()
		}
	case file.User != "":
		out.AuthType, out.Username, out.Password = "basic", file.User, secret(file.Password, "password")
	case creds != "":
		out.AuthType = "natscreds"
		if scheme := natsContextScheme(creds); scheme == "" || scheme == "file://" {
			out.Credentials = natsContextPath(creds)
		} else {
			note("The credentials are not in a file. Choose a .creds file in Auth.")
		}
	case seed != "":
		out.AuthType = "nkey"
		var problem string
		out.Seed, problem = natsContextSeed(seed)
		note(problem)
	case file.Token != "":
		out.AuthType, out.Token = "bearer", secret(file.Token, "token")
	case file.NSC != "":
		out.AuthType = "natscreds"
		note("The credentials come from nsc. Choose a .creds file in Auth.")
	case file.UserJWT != "":
		out.AuthType = "natscreds"
		note("The context holds a user JWT. Choose a .creds file in Auth.")
	}
	if file.Cert != "" && file.Key != "" {
		out.CertPath, out.KeyPath = natsContextPath(file.Cert), natsContextPath(file.Key)
	}
	if file.CA != "" {
		note(fmt.Sprintf("If your system does not trust the server, add %s in Settings → Certificates.", natsContextPath(file.CA)))
	}
	if file.SocksProxy != "" {
		note("The SOCKS proxy was not imported. Set it in Settings → Proxy.")
	}
	if file.Domain != "" || file.APIPrefix != "" {
		note("Kurlo does not use a JetStream domain or API prefix.")
	}
	if file.CertStore != "" {
		note("Kurlo does not use the Windows certificate store for client certificates.")
	}
	return out
}

func natsContextSeed(value string) (string, string) {
	const enter = "Enter the seed in Auth."
	if scheme := natsContextScheme(value); scheme != "" && scheme != "file://" {
		return "", "The NKey seed is stored outside the context. " + enter
	}
	path := natsContextPath(value)
	data, err := readNatsFile(resolveRequestFilePath("", path))
	if err != nil {
		return "", fmt.Sprintf("Could not read the NKey seed from %s. %s", path, enter)
	}
	pair, err := nkeys.ParseDecoratedNKey(bytes.ReplaceAll(data, []byte("\r"), nil))
	if err != nil {
		return "", fmt.Sprintf("%s holds no NKey seed. %s", path, enter)
	}
	seed, err := pair.Seed()
	if err != nil {
		return "", fmt.Sprintf("%s holds no NKey seed. %s", path, enter)
	}
	return string(seed), ""
}
