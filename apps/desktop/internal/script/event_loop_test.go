package script

import (
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func delayedSend(delay time.Duration) SendFunc {
	return func(request SendRequest) SendResponse {
		time.Sleep(delay)
		if strings.Contains(request.URL, "down") {
			return SendResponse{Error: "connection refused"}
		}
		return SendResponse{StatusCode: 200, Status: "200 OK", Body: `{"url":"` + request.URL + `"}`}
	}
}

func TestTimersRunInOrder(t *testing.T) {
	t.Parallel()
	ctx := jsCtx()
	runPre(t, ctx, `
		const order = [];
		const save = step => { order.push(step); pm.environment.set("order", order.join(",")); };
		setTimeout(save, 30, "late");
		setTimeout(() => save("early"), 5);
		const dropped = setTimeout(() => save("dropped"), 1);
		clearTimeout(dropped);
		clearTimeout(undefined);
		setImmediate(save, "immediate");
		queueMicrotask(() => save("microtask"));
		Promise.resolve().then(() => save("promise"));
		save("sync");
		let ticks = 0;
		const every = setInterval(() => { if (++ticks === 3) { clearInterval(every); pm.environment.set("ticks", String(ticks)); } }, 1);
	`)
	if got := ctx.Environment["order"]; got != "sync,microtask,promise,immediate,early,late" {
		t.Errorf("order = %q", got)
	}
	if ctx.Environment["ticks"] != "3" {
		t.Errorf("ticks = %q", ctx.Environment["ticks"])
	}
}

func TestScriptsWaitForAsyncWork(t *testing.T) {
	t.Parallel()
	for name, source := range map[string]string{
		"top level await": `await new Promise(r => setTimeout(r, 10)); pm.environment.set("done", "yes");`,
		"async function":  `(async () => { await new Promise(r => setTimeout(r, 10)); pm.environment.set("done", "yes"); })();`,
		"callback":        `setTimeout(() => { pm.environment.set("done", "yes"); }, 10);`,
		"legacy test":     `await new Promise(r => setTimeout(r, 10)); pm.environment.set("done", "yes"); tests["late"] = true;`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			ctx := jsCtx()
			result := runPre(t, ctx, source)
			if ctx.Environment["done"] != "yes" {
				t.Fatal("the script ended before its async work")
			}
			if name == "legacy test" && (len(result.Tests) != 1 || !result.Tests[0].Passed) {
				t.Fatalf("tests = %+v", result.Tests)
			}
		})
	}
}

func TestTimerWaitsDoNotUseTheScriptTimeout(t *testing.T) {
	t.Parallel()
	ctx := jsCtx()
	ctx.Timeout = 100 * time.Millisecond
	runPre(t, ctx, `await new Promise(r => setTimeout(r, 300)); pm.environment.set("done", "yes");`)
	if ctx.Environment["done"] != "yes" {
		t.Fatal("the wait was cut short")
	}
}

func TestAsyncScriptsStillTimeOut(t *testing.T) {
	t.Parallel()
	for name, source := range map[string]string{
		"microtasks": `(async () => { while (true) await null; })();`,
		"timer":      `setTimeout(() => { while (true) {} }, 1);`,
		"await":      `await null; while (true) {}`,
		"send":       `await pm.sendRequest("https://slow.example.com");`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			ctx := jsCtx()
			ctx.Timeout = 80 * time.Millisecond
			ctx.Send = delayedSend(time.Second)
			started := time.Now()
			result := RunPreRequest(source, ctx)
			if !strings.Contains(result.Error, "script timed out after 80ms") {
				t.Fatalf("error = %q", result.Error)
			}
			if elapsed := time.Since(started); elapsed > 700*time.Millisecond {
				t.Fatalf("stopped after %s", elapsed)
			}
		})
	}
}

func TestTimersPastTheLimitFailAtOnce(t *testing.T) {
	t.Parallel()
	started := time.Now()
	result := RunPreRequest(`setTimeout(() => {}, 120000);`, jsCtx())
	if !strings.Contains(result.Error, "clearTimeout") || time.Since(started) > 5*time.Second {
		t.Fatalf("error = %q after %s", result.Error, time.Since(started))
	}
}

