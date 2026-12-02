package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"go/ast"
	"go/importer"
	"go/parser"
	"go/token"
	"go/types"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

type goPackage struct {
	Dir          string
	ImportPath   string
	ForTest      string
	Export       string
	Standard     bool
	GoFiles      []string
	CgoFiles     []string
	TestGoFiles  []string
	XTestGoFiles []string
	ImportMap    map[string]string
}

type declaration struct {
	file       string
	start, end int
	pkg        string
	test       string
	uses       map[string]bool
}

type span struct{ start, end int }

type changes map[string][]span

var hunkHeader = regexp.MustCompile(`^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@`)

func parseChanges(root, diff string) changes {
	out := changes{}
	file := ""
	for _, line := range strings.Split(diff, "\n") {
		if name, ok := strings.CutPrefix(line, "+++ b/"); ok {
			file = filepath.Join(root, name)
		} else if name, ok := strings.CutPrefix(line, "--- a/"); ok {
			file = filepath.Join(root, name)
			out[file] = append(out[file], span{})
		} else if match := hunkHeader.FindStringSubmatch(line); match != nil && file != "" {
			start, _ := strconv.Atoi(match[1])
			count := 1
			if match[2] != "" {
				count, _ = strconv.Atoi(match[2])
			}
			out[file] = append(out[file], span{start, start + max(count, 1) - 1})
		}
	}
	return out
}

func (c changes) touch(file string, start, end int) bool {
	return slices.ContainsFunc(c[file], func(s span) bool { return s.start <= end && s.end >= start })
}

func command(dir, name string, args ...string) (string, error) {
	cmd := exec.Command(name, args...)
	cmd.Dir = dir
	cmd.Stderr = os.Stderr
	out, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("%s %s: %w", name, strings.Join(args, " "), err)
	}
	return string(out), nil
}

