package api

import (
	"bytes"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestPromptVariablesResolve(t *testing.T) {
	values := map[string]string{"?Order": "42", "Code": "from-var"}
	for source, want := range map[string]string{
		"{{?Order}}": "42", "{{ ?Order }}": "42", "{{?Code}}": "from-var", "{{?Size=20}}": "20", "{{?Empty=}}": "", "{{?Other}}": "{{?Other}}",
	} {
		if got := resolveTemplateValue(source, values); got != want {
			t.Errorf("%s = %q, want %q", source, got, want)
		}
	}
	if got := resolveTemplateURL("https://x.test/{{?Order}}?size={{?Size=2 0}}", values); got != "https://x.test/42?size=2+0" {
		t.Errorf("url = %q", got)
	}
	missing := unansweredPrompts(model.HttpRequest{URL: "https://x.test/{{?A}}", Headers: []model.KeyValue{{Key: "X", Value: "{{?B}}{{?A}}", Enabled: true}, {Key: "Y", Value: "{{?C}}"}}}, nil)
	if strings.Join(missing, ",") != "A,B" {
		t.Errorf("missing = %v", missing)
	}
}

func TestCLINamesTheValuesARequestAsksFor(t *testing.T) {
	server := savedRunServer(t)
	root := writeScriptWorkspace(t, server.URL+"/{{?Order}}", "", `pm.test("path", () => pm.expect(pm.response.json().path).to.equal("/42/target"))`)
	run := func(vars map[string]string) (int, string) {
		var out bytes.Buffer
		code := runCLI(cliOptions{workspace: root, env: "Local", collection: "Smoke", iterations: 1, vars: vars, reporters: []string{"cli"}, stdout: &out, stderr: &out})
		return code, out.String()
	}
	if code, out := run(nil); code != 1 || !strings.Contains(out, `asks for "Order"`) {
		t.Fatalf("exit %d: %s", code, out)
	}
	if code, out := run(map[string]string{"Order": "42"}); code != 0 || !strings.Contains(out, "1/1 assertions") {
		t.Fatalf("exit %d: %s", code, out)
	}
}
