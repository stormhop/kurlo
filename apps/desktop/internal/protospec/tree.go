package protospec

import (
	"embed"
	"fmt"
	"path"
	"path/filepath"
	"slices"
	"sort"
	"strings"

	"github.com/bufbuild/protocompile/ast"
	"github.com/bufbuild/protocompile/parser"
	"github.com/bufbuild/protocompile/reporter"
	"google.golang.org/protobuf/types/descriptorpb"
	"gopkg.in/yaml.v3"
)

//go:embed google
var bundled embed.FS

const (
	maxFiles     = 400
	maxFileBytes = 4 << 20
	maxParents   = 32
	maxListed    = 5
)

type Tree struct {
	Read   func(path string) ([]byte, error)
	Exists func(path string) bool
	Find   func(name string) []string
	Roots  []string

	parsed   map[string]*parsedFile
	bufRoots map[string][]string
}

type parsedFile struct {
	source string
	ast    *ast.FileNode
	proto  *descriptorpb.FileDescriptorProto
}

type Outline struct {
	Package  string
	Services []string
	Methods  int
	Messages int
}

type Set struct {
	Root     string
	RootName string
	Source   string
	Files    map[string]string
	Paths    []string
	Warnings []string
}

type fileSet struct {
	paths   map[string]string
	sources map[string]string
	order   []string
	missing map[string]bool
}

func parseSource(name, source string) (*parsedFile, error) {
	handler := reporter.NewHandler(nil)
	node, err := parser.Parse(name, strings.NewReader(source), handler)
	if err != nil {
		return nil, err
	}
	result, err := parser.ResultFromAST(node, true, handler)
	if err != nil {
		return nil, err
	}
	return &parsedFile{source: source, ast: node, proto: result.FileDescriptorProto()}, nil
}

func (t *Tree) parse(file string) (*parsedFile, error) {
	if found, ok := t.parsed[file]; ok {
		return found, nil
	}
	data, err := t.Read(file)
	if err != nil {
		return nil, err
	}
	if len(data) > maxFileBytes {
		return nil, fmt.Errorf("%s is larger than %d MB", file, maxFileBytes>>20)
	}
	found, err := parseSource(path.Base(file), string(data))
	if err != nil {
		return nil, err
	}
	if t.parsed == nil {
		t.parsed = map[string]*parsedFile{}
	}
	t.parsed[file] = found
	return found, nil
}

func (t *Tree) Outline(file string) (Outline, error) {
	found, err := t.parse(file)
	if err != nil {
		return Outline{}, err
	}
	outline := Outline{Package: found.proto.GetPackage(), Messages: len(found.proto.GetMessageType())}
	for _, service := range found.proto.GetService() {
		outline.Services = append(outline.Services, service.GetName())
		outline.Methods += len(service.GetMethod())
	}
	return outline, nil
}

func Title(outline Outline, file string) string {
	switch {
	case len(outline.Services) == 1 && outline.Package != "":
		return outline.Package + "." + outline.Services[0]
	case len(outline.Services) == 1:
		return outline.Services[0]
	case len(outline.Services) > 1 && outline.Package != "":
		return outline.Package
	}
	return strings.TrimSuffix(path.Base(file), path.Ext(file))
}

func parents(dir string) []string {
	dirs := []string{dir}
	for range maxParents {
		if dir == "." || dir == "/" {
			break
		}
		dir = path.Dir(dir)
		dirs = append(dirs, dir)
	}
	return dirs
}