func TestCancellingStopsWaitingScripts(t *testing.T) {
	t.Parallel()
	ctx := jsCtx()
	cancelled := make(chan struct{})
	ctx.Cancelled = cancelled
	time.AfterFunc(30*time.Millisecond, func() { close(cancelled) })
	started := time.Now()
	result := RunPreRequest(`setInterval(() => {}, 1000);`, ctx)
	if result.Error != errScriptCancelled.Error() || time.Since(started) > 900*time.Millisecond {
		t.Fatalf("error = %q after %s", result.Error, time.Since(started))
	}
}

func TestAsyncErrorsFailTheScript(t *testing.T) {
	t.Parallel()
	for source, want := range map[string]string{
		`setTimeout(() => { throw new Error("from a timer"); }, 1);`:                   "Error: from a timer",
		`(async () => { throw new TypeError("from a promise"); })();`:                  "TypeError: from a promise",
		`await null; throw new Error("after await");`:                                  "Error: after await",
		`setInterval(() => {}, 5); await null; throw new Error("beside an interval");`: "Error: beside an interval",
		`await new Promise(() => {});`:                                                 "never finished",
		`setTimeout("text", 1);`:                                                       "needs a function",
		`for (let i = 0; i < 5000; i++) setTimeout(() => {}, 1000);`:                   "up to 1000 timers",
		`pm.sendRequest("https://down.example.com");`:                                  "connection refused",
	} {
		ctx := jsCtx()
		ctx.Send = delayedSend(0)
		if result := RunPreRequest(source, ctx); !strings.Contains(result.Error, want) {
			t.Errorf("%s: error = %q, want %q", source, result.Error, want)
		}
	}
	runPre(t, jsCtx(), `const failing = Promise.reject(new Error("handled later")); setTimeout(() => failing.catch(() => {}), 5);`)
}

func TestSendRequestPromises(t *testing.T) {
	t.Parallel()
	ctx := jsCtx()
	var active, peak atomic.Int32
	send := delayedSend(60 * time.Millisecond)
	ctx.Send = func(request SendRequest) SendResponse {
		now := active.Add(1)
		for previous := peak.Load(); now > previous && !peak.CompareAndSwap(previous, now); previous = peak.Load() {
		}
		defer active.Add(-1)
		return send(request)
	}
	result := runPre(t, ctx, `
		const [first, second] = await Promise.all([pm.sendRequest("https://a.test"), pm.sendRequest("https://b.test")]);
		pm.test("parallel", () => { pm.expect(first.json().url).to.equal("https://a.test"); pm.expect(second.code).to.equal(200); });
		pm.sendRequest("https://c.test").then(res => pm.environment.set("then", res.json().url));
		pm.sendRequest("https://down.test").catch(error => pm.environment.set("caught", error.message));
		const direct = pm.sendRequest("https://d.test");
		pm.test("direct", () => { direct.to.have.status(200); pm.expect(direct.json().url).to.equal("https://d.test"); });
		let thrown = "";
		try { pm.sendRequest("https://down.test").json(); } catch (error) { thrown = error.message; }
		pm.test("direct error", () => pm.expect(thrown).to.equal("connection refused"));
		const awaited = await direct;
		pm.test("await after direct", () => pm.expect(awaited.code).to.equal(200));
	`)
	assertAllPassed(t, result)
	if len(result.Tests) != 4 || peak.Load() < 2 {
		t.Fatalf("tests = %+v, parallel calls = %d", result.Tests, peak.Load())
	}
	if ctx.Environment["then"] != "https://c.test" || ctx.Environment["caught"] != "connection refused" {
		t.Fatalf("environment = %v", ctx.Environment)
	}
	if len(result.Logs) != 6 {
		t.Fatalf("logs = %q", result.Logs)
	}
}

func TestSendRequestLimitsParallelCalls(t *testing.T) {
	t.Parallel()
	ctx := jsCtx()
	var active, peak atomic.Int32
	ctx.Send = func(SendRequest) SendResponse {
		now := active.Add(1)
		for previous := peak.Load(); now > previous && !peak.CompareAndSwap(previous, now); previous = peak.Load() {
		}
		time.Sleep(5 * time.Millisecond)
		active.Add(-1)
		return SendResponse{StatusCode: 200}
	}
	runPre(t, ctx, `const all = await Promise.all(Array.from({ length: 40 }, (_, i) => pm.sendRequest("https://a.test/" + i)));
		pm.environment.set("count", String(all.length));`)
	if ctx.Environment["count"] != "40" || peak.Load() > jsMaxParallelRequests {
		t.Fatalf("count = %s, peak = %d", ctx.Environment["count"], peak.Load())
	}
}

