package api

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

const apiSpecMaxFolderEntries = 20000

type APISpecFolderInfo struct {
	Path       string             `json:"path"`
	Candidates []APISpecCandidate `json:"candidates"`
	Truncated  bool               `json:"truncated,omitempty"`
	Error      string             `json:"error,omitempty"`
}

func (a *App) InspectAPISpecFolder(source string) APISpecFolderInfo {
	return inspectAPISpecFolder(fileWorkspaceStorePath(), source)
}

func inspectAPISpecFolder(root, source string) APISpecFolderInfo {
	dir, err := resolveOpenAPISourcePath(root, source)
	if err != nil {
		return APISpecFolderInfo{Error: err.Error()}
	}
	info := APISpecFolderInfo{Path: dir}
	stat, err := os.Stat(dir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			info.Error = fmt.Sprintf("%s does not exist", source)
		} else {
			info.Error = err.Error()
		}
		return info
	}
	if !stat.IsDir() {
		info.Error = fmt.Sprintf("%s is a file, not a folder", source)
		return info
	}
	names, protos, truncated, err := apiSpecFolderFiles(dir)
	if err != nil {
		info.Error = err.Error()
		return info
	}
	info.Truncated = truncated
	cache := map[string][]byte{}
	for _, name := range names {
		if data, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(name))); err == nil {
			cache[name] = data
		}
	}
	reader := apiSpecFolderReader(dir, cache)
	info.Candidates = apiSpecCandidates(names, cache, func(name string) (apiSpecBundle, error) {
		return bundleAPISpecWith(name, reader, true)
	})
	info.Candidates = append(info.Candidates, folderProtoCandidates(dir, protos)...)
	for i := range info.Candidates {
		candidate := &info.Candidates[i]
		abs := filepath.Join(dir, filepath.FromSlash(candidate.Path))
		candidate.File = apiSpecRelativeFilePath(root, abs)
		if candidate.File == "" {
			candidate.File = abs
		}
	}
	return info
}

func folderProtoCandidates(dir string, names []string) []APISpecCandidate {
	base := volumePath(dir)
	absolute := make([]string, len(names))
	for i, name := range names {
		absolute[i] = path.Join(base, name)
	}
	candidates := protoSpecCandidates(absolute, localProtoTree(filepath.VolumeName(dir), nil))
	for i := range candidates {
		candidates[i].Path = names[i]
	}
	return candidates
}

func apiSpecFolderFiles(dir string) ([]string, []string, bool, error) {
	var names, protos []string
	visited := 0
	truncated := false
	err := filepath.WalkDir(dir, func(current string, entry fs.DirEntry, err error) error {
		if err != nil {
			if current == dir {
				return err
			}
			if entry != nil && entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if current == dir {
			return nil
		}
		visited++
		if visited > apiSpecMaxFolderEntries {
			truncated = true
			return filepath.SkipAll
		}
		rel, err := filepath.Rel(dir, current)
		if err != nil {
			return nil
		}
		rel = filepath.ToSlash(rel)
		if entry.IsDir() {
			if !apiSpecScanCandidate(rel + "/x.yaml") {
				return filepath.SkipDir
			}
			return nil
		}
		proto := apiSpecProtoCandidate(rel)
		if !entry.Type().IsRegular() || !proto && !apiSpecScanCandidate(rel) {
			return nil
		}
		if info, err := entry.Info(); err != nil || info.Size() > apiSpecMaxScanFileSize {
			return nil
		}
		if proto {
			if len(protos) < apiSpecMaxProtoFiles {
				protos = append(protos, rel)
			} else {
				truncated = true
			}
			return nil
		}
		if len(names) >= apiSpecMaxScanFiles {
			truncated = true
			return nil
		}
		names = append(names, rel)
		return nil
	})
	return names, protos, truncated, err
}

func apiSpecFolderReader(dir string, cache map[string][]byte) apiSpecFileReader {
	return func(rel string) ([]byte, error) {
		rel = path.Clean(rel)
		if data, ok := cache[rel]; ok {
			return data, nil
		}
		target := filepath.Join(dir, filepath.FromSlash(rel))
		info, err := os.Stat(target)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return nil, fmt.Errorf("the file %s does not exist", strings.TrimPrefix(rel, "./"))
			}
			return nil, err
		}
		if info.IsDir() {
			return nil, fmt.Errorf("%s is a folder", rel)
		}
		if info.Size() > maxTextFileReadSize {
			return nil, fmt.Errorf("%s is larger than %d MB", rel, maxTextFileReadSize/(1024*1024))
		}
		data, err := os.ReadFile(target)
		if err != nil {
			return nil, err
		}
		cache[rel] = data
		return data, nil
	}
}