func (t *Tree) declaredRoots(dir string) []string {
	if roots, ok := t.bufRoots[dir]; ok {
		return roots
	}
	var roots []string
	read := func(name string, into any) bool {
		file := path.Join(dir, name)
		if !t.Exists(file) {
			return false
		}
		data, err := t.Read(file)
		return err == nil && len(data) <= maxFileBytes && yaml.Unmarshal(data, into) == nil
	}
	var work struct {
		Directories []string `yaml:"directories"`
	}
	if read("buf.work.yaml", &work) {
		for _, directory := range work.Directories {
			roots = append(roots, path.Join(dir, directory))
		}
	}
	var module struct {
		Modules []struct {
			Path string `yaml:"path"`
		} `yaml:"modules"`
	}
	if read("buf.yaml", &module) {
		for _, entry := range module.Modules {
			roots = append(roots, path.Join(dir, entry.Path))
		}
	}
	if t.bufRoots == nil {
		t.bufRoots = map[string][]string{}
	}
	t.bufRoots[dir] = roots
	return roots
}

func (t *Tree) locate(root, from, fromName, name string) (string, error) {
	try := func(dir string) string {
		candidate := path.Join(dir, name)
		if t.Exists(candidate) {
			return candidate
		}
		return ""
	}
	if fromName != "" && strings.HasSuffix("/"+from, "/"+fromName) {
		if found := try(strings.TrimSuffix(strings.TrimSuffix(from, fromName), "/")); found != "" {
			return found, nil
		}
	}
	dirs := parents(path.Dir(from))
	if from != root {
		dirs = append(dirs, parents(path.Dir(root))...)
	}
	for _, dir := range dirs {
		if found := try(dir); found != "" {
			return found, nil
		}
	}
	for _, dir := range t.Roots {
		if found := try(dir); found != "" {
			return found, nil
		}
	}
	for _, parent := range dirs {
		for _, dir := range t.declaredRoots(parent) {
			if found := try(dir); found != "" {
				return found, nil
			}
		}
	}
	if t.Find == nil {
		return "", nil
	}
	matches := nearest(from, t.Find(name))
	switch {
	case len(matches) == 1:
		return matches[0], nil
	case len(matches) > 1:
		sort.Strings(matches)
		listed := strings.Join(matches[:min(len(matches), maxListed)], ", ")
		return "", fmt.Errorf("%s imports %s, and several files match it: %s. Set the import paths of the source", path.Base(from), name, listed)
	}
	return "", nil
}

func nearest(from string, matches []string) []string {
	if len(matches) < 2 {
		return matches
	}
	shared := func(file string) int {
		left, right := strings.Split(path.Dir(from), "/"), strings.Split(path.Dir(file), "/")
		count := 0
		for count < len(left) && count < len(right) && left[count] == right[count] {
			count++
		}
		return count
	}
	best := 0
	var closest []string
	for _, match := range matches {
		switch count := shared(match); {
		case count > best:
			best, closest = count, []string{match}
		case count == best && best > 0:
			closest = append(closest, match)
		}
	}
	if len(closest) == 1 {
		return closest
	}
	return matches
}

