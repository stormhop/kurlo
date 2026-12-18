package script

import (
	"runtime"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func allocatedBytesPerRun(runs int, fn func()) uint64 {
	fn()
	runtime.GC()
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	for i := 0; i < runs; i++ {
		fn()
	}
	runtime.ReadMemStats(&after)
	return (after.TotalAlloc - before.TotalAlloc) / uint64(runs)
}

func TestScriptSetupDoesNotReparseThePrelude(t *testing.T) {
	resp := &model.HttpResponse{StatusCode: 200, Body: `{"ok":true}`}
	perRun := allocatedBytesPerRun(20, func() {
		ctx := NewContext(nil, nil)
		ctx.Response = resp
		if res := RunTests(`pm.test("status", function () { pm.response.to.have.status(200); });`, ctx); res.Error != "" {
			t.Fatalf("unexpected error: %s", res.Error)
		}
	})
	if perRun > 1<<20 {
		t.Fatalf("a trivial test script allocated %d KB per run, want under 1024 KB", perRun>>10)
	}
}

func TestResponseJSONReturnsAFreshObjectEachCall(t *testing.T) {
	t.Parallel()

	ctx := NewContext(nil, nil)
	ctx.Response = &model.HttpResponse{StatusCode: 200, Body: `{"items":[3,1,2]}`}
	res := jsTests(`
pm.response.json().items.sort();
pm.variables.set("first", String(pm.response.json().items[0]));
`, ctx)
	if res.Error != "" {
		t.Fatalf("unexpected error: %s", res.Error)
	}
	if ctx.Variables["first"] != "3" {
		t.Fatalf("mutating one pm.response.json() result leaked into the next call: first = %q", ctx.Variables["first"])
	}
}