func changedSince(module, base string) (changes, error) {
	root, err := command(module, "git", "rev-parse", "--show-toplevel")
	if err != nil {
		return nil, err
	}
	root = strings.TrimSpace(root)
	if base == "" {
		base = "origin/main"
	}
	start, err := command(root, "git", "merge-base", base, "HEAD")
	if err != nil {
		return nil, err
	}
	diff, err := command(root, "git", "diff", "--no-ext-diff", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", "--no-renames", "-U0", strings.TrimSpace(start), "--", module)
	if err != nil {
		return nil, err
	}
	out := parseChanges(root, diff)
	added, err := command(root, "git", "ls-files", "--others", "--exclude-standard", "--full-name", "--", module)
	if err != nil {
		return nil, err
	}
	for _, name := range strings.Fields(added) {
		out[filepath.Join(root, name)] = []span{{1, 1 << 30}}
	}
	return out, nil
}

func listPackages(module string) ([]goPackage, error) {
	out, err := command(module, "go", "list", "-test", "-deps", "-export", "-json=Dir,ImportPath,ForTest,Export,Standard,GoFiles,CgoFiles,TestGoFiles,XTestGoFiles,ImportMap", "./...")
	if err != nil {
		return nil, err
	}
	var packages []goPackage
	decoder := json.NewDecoder(strings.NewReader(out))
	for {
		var pkg goPackage
		if err := decoder.Decode(&pkg); errors.Is(err, io.EOF) {
			return packages, nil
		} else if err != nil {
			return nil, err
		}
		packages = append(packages, pkg)
	}
}

func declarationsOf(fset *token.FileSet, pkg goPackage, exports map[string]string) ([]*declaration, error) {
	var files []*ast.File
	for _, name := range append(slices.Clone(pkg.GoFiles), pkg.CgoFiles...) {
		if !filepath.IsAbs(name) {
			name = filepath.Join(pkg.Dir, name)
		}
		file, err := parser.ParseFile(fset, name, nil, parser.SkipObjectResolution)
		if err != nil {
			return nil, err
		}
		files = append(files, file)
	}
	lookup := func(path string) (io.ReadCloser, error) {
		if mapped, ok := pkg.ImportMap[path]; ok {
			path = mapped
		}
		return os.Open(exports[path])
	}
	info := &types.Info{Uses: map[*ast.Ident]types.Object{}}
	config := types.Config{Importer: importer.ForCompiler(fset, "gc", lookup), FakeImportC: true, Error: func(error) {}}
	_, _ = config.Check(pkg.ImportPath, fset, files, info)

	var out []*declaration
	add := func(node ast.Node, test string) {
		start, end := fset.Position(node.Pos()), fset.Position(node.End())
		decl := &declaration{file: start.Filename, start: start.Line, end: end.Line, pkg: pkg.Dir, test: test, uses: map[string]bool{}}
		ast.Inspect(node, func(n ast.Node) bool {
			if ident, ok := n.(*ast.Ident); ok {
				if used := info.Uses[ident]; used != nil && used.Pkg() != nil && used.Pos().IsValid() {
					position := fset.Position(used.Pos())
					decl.uses[position.Filename+":"+strconv.Itoa(position.Line)] = true
				}
			}
			return true
		})
		out = append(out, decl)
	}
	for _, file := range files {
		for _, node := range file.Decls {
			switch decl := node.(type) {
			case *ast.FuncDecl:
				test := ""
				if decl.Recv == nil && strings.HasSuffix(fset.Position(decl.Pos()).Filename, "_test.go") && strings.HasPrefix(decl.Name.Name, "Test") && decl.Name.Name != "TestMain" {
					test = decl.Name.Name
				}
				add(decl, test)
			case *ast.GenDecl:
				if decl.Tok == token.IMPORT {
					continue
				}
				if decl.Tok == token.CONST {
					add(decl, "")
					continue
				}
				for _, spec := range decl.Specs {
					add(spec, "")
				}
			}
		}
	}
	return out, nil
}

func affected(declarations []*declaration, changed changes) map[string]map[string]bool {
	byLine := map[string]*declaration{}
	for _, decl := range declarations {
		for line := decl.start; line <= decl.end; line++ {
			byLine[decl.file+":"+strconv.Itoa(line)] = decl
		}
	}
	users := map[*declaration][]*declaration{}
	var queue []*declaration
	seen := map[*declaration]bool{}
	for _, decl := range declarations {
		for line := range decl.uses {
			if target := byLine[line]; target != nil && target != decl {
				users[target] = append(users[target], decl)
			}
		}
		if changed.touch(decl.file, decl.start, decl.end) {
			seen[decl] = true
			queue = append(queue, decl)
		}
	}
	tests := map[string]map[string]bool{}
	for len(queue) > 0 {
		decl := queue[0]
		queue = queue[1:]
		if decl.test != "" {
			if tests[decl.pkg] == nil {
				tests[decl.pkg] = map[string]bool{}
			}
			tests[decl.pkg][decl.test] = true
		}
		for _, user := range users[decl] {
			if !seen[user] {
				seen[user] = true
				queue = append(queue, user)
			}
		}
	}
	return tests
}

func selectTests(module, base string) (map[string]map[string]bool, map[string]int, error) {
	changed, err := changedSince(module, base)
	if err != nil || len(changed) == 0 {
		return nil, nil, err
	}
	packages, err := listPackages(module)
	if err != nil {
		return nil, nil, err
	}
	exports := map[string]string{}
	tested := map[string]bool{}
	for _, pkg := range packages {
		exports[pkg.ImportPath] = pkg.Export
		if pkg.ForTest != "" {
			tested[pkg.ForTest] = true
		}
	}
	fset := token.NewFileSet()
	var declarations []*declaration
	for _, pkg := range packages {
		local := !pkg.Standard && (pkg.Dir == module || strings.HasPrefix(pkg.Dir, module+string(filepath.Separator)))
		variant := strings.Contains(pkg.ImportPath, " [")
		if !local || strings.HasSuffix(pkg.ImportPath, ".test") || (!variant && tested[pkg.ImportPath]) || (variant && pkg.ForTest != strings.TrimSuffix(strings.Split(pkg.ImportPath, " [")[0], "_test")) {
			continue
		}
		found, err := declarationsOf(fset, pkg, exports)
		if err != nil {
			return nil, nil, err
		}
		declarations = append(declarations, found...)
	}
	totals := map[string]int{}
	for _, decl := range declarations {
		if decl.test != "" {
			totals[decl.pkg]++
		}
	}
	tests := affected(declarations, changed)
	for file := range changed {
		if filepath.Ext(file) == ".go" {
			continue
		}
		whole := filepath.Base(file) == "go.mod" || filepath.Base(file) == "go.sum"
		for dir := range totals {
			if whole || (dir != module && strings.HasPrefix(file, dir+string(filepath.Separator))) {
				tests[dir] = map[string]bool{}
				for _, decl := range declarations {
					if decl.pkg == dir && decl.test != "" {
						tests[dir][decl.test] = true
					}
				}
			}
		}
	}
	return tests, totals, nil
}

func run() error {
	base := flag.String("base", "", "compare with this commit or branch (default origin/main)")
	list := flag.Bool("list", false, "print the selected tests without running them")
	flag.Parse()
	module, err := command(".", "go", "list", "-m", "-f", "{{.Dir}}")
	if err != nil {
		return err
	}
	module = strings.TrimSpace(module)
	tests, totals, err := selectTests(module, *base)
	if err != nil {
		return err
	}
	if len(tests) == 0 {
		fmt.Println("No Go tests are affected.")
		return nil
	}
	dirs := make([]string, 0, len(tests))
	for dir := range tests {
		dirs = append(dirs, dir)
	}
	slices.Sort(dirs)
	failed := false
	for _, dir := range dirs {
		names := make([]string, 0, len(tests[dir]))
		for name := range tests[dir] {
			names = append(names, name)
		}
		slices.Sort(names)
		rel, err := filepath.Rel(module, dir)
		if err != nil {
			return err
		}
		fmt.Printf("%s: %d of %d tests\n", filepath.ToSlash(rel), len(names), totals[dir])
		if *list {
			fmt.Println("  " + strings.Join(names, "\n  "))
			continue
		}
		args := append([]string{"test"}, flag.Args()...)
		if len(names) < totals[dir] {
			args = append(args, "-run", "^("+strings.Join(names, "|")+")$")
		}
		cmd := exec.Command("go", append(args, ".")...)
		cmd.Dir, cmd.Stdout, cmd.Stderr = dir, os.Stdout, os.Stderr
		failed = cmd.Run() != nil || failed
	}
	if failed {
		return errors.New("affected Go tests failed")
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "affected-tests:", err)
		os.Exit(1)
	}
}
