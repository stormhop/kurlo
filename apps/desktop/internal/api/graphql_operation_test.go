package api

import "testing"

func TestGraphQLOperationKind(t *testing.T) {
	t.Parallel()
	cases := map[string]string{
		`{"query":"subscription OnTick { tick }"}`:                                "subscription",
		`{"query":"query A { a } subscription B { b }","operationName":"B"}`:      "subscription",
		`{"query":"query A { a } subscription B { b }","operationName":"A"}`:      "query",
		`{"query":"{ viewer { id } }"}`:                                           "query",
		`{"query":"# subscription Fake\nmutation Save($x: Int) { save(x: $x) }"}`: "mutation",
		`{"query":"fragment F on T { id } subscription S { tick { ...F } }"}`:     "subscription",
		`{"query":"query Q { search(text: \"subscription X { }\") { id } }"}`:     "query",
		`{"query":"query A { a } query B { b }"}`:                                 "",
		"subscription Raw { tick }":                                               "subscription",
	}
	for body, want := range cases {
		if got := graphqlOperationKind(body); got != want {
			t.Errorf("graphqlOperationKind(%s) = %q, want %q", body, got, want)
		}
	}
}

func TestCLIRunnableSkipsMQTTAndGraphQLSubscriptions(t *testing.T) {
	t.Parallel()
	if cliRunnable(cliSavedRequest{RequestType: "mqtt", URL: "mqtt://localhost:1883"}) {
		t.Fatal("MQTT requests must not run in kurlo run")
	}
	if cliRunnable(cliSavedRequest{RequestType: "graphql", Method: "POST", BodyContent: `{"query":"subscription OnTick { tick }"}`}) {
		t.Fatal("GraphQL subscriptions must not run as HTTP requests")
	}
	if !cliRunnable(cliSavedRequest{RequestType: "graphql", Method: "POST", BodyContent: `{"query":"query Viewer { viewer { id } }"}`}) {
		t.Fatal("GraphQL queries must run")
	}
}
