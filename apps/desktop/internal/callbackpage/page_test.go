package callbackpage

import (
	"strings"
	"testing"
)

func TestRenderUsesSharedSuccessAndFailureLayout(t *testing.T) {
	for _, test := range []struct {
		name  string
		ok    bool
		title string
		mark  string
	}{
		{name: "success", ok: true, title: "Authorization complete", mark: "&#10003;"},
		{name: "failure", title: "Authorization failed", mark: "&#10007;"},
	} {
		t.Run(test.name, func(t *testing.T) {
			page := Render(test.ok, test.title, "Return to Kurlo.", false)
			for _, want := range []string{"lang=\"en\"", "name=\"viewport\"", "class=\"mark\"", "class=\"brand\"", test.title, test.mark, "Return to Kurlo."} {
				if !strings.Contains(page, want) {
					t.Errorf("callback page is missing %q", want)
				}
			}
			if strings.Contains(page, "window.close") {
				t.Fatal("callback page unexpectedly closes its window")
			}
		})
	}
}

func TestRenderEscapesProviderTextAndPreservesOpenRouterClose(t *testing.T) {
	page := Render(false, `<script>alert("x")</script>`, `error & 'quoted'`, true)
	for _, want := range []string{"&lt;script&gt;", "alert(&#34;x&#34;)", "error &amp; &#39;quoted&#39;", "window.close"} {
		if !strings.Contains(page, want) {
			t.Errorf("callback page is missing escaped value %q", want)
		}
	}
	if strings.Contains(page, "<script>alert") {
		t.Fatal("callback page rendered provider text as markup")
	}
}
