package script

import (
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func assertionResult(t *testing.T, resp *model.HttpResponse, code string) model.TestResult {
	t.Helper()
	ctx := NewContext(nil, nil)
	ctx.Response = resp
	res := jsTests(`pm.test("check", () => { `+code+` });`, ctx)
	if res.Error != "" || len(res.Tests) != 1 {
		t.Fatalf("%s: %+v", code, res)
	}
	return res.Tests[0]
}

func TestResponseStatusAssertions(t *testing.T) {
	t.Parallel()

	statuses := []int{101, 200, 201, 202, 302, 400, 401, 403, 404, 418, 429, 500, 503}
	for name, accepts := range map[string]func(int) bool{
		"info":         func(code int) bool { return code/100 == 1 },
		"success":      func(code int) bool { return code/100 == 2 },
		"redirection":  func(code int) bool { return code/100 == 3 },
		"clientError":  func(code int) bool { return code/100 == 4 },
		"serverError":  func(code int) bool { return code/100 == 5 },
		"error":        func(code int) bool { return code >= 400 },
		"ok":           func(code int) bool { return code == 200 },
		"accepted":     func(code int) bool { return code == 202 },
		"badRequest":   func(code int) bool { return code == 400 },
		"unauthorized": func(code int) bool { return code == 401 },
		"forbidden":    func(code int) bool { return code == 403 },
		"notFound":     func(code int) bool { return code == 404 },
		"rateLimited":  func(code int) bool { return code == 429 },
	} {
		for _, status := range statuses {
			resp := &model.HttpResponse{StatusCode: status}
			if got := assertionResult(t, resp, "pm.response.to.be."+name); got.Passed != accepts(status) {
				t.Errorf("%d to.be.%s: %+v", status, name, got)
			}
			if got := assertionResult(t, resp, "pm.response.to.not.be."+name); got.Passed == accepts(status) {
				t.Errorf("%d to.not.be.%s: %+v", status, name, got)
			}
		}
	}
}

func TestResponseBodyAssertions(t *testing.T) {
	t.Parallel()

	page := &model.HttpResponse{StatusCode: 200, Body: "<p>hi</p>", Headers: []model.KeyValue{{Key: "content-type", Value: "text/html; charset=utf-8"}}}
	object := &model.HttpResponse{StatusCode: 200, Body: `{"id":7}`, Headers: []model.KeyValue{{Key: "Content-Type", Value: "application/json"}}}
	empty := &model.HttpResponse{StatusCode: 204}
	for _, tc := range []struct {
		resp *model.HttpResponse
		code string
		want bool
	}{
		{object, "pm.response.to.be.json", true},
		{page, "pm.response.to.be.json", false},
		{page, "pm.response.to.be.html", true},
		{object, "pm.response.to.be.html", false},
		{object, "pm.response.to.be.withBody", true},
		{empty, "pm.response.to.be.withBody", false},
		{object, "pm.expect(pm.response).to.be.ok", true},
	} {
		if got := assertionResult(t, tc.resp, tc.code); got.Passed != tc.want {
			t.Errorf("%s: %+v", tc.code, got)
		}
	}
}

func TestUnknownAssertionsFail(t *testing.T) {
	t.Parallel()

	resp := &model.HttpResponse{StatusCode: 200, Body: "{}"}
	for _, code := range []string{
		"pm.expect(1).to.be.tru",
		"pm.expect(1).to.not.be.tru",
		"pm.expect({}).to.be.frozen",
		"pm.response.to.be.sucess",
		"pm.expect([1]).to.nott.be.an(\"array\")",
	} {
		if got := assertionResult(t, resp, code); got.Passed || !strings.Contains(got.Error, "is not supported") {
			t.Errorf("%s: %+v", code, got)
		}
	}
	if got := assertionResult(t, resp, "pm.expect(5).to.be.success"); got.Passed {
		t.Errorf("a number is not a response: %+v", got)
	}
}

func TestKnownAssertionsStillWork(t *testing.T) {
	t.Parallel()

	resp := &model.HttpResponse{StatusCode: 200, Body: "{}"}
	for code, want := range map[string]bool{
		"pm.expect(NaN).to.be.NaN":                                true,
		"pm.expect(5).to.be.NaN":                                  false,
		"pm.expect(5).to.be.finite":                               true,
		"pm.expect(Infinity).to.be.finite":                        false,
		"pm.expect({a: 1}).to.have.any.keys('a', 'b')":            true,
		"pm.expect({a: 1}).to.be.an('object').that.has.keys('a')": true,
		"pm.expect([1]).to.deep.equal([1])":                       true,
		"return pm.expect(1).to.equal(1)":                         true,
		"JSON.stringify(pm.expect(1)); console.log(pm.expect(1))": true,
	} {
		if got := assertionResult(t, resp, code); got.Passed != want {
			t.Errorf("%s: %+v", code, got)
		}
	}
	ctx := NewContext(nil, nil)
	ctx.Response = resp
	res := jsTests(`pm.test("async", async () => pm.expect(1).to.equal(1));`, ctx)
	if res.Error != "" || len(res.Tests) != 1 || !res.Tests[0].Passed {
		t.Errorf("returning an assertion from an async test: %+v", res)
	}
}

func TestOutcomeAssertionsWithoutHTTPStatus(t *testing.T) {
	t.Parallel()

	for name, use := range map[string]func(*Context){
		"kafka": func(ctx *Context) { ctx.Kafka = &model.KafkaRequest{} },
		"nats":  func(ctx *Context) { ctx.Nats = &model.NatsRequest{Mode: "publish"} },
		"amqp":  func(ctx *Context) { ctx.Amqp = &model.AmqpRequest{Mode: "publish"} },
		"grpc":  func(*Context) {},
	} {
		for _, failure := range []string{"", "connection refused"} {
			for code, whenOK := range map[string]bool{
				"pm.response.to.be.ok":          true,
				"pm.response.to.be.success":     true,
				"pm.response.to.not.be.error":   true,
				"pm.response.to.be.error":       false,
				"pm.response.to.not.be.success": false,
			} {
				ctx := NewContext(nil, nil)
				use(ctx)
				ctx.Response = &model.HttpResponse{Error: failure}
				if name == "grpc" && failure == "" {
					ctx.Response.StatusCode = 200
				}
				res := jsTests(`pm.test("check", () => { `+code+` });`, ctx)
				if res.Error != "" || len(res.Tests) != 1 || res.Tests[0].Passed != (whenOK == (failure == "")) {
					t.Errorf("%s, error %q, %s: %+v", name, failure, code, res)
				}
			}
		}
	}
}
