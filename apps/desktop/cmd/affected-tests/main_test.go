package main

import (
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"testing"
)

func TestSelectTestsFollowsChangedCode(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the make targets that use this tool run on macOS and Linux")
	}
	root := t.TempDir()
	write := func(name, text string) {
		t.Helper()
		path := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	git := func(args ...string) {
		t.Helper()
		if _, err := command(root, "git", append([]string{"-c", "user.name=t", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false"}, args...)...); err != nil {
			t.Fatal(err)
		}
	}
	write("go.mod", "module example.test/m\n\ngo 1.26\n")
	write("lib/lib.go", "package lib\n\nfunc One() int {\n\treturn 1\n}\n\nfunc Two() int {\n\treturn 2\n}\n")
	write("lib/lib_test.go", "package lib\n\nimport \"testing\"\n\nfunc TestOne(t *testing.T) {\n\tOne()\n}\n\nfunc TestTwo(t *testing.T) {\n\tTwo()\n}\n")
	write("app/app.go", "package app\n\nimport \"example.test/m/lib\"\n\ntype App struct{}\n\nfunc (App) Run() int {\n\treturn lib.Two()\n}\n")
	write("app/app_test.go", "package app\n\nimport \"testing\"\n\nfunc helper() {\n\tApp{}.Run()\n}\n\nfunc TestRun(t *testing.T) {\n\thelper()\n}\n\nfunc TestOther(t *testing.T) {}\n")
	git("init", "-q")
	git("add", "-A")
	git("commit", "-q", "-m", "start")

	module, err := filepath.EvalSymlinks(root)
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("GOWORK", "off")
	if tests, _, err := selectTests(module, "HEAD"); err != nil || len(tests) != 0 {
		t.Fatalf("unchanged: %v %v", tests, err)
	}
	write("lib/lib.go", "package lib\n\nfunc One() int {\n\treturn 1\n}\n\nfunc Two() int {\n\treturn 3\n}\n")
	tests, totals, err := selectTests(module, "HEAD")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]map[string]bool{
		filepath.Join(module, "lib"): {"TestTwo": true},
		filepath.Join(module, "app"): {"TestRun": true},
	}
	if !reflect.DeepEqual(tests, want) || totals[filepath.Join(module, "app")] != 2 {
		t.Fatalf("tests %v, totals %v", tests, totals)
	}
	write("app/testdata/input.json", "{}")
	if tests, _, err = selectTests(module, "HEAD"); err != nil || len(tests[filepath.Join(module, "app")]) != 2 {
		t.Fatalf("changed test data: %v %v", tests, err)
	}
}
