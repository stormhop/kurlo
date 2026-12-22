package api

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/nats-io/nats-server/v2/server"
	"github.com/nats-io/nkeys"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func writeNatsConfig(t *testing.T, files map[string]string) string {
	t.Helper()
	home := t.TempDir()
	useTempConfigDir(t, home)
	for name, content := range files {
		path := filepath.Join(home, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return home
}

func TestListNatsContexts(t *testing.T) {
	app := &App{}
	writeNatsConfig(t, nil)
	if found, err := app.ListNatsContexts(); err != nil || found == nil || len(found) != 0 {
		t.Fatalf("without nats CLI: %v %v", found, err)
	}
	writeNatsConfig(t, map[string]string{
		"nats/context/dev.json":    `{"description":"Local","password":"hunter2"}`,
		"nats/context/prod.json":   `{"url":"nats://prod"}`,
		"nats/context/broken.json": `{`,
		"nats/context/notes.txt":   `x`,
		"nats/context.txt":         "prod\n",
	})
	found, err := app.ListNatsContexts()
	want := []model.NatsContext{{Name: "prod", Selected: true}, {Name: "broken"}, {Name: "dev", Description: "Local"}}
	if err != nil || !reflect.DeepEqual(found, want) {
		t.Fatalf("%+v %v", found, err)
	}
	t.Setenv("XDG_CONFIG_HOME", "")
	home, _ := os.UserHomeDir()
	if err := os.MkdirAll(filepath.Join(home, ".config/nats/context"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(home, ".config/nats/context/home.json"), []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if found, err := app.ListNatsContexts(); err != nil || len(found) != 1 || found[0].Name != "home" {
		t.Fatalf("default folder: %+v %v", found, err)
	}
}

func TestReadNatsContext(t *testing.T) {
	pair, err := nkeys.CreateUser()
	if err != nil {
		t.Fatal(err)
	}
	seedBytes, _ := pair.Seed()
	seed := string(seedBytes)
	home := writeNatsConfig(t, map[string]string{"keys/user.nk": seed + "\r\n", "keys/empty.nk": "nothing"})
	t.Setenv("NATS_TEST_PASSWORD", "from-env")
	t.Setenv("NATS_TEST_KEYS", filepath.Join(home, "keys"))
	for name, test := range map[string]struct {
		file  string
		want  model.NatsContextSettings
		notes []string
	}{
		"empty":         {`{}`, model.NatsContextSettings{URL: "nats://127.0.0.1:4222", AuthType: "none"}, nil},
		"password":      {`{"url":"a:4222, tls://b","user":"me","password":"pw"}`, model.NatsContextSettings{URL: "a:4222,tls://b", AuthType: "basic", Username: "me", Password: "pw"}, nil},
		"env password":  {`{"url":"a","user":"me","password":"env://NATS_TEST_PASSWORD"}`, model.NatsContextSettings{URL: "a", AuthType: "basic", Username: "me", Password: "from-env"}, nil},
		"absent env":    {`{"url":"a","token":"env://NATS_TEST_ABSENT"}`, model.NatsContextSettings{URL: "a", AuthType: "bearer"}, []string{"NATS_TEST_ABSENT"}},
		"vault token":   {`{"url":"a","token":"op://vault/nats/token"}`, model.NatsContextSettings{URL: "a", AuthType: "bearer"}, []string{"token is stored outside"}},
		"token":         {`{"url":"a","token":"tok"}`, model.NatsContextSettings{URL: "a", AuthType: "bearer", Token: "tok"}, nil},
		"url user":      {`{"url":"nats://me:p%40w@a:4222,nats://me:p%40w@b:4222"}`, model.NatsContextSettings{URL: "nats://a:4222,nats://b:4222", AuthType: "basic", Username: "me", Password: "p@w"}, nil},
		"url token":     {`{"url":"tok@a:4222"}`, model.NatsContextSettings{URL: "nats://a:4222", AuthType: "bearer", Token: "tok"}, nil},
		"mixed users":   {`{"url":"nats://me:pw@a,nats://b"}`, model.NatsContextSettings{URL: "nats://me:pw@a,nats://b", AuthType: "none"}, nil},
		"creds":         {`{"url":"a","creds":"~/keys/user.creds"}`, model.NatsContextSettings{URL: "a", AuthType: "natscreds", Credentials: "~/keys/user.creds"}, nil},
		"creds with $":  {`{"url":"a","creds":"$NATS_TEST_KEYS/user.creds"}`, model.NatsContextSettings{URL: "a", AuthType: "natscreds", Credentials: "~/keys/user.creds"}, nil},
		"nsc creds":     {`{"url":"a","creds":"nsc://op/acc/user"}`, model.NatsContextSettings{URL: "a", AuthType: "natscreds"}, []string{"not in a file"}},
		"nkey":          {`{"url":"a","nkey":"~/keys/user.nk"}`, model.NatsContextSettings{URL: "a", AuthType: "nkey", Seed: seed}, nil},
		"empty nkey":    {`{"url":"a","nkey":"~/keys/empty.nk"}`, model.NatsContextSettings{URL: "a", AuthType: "nkey"}, []string{"holds no NKey seed"}},
		"absent nkey":   {`{"url":"a","nkey":"~/keys/absent.nk"}`, model.NatsContextSettings{URL: "a", AuthType: "nkey"}, []string{"Could not read the NKey seed from ~/keys/absent.nk"}},
		"tls and inbox": {`{"url":"a","cert":"~/c.pem","key":"~/k.pem","inbox_prefix":"_MINE","tls_first":true}`, model.NatsContextSettings{URL: "a", AuthType: "none", CertPath: "~/c.pem", KeyPath: "~/k.pem", InboxPrefix: "_MINE", HandshakeFirst: true}, nil},
		"not applied":   {`{"url":"a","ca":"~/ca.pem","socks_proxy":"p:1080","jetstream_domain":"hub","windows_cert_store":"user"}`, model.NatsContextSettings{URL: "a", AuthType: "none"}, []string{"add ~/ca.pem in Settings", "SOCKS proxy", "JetStream domain", "Windows certificate store"}},
	} {
		path := filepath.Join(home, "nats/context/x.json")
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(test.file), 0o600); err != nil {
			t.Fatal(err)
		}
		got, err := (&App{}).ReadNatsContext("x")
		notes := got.Notes
		got.Notes = nil
		if err != nil || !reflect.DeepEqual(got, test.want) || len(notes) != len(test.notes) {
			t.Errorf("%s: %+v, notes %q, %v", name, got, notes, err)
			continue
		}
		for i, want := range test.notes {
			if !strings.Contains(notes[i], want) {
				t.Errorf("%s: note %q has no %q", name, notes[i], want)
			}
		}
	}
}

func TestReadNatsContextRejectsBadNames(t *testing.T) {
	writeNatsConfig(t, map[string]string{"nats/secret.json": `{"token":"x"}`, "nats/context/broken.json": `{"token":"x"`})
	for name, want := range map[string]string{"../secret": "not a valid context name", `..\secret`: "not a valid context name", "": "not a valid context name", "gone": "no longer exists", "broken": "not valid JSON"} {
		if got, err := (&App{}).ReadNatsContext(name); err == nil || !strings.Contains(err.Error(), want) || got.Token != "" {
			t.Errorf("%q: %+v %v", name, got, err)
		}
	}
}

func TestNatsContextConnects(t *testing.T) {
	pair, _ := nkeys.CreateUser()
	seed, _ := pair.Seed()
	public, _ := pair.PublicKey()
	url := natsTestServer(t, &server.Options{Nkeys: []*server.NkeyUser{{Nkey: public}}})
	writeNatsConfig(t, map[string]string{"user.nk": string(seed), "nats/context/local.json": `{"url":"` + url + `","nkey":"~/user.nk"}`})
	settings, err := (&App{}).ReadNatsContext("local")
	if err != nil {
		t.Fatal(err)
	}
	req := natsCall(settings.URL, "x", model.NatsRequest{Mode: "publish", Subject: "a", Format: "text"})
	req.Auth = model.AuthConfig{Type: settings.AuthType, NatsSeed: settings.Seed}
	if resp := executeNats(t.Context(), req, nil); resp.Status != "Sent" {
		t.Fatalf("%+v", resp)
	}
}
