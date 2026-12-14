package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func readAPISpecLocalFile(root, source string) APISpecReadResult {
	file := readOpenAPISourceFile(root, source)
	if file.Error != "" {
		return APISpecReadResult{Error: file.Error}
	}
	return bundleLocalAPISpec(file.Path, file.Content)
}

func bundleLocalAPISpec(absPath, content string) APISpecReadResult {
	node, err := parseAPISpecNode([]byte(content))
	if err != nil {
		return APISpecReadResult{Error: fmt.Sprintf("%s: %v", filepath.Base(absPath), err)}
	}
	title, version := apiSpecInfo(node)
	if !apiSpecHasExternalRefs(node) {
		return APISpecReadResult{Content: content, Title: title, Version: version, Files: []string{filepath.Base(absPath)}}
	}
	dir := filepath.Dir(absPath)
	base := filepath.Base(absPath)
	reader := func(rel string) ([]byte, error) {
		if rel == base {
			return []byte(content), nil
		}
		target := filepath.Join(dir, filepath.FromSlash(rel))
		info, err := os.Stat(target)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return nil, fmt.Errorf("%s: the file %s does not exist", base, rel)
			}
			return nil, err
		}
		if info.IsDir() {
			return nil, fmt.Errorf("%s: %s is a folder", base, rel)
		}
		if info.Size() > maxTextFileReadSize {
			return nil, fmt.Errorf("%s is larger than %d MB", rel, maxTextFileReadSize/(1024*1024))
		}
		return os.ReadFile(target)
	}
	bundle, err := bundleAPISpecWith(base, reader, true)
	if err != nil {
		return APISpecReadResult{Error: err.Error()}
	}
	data, err := apiSpecJSON(bundle.root)
	if err != nil {
		return APISpecReadResult{Error: err.Error()}
	}
	title, version = apiSpecInfo(bundle.root)
	files := make([]string, len(bundle.files))
	for i, file := range bundle.files {
		files[i] = path.Clean(file)
	}
	return APISpecReadResult{Content: string(data), Title: title, Version: version, Files: files, Warnings: bundle.warnings}
}

func (a *App) InspectAPISpecRepo(repo, branch string, fetch bool) APISpecRepoInfo {
	return defaultAPISpecRepos.inspect(repo, branch, fetch)
}

func (a *App) FetchAPISpecRepo(repo string) APISpecVersionsResult {
	fetchedAt, err := defaultAPISpecRepos.fetch(repo)
	if err != nil {
		return APISpecVersionsResult{Error: err.Error()}
	}
	return APISpecVersionsResult{FetchedAt: fetchedAt}
}

func (a *App) ListAPISpecVersions(location APISpecLocation) APISpecVersionsResult {
	return defaultAPISpecRepos.versions(location)
}

func (a *App) ReadAPISpec(location APISpecLocation) APISpecReadResult {
	return defaultAPISpecRepos.read(location)
}

func (a *App) ReadAPISpecFile(source string) APISpecReadResult {
	if strings.TrimSpace(source) == "" {
		return APISpecReadResult{Error: "the spec path is empty"}
	}
	return readAPISpecLocalFile(fileWorkspaceStorePath(), source)
}

type workspaceAPISpecSource struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	Git             string  `json:"git"`
	URL             string  `json:"url"`
	File            string  `json:"file"`
	Follow          string  `json:"follow"`
	Branch          string  `json:"branch"`
	Headers         []cliKV `json:"headers"`
	SkipTLSVerified bool    `json:"skipTlsVerification"`
}

type workspaceAPISpec struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Source  string `json:"source"`
	Path    string `json:"path"`
	Version string `json:"version"`
}

type workspaceAPISpecs struct {
	Sources []workspaceAPISpecSource `json:"sources"`
	Specs   []workspaceAPISpec       `json:"specs"`
}

func workspaceAPISpecsOf(workspaces []map[string]any, workspaceID string) (workspaceAPISpecs, error) {
	for _, workspace := range workspaces {
		if stringValue(workspace, "id") != workspaceID {
			continue
		}
		raw, ok := workspace["apiSpecs"]
		if !ok || raw == nil {
			return workspaceAPISpecs{}, nil
		}
		data, err := json.Marshal(raw)
		if err != nil {
			return workspaceAPISpecs{}, err
		}
		var specs workspaceAPISpecs
		if err := json.Unmarshal(data, &specs); err != nil {
			return workspaceAPISpecs{}, fmt.Errorf("the workspace API specs are not valid: %v", err)
		}
		return specs, nil
	}
	return workspaceAPISpecs{}, fmt.Errorf("workspace %q was not found", workspaceID)
}

func readWorkspaceAPISpec(ctx context.Context, root string, workspaces []map[string]any, workspaceID, specID string, values map[string]string, opts openAPICheckOptions) (string, string, error) {
	specs, err := workspaceAPISpecsOf(workspaces, workspaceID)
	if err != nil {
		return "", specID, err
	}
	var spec *workspaceAPISpec
	for i := range specs.Specs {
		if specs.Specs[i].ID == specID {
			spec = &specs.Specs[i]
		}
	}
	if spec == nil {
		return "", specID, fmt.Errorf("the API spec %q linked to this collection is not in the workspace", specID)
	}
	var source *workspaceAPISpecSource
	for i := range specs.Sources {
		if specs.Sources[i].ID == spec.Source {
			source = &specs.Sources[i]
		}
	}
	if source == nil {
		return "", specID, fmt.Errorf("the source of the API spec %q is not in the workspace", spec.Name)
	}
	switch {
	case strings.TrimSpace(source.Git) != "":
		if _, err := defaultAPISpecRepos.fetch(source.Git); err != nil {
			return "", source.Git, err
		}
		location := APISpecLocation{Repo: source.Git, Follow: source.Follow, Branch: source.Branch, Path: spec.Path, Version: spec.Version}
		result := defaultAPISpecRepos.read(location)
		where := source.Git + " " + spec.Path
		if result.Version != "" {
			where += " " + result.Version
		}
		if result.Error != "" {
			return "", where, errors.New(result.Error)
		}
		return result.Content, where, nil
	case strings.TrimSpace(source.File) != "":
		result := readAPISpecLocalFile(root, source.File)
		if result.Error != "" {
			return "", source.File, errors.New(result.Error)
		}
		return result.Content, source.File, nil
	case strings.TrimSpace(source.URL) != "":
		return fetchOpenAPISource(ctx, root, &cliOpenAPISource{Source: source.URL, Headers: source.Headers, SkipTLSVerification: source.SkipTLSVerified}, values, opts.insecure, opts.client)
	}
	return "", specID, fmt.Errorf("the source of the API spec %q has no address", spec.Name)
}
