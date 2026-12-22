package api

import (
	"context"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/protospec"
)

const (
	apiSpecKindProto      = "proto"
	apiSpecKindAsyncAPI   = "asyncapi"
	apiSpecCompileTimeout = 30 * time.Second
	apiSpecMaxProtoFiles  = 5000
	apiSpecMaxProtoLog    = 100
	apiSpecCommitLength   = 12
)

var apiSpecCommitPattern = regexp.MustCompile(`^[0-9a-f]{7,64}$`)

type apiSpecDocument struct {
	kind     string
	content  string
	title    string
	version  string
	files    []string
	warnings []string
	protos   *protospec.Set
}

func isProtoSpecPath(name string) bool {
	return strings.EqualFold(path.Ext(filepath.ToSlash(strings.TrimSpace(name))), ".proto")
}

func protoSpecDocument(root string, tree *protospec.Tree) (apiSpecDocument, error) {
	set, err := tree.Load(root)
	if err != nil {
		return apiSpecDocument{}, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), apiSpecCompileTimeout)
	defer cancel()
	content, title, err := set.Document(ctx)
	if err != nil {
		return apiSpecDocument{}, err
	}
	return apiSpecDocument{kind: apiSpecKindProto, content: string(content), title: title, files: set.Paths, warnings: set.Warnings, protos: set}, nil
}

func bundledSpecDocument(name string, read apiSpecFileReader, allowParent bool) (apiSpecDocument, error) {
	bundle, err := bundleAPISpecWith(name, read, allowParent)
	if err != nil {
		return apiSpecDocument{}, err
	}
	content, err := apiSpecJSON(bundle.root)
	if err != nil {
		return apiSpecDocument{}, err
	}
	title, version := apiSpecInfo(bundle.root)
	return apiSpecDocument{kind: apiSpecKind(bundle.root), content: string(content), title: title, version: version, files: bundle.files, warnings: bundle.warnings}, nil
}

func gitProtoTree(dir, commit string, roots []string) (*protospec.Tree, error) {
	entries, err := apiSpecTree(dir, commit)
	if err != nil {
		return nil, err
	}
	names := make([]string, len(entries))
	for i, entry := range entries {
		names[i] = entry.path
	}
	return listedProtoTree(names, apiSpecBlobReader(dir, commit, map[string][]byte{}), roots), nil
}

func listedProtoTree(names []string, read apiSpecFileReader, roots []string) *protospec.Tree {
	known := make(map[string]bool, len(names))
	byBase := map[string][]string{}
	for _, name := range names {
		known[name] = true
		if isProtoSpecPath(name) {
			byBase[path.Base(name)] = append(byBase[path.Base(name)], name)
		}
	}
	return &protospec.Tree{
		Read:   read,
		Exists: func(name string) bool { return known[path.Clean(name)] },
		Find: func(name string) []string {
			var found []string
			for _, candidate := range byBase[path.Base(name)] {
				if strings.HasSuffix(candidate, "/"+name) {
					found = append(found, candidate)
				}
			}
			return found
		},
		Roots: roots,
	}
}

func localProtoTree(volume string, roots []string) *protospec.Tree {
	target := func(name string) string {
		return filepath.Join(volume+string(filepath.Separator), filepath.FromSlash(name))
	}
	return &protospec.Tree{
		Read: func(name string) ([]byte, error) { return readAPISpecDiskFile(target(name), path.Base(name)) },
		Exists: func(name string) bool {
			info, err := os.Stat(target(name))
			return err == nil && info.Mode().IsRegular()
		},
		Roots: roots,
	}
}

func readAPISpecDiskFile(target, label string) ([]byte, error) {
	info, err := os.Stat(target)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, fmt.Errorf("the file %s does not exist", label)
		}
		return nil, err
	}
	if info.IsDir() {
		return nil, fmt.Errorf("%s is a folder", label)
	}
	if info.Size() > maxTextFileReadSize {
		return nil, fmt.Errorf("%s is larger than %d MB", label, maxTextFileReadSize/(1024*1024))
	}
	return os.ReadFile(target)
}

func volumePath(absolute string) string {
	return strings.TrimPrefix(filepath.ToSlash(strings.TrimPrefix(absolute, filepath.VolumeName(absolute))), "/")
}

func localProtoRoots(root string, paths []string) []string {
	var roots []string
	for _, value := range paths {
		if resolved := resolveRequestFilePath(root, value); resolved != "" {
			roots = append(roots, volumePath(resolved))
		}
	}
	return roots
}

func readLocalSpecDocument(absolute string, protoRoots []string) (apiSpecDocument, error) {
	if isProtoSpecPath(absolute) {
		document, err := protoSpecDocument(volumePath(absolute), localProtoTree(filepath.VolumeName(absolute), protoRoots))
		for i, file := range document.files {
			if relative, relErr := filepath.Rel(filepath.Dir(absolute), filepath.Join(filepath.VolumeName(absolute)+string(filepath.Separator), filepath.FromSlash(file))); relErr == nil {
				document.files[i] = filepath.ToSlash(relative)
			}
		}
		return document, err
	}
	base := filepath.Base(absolute)
	dir := filepath.Dir(absolute)
	return bundledSpecDocument(base, func(name string) ([]byte, error) {
		data, err := readAPISpecDiskFile(filepath.Join(dir, filepath.FromSlash(name)), name)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", base, err)
		}
		return data, nil
	}, true)
}

func apiSpecSkippedFolder(name string, more ...string) bool {
	skipped := append([]string{"node_modules", "vendor", "target", "build", "dist"}, more...)
	for _, part := range strings.Split(strings.ToLower(name), "/") {
		if strings.HasPrefix(part, ".") {
			return true
		}
		for _, folder := range skipped {
			if part == folder {
				return true
			}
		}
	}
	return false
}

func apiSpecProtoCandidate(name string) bool {
	return isProtoSpecPath(name) && !apiSpecSkippedFolder(name, "third_party", "third-party")
}

func protoSpecCandidates(names []string, tree *protospec.Tree) []APISpecCandidate {
	importedBy := map[string]int{}
	var candidates []APISpecCandidate
	for _, name := range names {
		candidate := APISpecCandidate{Path: name, Kind: apiSpecKindProto}
		outline, err := tree.Outline(name)
		if err != nil {
			candidate.Error = err.Error()
			candidates = append(candidates, candidate)
			continue
		}
		candidate.Title = protospec.Title(outline, name)
		candidate.Services, candidate.Operations, candidate.Messages = len(outline.Services), outline.Methods, outline.Messages
		set, err := tree.Load(name)
		if err != nil {
			candidate.Error = err.Error()
		} else {
			candidate.RefFiles = len(set.Paths) - 1
			for _, file := range set.Paths[1:] {
				importedBy[file]++
			}
		}
		candidates = append(candidates, candidate)
	}
	for i := range candidates {
		candidates[i].ReferencedBy = importedBy[candidates[i].Path]
	}
	return candidates
}