func TestAsyncTests(t *testing.T) {
	t.Parallel()
	result := RunTests(`
		const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
		pm.test("async pass", async () => { await sleep(10); pm.expect(1).to.equal(1); });
		pm.test("async fail", async () => { await sleep(1); pm.expect(1).to.equal(2); });
		pm.test("done pass", done => setTimeout(done, 1));
		pm.test("done fail", function (done) { setTimeout(() => done(new Error("late")), 1); });
		pm.test("done now", done => done());
		pm.test("never", () => new Promise(() => {}));
		pm.test("sync", () => {});
	`, jsCtx())
	if result.Error != "" {
		t.Fatal(result.Error)
	}
	want := []struct {
		name, message string
	}{{"async pass", ""}, {"async fail", "expected 1 to equal 2"}, {"done pass", ""}, {"done fail", "late"}, {"done now", ""}, {"never", "did not finish"}, {"sync", ""}}
	if len(result.Tests) != len(want) {
		t.Fatalf("tests = %+v", result.Tests)
	}
	for index, expected := range want {
		got := result.Tests[index]
		if got.Name != expected.name || got.Passed != (expected.message == "") || !strings.Contains(got.Error, expected.message) {
			t.Errorf("test %d = %+v, want %+v", index, got, expected)
		}
	}
}

func TestLevelsWaitForEachOther(t *testing.T) {
	t.Parallel()
	for name, first := range map[string]string{
		"timer":          `setTimeout(() => pm.environment.set("token", "ready"), 20)`,
		"async function": `(async () => { const res = await pm.sendRequest("https://auth.test"); pm.environment.set("token", res.code === 200 ? "ready" : "") })()`,
		"then":           `pm.sendRequest("https://auth.test").then(() => pm.environment.set("token", "ready")) // login`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			ctx := jsCtx()
			ctx.Send = delayedSend(10 * time.Millisecond)
			source := JoinLevels(first+"\nfunction helper() { return pm.environment.get('token') }\nconst shared = 'shared'", " ", `pm.environment.set("seen", helper() + " " + shared)`)
			runPre(t, ctx, source)
			if got := ctx.Environment["seen"]; got != "ready shared" {
				t.Fatalf("seen = %q", got)
			}
		})
	}
	ctx := jsCtx()
	runPre(t, ctx, JoinLevels(`var a = 1`, `(function () { pm.environment.set("a", String(a)) })()`))
	if ctx.Environment["a"] != "1" {
		t.Fatalf("a = %q", ctx.Environment["a"])
	}
}

func TestOlderScriptShapesKeepWorking(t *testing.T) {
	t.Parallel()
	async := `setTimeout(() => {}, 1)`
	for name, test := range map[string]struct {
		source string
		tests  int
	}{
		"unused callback parameter": {`pm.test("x", (t) => { pm.expect(1).to.equal(1) }); pm.test("y", function (_) {}); pm.test("z", async $r => {})`, 3},
		"legacy tests declared":     {JoinLevels(async, `var tests = tests || {}; tests["legacy"] = true;`), 1},
		"globals declared again":    {JoinLevels(async, `var _ = _ || require("lodash"); pm.test("lodash", () => pm.expect(_.isNil(null)).to.equal(true))`), 1},
		"shared declarations":       {JoinLevels(async+"\nconst a = 1; let b = 2; function c() { return 3 } class D {}", `pm.test("shared", () => pm.expect(a + b + c() + (new D() ? 1 : 0)).to.equal(7))`), 1},
		"await in the request":      {JoinLevels("const a = 1;\n"+async, `const b = await Promise.resolve(2); pm.test("sum", () => pm.expect(a + b).to.equal(3))`), 1},
	} {
		result := RunTests(test.source, jsCtx())
		if result.Error != "" || len(result.Tests) != test.tests {
			t.Errorf("%s: error %q, tests %+v", name, result.Error, result.Tests)
		}
		assertAllPassed(t, result)
	}
	ctx := jsCtx()
	ctx.Send = delayedSend(0)
	result := runPre(t, ctx, `console.log(pm.sendRequest("https://a.test"))`)
	if last := result.Logs[len(result.Logs)-1]; strings.Contains(last, "_obj") || !strings.Contains(last, `"code":200`) {
		t.Errorf("log = %q", last)
	}
	if result := RunTests(JoinLevels(async, `return`), jsCtx()); result.Error == "" {
		t.Error("a syntax error was hidden")
	}
}