func (t *Tree) collect(root string) (*fileSet, error) {
	set := &fileSet{paths: map[string]string{}, sources: map[string]string{}, missing: map[string]bool{}}
	type step struct{ file, name string }
	queue := []step{{root, ""}}
	for len(queue) > 0 {
		current := queue[0]
		queue = queue[1:]
		var parsed *parsedFile
		var err error
		if current.file == "" {
			parsed, err = parseSource(current.name, set.sources[current.name])
		} else {
			parsed, err = t.parse(current.file)
		}
		if err != nil {
			return nil, err
		}
		if current.name != "" {
			set.sources[current.name] = parsed.source
		}
		for _, name := range parsed.proto.GetDependency() {
			if _, known := set.sources[name]; known || set.missing[name] || standard(name) {
				continue
			}
			if !filepath.IsLocal(filepath.FromSlash(name)) || strings.Contains(name, `\`) {
				return nil, fmt.Errorf("%s imports %q, which is not a relative path", path.Base(root), name)
			}
			file := ""
			if current.file != "" {
				if file, err = t.locate(root, current.file, current.name, name); err != nil {
					return nil, err
				}
			}
			if file == root {
				return nil, fmt.Errorf("%s imports itself through %s", path.Base(root), name)
			}
			if file == "" {
				data, err := bundled.ReadFile(name)
				if err != nil {
					set.missing[name] = true
					continue
				}
				set.sources[name] = string(data)
			} else {
				set.sources[name] = ""
				set.paths[name] = file
			}
			set.order = append(set.order, name)
			if len(set.order) > maxFiles {
				return nil, fmt.Errorf("%s imports more than %d files", path.Base(root), maxFiles)
			}
			queue = append(queue, step{file, name})
		}
	}
	return set, nil
}

func standard(name string) bool {
	return strings.HasPrefix(name, "google/protobuf/")
}

func (t *Tree) Load(root string) (*Set, error) {
	found, err := t.collect(root)
	if err != nil {
		return nil, err
	}
	rootFile, err := t.parse(root)
	if err != nil {
		return nil, err
	}
	base := path.Base(root)
	if _, taken := found.sources[base]; taken {
		base = strings.TrimSuffix(base, path.Ext(base)) + "-spec.proto"
	}
	set := &Set{Root: root, RootName: base, Source: rootFile.source, Files: found.sources, Paths: []string{root}}
	for _, name := range found.order {
		if file := found.paths[name]; file != "" {
			set.Paths = append(set.Paths, file)
		}
	}
	if len(found.missing) == 0 {
		return set, nil
	}
	set.Source = withoutMissing(rootFile, found.missing)
	for name, source := range set.Files {
		parsed, err := parseSource(name, source)
		if err != nil {
			return nil, err
		}
		set.Files[name] = withoutMissing(parsed, found.missing)
	}
	names := make([]string, 0, len(found.missing))
	for name := range found.missing {
		names = append(names, name)
	}
	slices.Sort(names)
	set.Warnings = append(set.Warnings, fmt.Sprintf("Not found: %s. Options that come from %s are ignored.", strings.Join(names, ", "), map[bool]string{true: "it", false: "them"}[len(names) == 1]))
	return set, nil
}

type span struct {
	start, end int
	text       string
}

func withoutMissing(file *parsedFile, missing map[string]bool) string {
	uses := false
	for _, name := range file.proto.GetDependency() {
		uses = uses || missing[name]
	}
	if !uses {
		return file.source
	}
	var spans []span
	cut := func(node ast.Node, text string) {
		info := file.ast.NodeInfo(node)
		start := info.Start().Offset
		spans = append(spans, span{start: start, end: start + len(info.RawText()), text: text})
	}
	custom := func(option *ast.OptionNode) bool {
		return len(option.Name.Parts) > 0 && option.Name.Parts[0].Open != nil
	}
	_ = ast.Walk(file.ast, &ast.SimpleVisitor{
		DoVisitImportNode: func(node *ast.ImportNode) error {
			if missing[node.Name.AsString()] {
				cut(node, "")
			}
			return nil
		},
		DoVisitOptionNode: func(node *ast.OptionNode) error {
			if node.Keyword != nil && custom(node) {
				cut(node, "")
			}
			return nil
		},
		DoVisitCompactOptionsNode: func(node *ast.CompactOptionsNode) error {
			var kept []string
			for _, option := range node.Options {
				if !custom(option) {
					kept = append(kept, file.ast.NodeInfo(option).RawText())
				}
			}
			switch {
			case len(kept) == len(node.Options):
			case len(kept) == 0:
				cut(node, "")
			default:
				cut(node, "["+strings.Join(kept, ", ")+"]")
			}
			return nil
		},
	})
	sort.Slice(spans, func(i, j int) bool { return spans[i].start < spans[j].start })
	var out strings.Builder
	at := 0
	for _, part := range spans {
		if part.start < at {
			continue
		}
		out.WriteString(file.source[at:part.start])
		out.WriteString(part.text)
		out.WriteString(strings.Repeat("\n", max(0, strings.Count(file.source[part.start:part.end], "\n")-strings.Count(part.text, "\n"))))
		at = part.end
	}
	out.WriteString(file.source[at:])
	return out.String()
}
