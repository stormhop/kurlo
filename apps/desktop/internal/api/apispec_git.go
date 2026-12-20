package api

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	apiSpecFollowVersion   = "version"
	apiSpecFollowTag       = "tag"
	apiSpecFollowBranch    = "branch"
	apiSpecCacheDirName    = "api-spec-cache"
	apiSpecFetchedFile     = "kurlo-fetched"
	apiSpecNetworkTimeout  = 5 * time.Minute
	apiSpecLocalTimeout    = time.Minute
	apiSpecMaxScanFiles    = 400
	apiSpecMaxScanFileSize = 8 << 20
	apiSpecMaxHistory      = 1000
)

type APISpecLocation struct {
	Repo    string `json:"repo"`
	Follow  string `json:"follow"`
	Branch  string `json:"branch"`
	Path    string `json:"path"`
	Version string `json:"version"`
}

type APISpecCandidate struct {
	Path          string `json:"path"`
	File          string `json:"file,omitempty"`
	Kind          string `json:"kind"`
	Title         string `json:"title,omitempty"`
	Version       string `json:"version,omitempty"`
	FormatVersion string `json:"formatVersion,omitempty"`
	Operations    int    `json:"operations"`
	Webhooks      int    `json:"webhooks"`
	RefFiles      int    `json:"refFiles"`
	ReferencedBy  int    `json:"referencedBy"`
	Error         string `json:"error,omitempty"`
}

type APISpecRepoInfo struct {
	Repo          string             `json:"repo"`
	DefaultBranch string             `json:"defaultBranch"`
	Branch        string             `json:"branch"`
	Tag           string             `json:"tag,omitempty"`
	Commit        string             `json:"commit"`
	Branches      []string           `json:"branches"`
	Tags          []string           `json:"tags"`
	Candidates    []APISpecCandidate `json:"candidates"`
	FetchedAt     int64              `json:"fetchedAt"`
	Truncated     bool               `json:"truncated,omitempty"`
	Error         string             `json:"error,omitempty"`
}

type APISpecVersion struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
	Date    string `json:"date"`
	Latest  bool   `json:"latest,omitempty"`
}

type APISpecVersionsResult struct {
	Follow    string           `json:"follow"`
	Versions  []APISpecVersion `json:"versions"`
	Head      string           `json:"head"`
	FetchedAt int64            `json:"fetchedAt"`
	Error     string           `json:"error,omitempty"`
}

type APISpecReadResult struct {
	Content   string   `json:"content"`
	Title     string   `json:"title"`
	Version   string   `json:"version"`
	Ref       string   `json:"ref"`
	Commit    string   `json:"commit"`
	Date      string   `json:"date"`
	Files     []string `json:"files"`
	Warnings  []string `json:"warnings,omitempty"`
	FetchedAt int64    `json:"fetchedAt"`
	Error     string   `json:"error,omitempty"`
}

type apiSpecRepos struct {
	root  func() string
	mu    sync.Mutex
	locks map[string]*sync.Mutex
}

var defaultAPISpecRepos = &apiSpecRepos{root: func() string { return filepath.Join(requestStoreDir(), apiSpecCacheDirName) }}

type apiSpecGitError struct {
	message string
}

func (e *apiSpecGitError) Error() string { return e.message }

func normalizeAPISpecRepo(repo string) (string, error) {
	repo = strings.TrimSpace(repo)
	if repo == "" {
		return "", errors.New("enter the repository address")
	}
	if strings.HasPrefix(repo, "-") || strings.ContainsAny(repo, "\x00\r\n") {
		return "", fmt.Errorf("%q is not a repository address", repo)
	}
	if strings.HasPrefix(strings.ToLower(repo), "ext::") || strings.HasPrefix(strings.ToLower(repo), "fd::") {
		return "", fmt.Errorf("%q is not a repository address Kurlo can fetch", repo)
	}
	return repo, nil
}

func normalizeAPISpecFollow(follow string) string {
	switch strings.TrimSpace(follow) {
	case apiSpecFollowTag:
		return apiSpecFollowTag
	case apiSpecFollowBranch:
		return apiSpecFollowBranch
	}
	return apiSpecFollowVersion
}

func validAPISpecRefName(name string) bool {
	if name == "" || strings.HasPrefix(name, "-") || strings.HasPrefix(name, "/") || strings.HasSuffix(name, "/") || strings.HasSuffix(name, ".lock") || strings.Contains(name, "..") || strings.Contains(name, "//") || strings.Contains(name, "@{") {
		return false
	}
	for _, r := range name {
		if r < 0x20 || r == 0x7f || strings.ContainsRune(" ~^:?*[\\", r) {
			return false
		}
	}
	return true
}

func cleanAPISpecPath(value string) (string, error) {
	value = strings.TrimSpace(strings.ReplaceAll(value, "\\", "/"))
	value = strings.TrimPrefix(value, "./")
	if value == "" {
		return "", errors.New("the spec path is empty")
	}
	cleaned := path.Clean(value)
	if strings.HasPrefix(cleaned, "/") || cleaned == ".." || strings.HasPrefix(cleaned, "../") || strings.HasPrefix(cleaned, "-") || strings.ContainsAny(cleaned, "\x00\r\n") {
		return "", fmt.Errorf("%q is not a path inside the repository", value)
	}
	return cleaned, nil
}

func (r *apiSpecRepos) dir(repo string) string {
	sum := sha256.Sum256([]byte(repo))
	return filepath.Join(r.root(), hex.EncodeToString(sum[:])[:24])
}

func (r *apiSpecRepos) lock(repo string) func() {
	r.mu.Lock()
	if r.locks == nil {
		r.locks = map[string]*sync.Mutex{}
	}
	lock := r.locks[repo]
	if lock == nil {
		lock = &sync.Mutex{}
		r.locks[repo] = lock
	}
	r.mu.Unlock()
	lock.Lock()
	return lock.Unlock
}

func apiSpecGit(dir string, timeout time.Duration, stdin io.Reader, args ...string) ([]byte, error) {
	gitPath, err := lookupGitExecutable()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	full := []string{"-c", "core.quotePath=false", "-c", "protocol.version=2", "-c", "advice.detachedHead=false"}
	full = append(full, gitAuthGlobalArgs()...)
	if dir != "" {
		full = append(full, "-C", dir)
	}
	full = append(full, args...)
	cmd := exec.CommandContext(ctx, gitPath, full...)
	hideCmdWindow(cmd)
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "GIT_ASKPASS=", "SSH_ASKPASS=", "GCM_INTERACTIVE=never")
	if stdin != nil {
		cmd.Stdin = stdin
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	runErr := cmd.Run()
	if ctx.Err() == context.DeadlineExceeded {
		return nil, &apiSpecGitError{message: "Git took too long to answer. Check the network and try again."}
	}
	if runErr != nil {
		output := strings.TrimSpace(stderr.String())
		if message := gitUnavailableMessage(output, runErr); message != "" {
			return nil, &apiSpecGitError{message: message}
		}
		return nil, &apiSpecGitError{message: friendlyAPISpecGitError(output)}
	}
	return stdout.Bytes(), nil
}

func friendlyAPISpecGitError(output string) string {
	lower := strings.ToLower(output)
	switch {
	case strings.Contains(lower, "could not resolve host") || strings.Contains(lower, "could not resolve hostname") || strings.Contains(lower, "name or service not known"):
		return "Git could not reach the repository host. Check the address and the network."
	case strings.Contains(lower, "repository not found") || strings.Contains(lower, "does not appear to be a git repository") || strings.Contains(lower, "not found") && strings.Contains(lower, "repository"):
		return "The repository was not found, or your account cannot read it."
	case strings.Contains(lower, "authentication failed") || strings.Contains(lower, "permission denied") || strings.Contains(lower, "could not read username") || strings.Contains(lower, "could not read password") || strings.Contains(lower, "access denied") || strings.Contains(lower, "403"):
		return "Git could not sign in to the repository. Kurlo uses your own git access: an SSH key, a token saved in Kurlo's Git sign-in, or your credential helper. Read access is enough."
	case strings.Contains(lower, "host key verification failed"):
		return "The repository host is not in your known_hosts yet. Connect to it once with git or ssh in a terminal, then try again."
	}
	lines := strings.Split(output, "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		line := strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(lines[i], "fatal:"), "error:"))
		if line != "" {
			return "Git: " + line
		}
	}
	return "Git could not read the repository."
}

func (r *apiSpecRepos) fetchedAt(dir string) int64 {
	data, err := os.ReadFile(filepath.Join(dir, apiSpecFetchedFile))
	if err != nil {
		return 0
	}
	value, _ := strconv.ParseInt(strings.TrimSpace(string(data)), 10, 64)
	return value
}

func (r *apiSpecRepos) markFetched(dir string) int64 {
	now := time.Now().UnixMilli()
	_ = os.WriteFile(filepath.Join(dir, apiSpecFetchedFile), []byte(strconv.FormatInt(now, 10)), 0o600)
	return now
}

func apiSpecCacheReady(dir string) bool {
	info, err := os.Stat(filepath.Join(dir, "HEAD"))
	return err == nil && info.Mode().IsRegular()
}

func (r *apiSpecRepos) ensureLocked(repo string, fetch bool) (string, error) {
	dir := r.dir(repo)
	if apiSpecCacheReady(dir) {
		if fetch {
			if err := r.fetchLocked(dir); err != nil {
				return dir, err
			}
		}
		return dir, nil
	}
	if err := os.MkdirAll(r.root(), 0o700); err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp(r.root(), ".clone-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	target := filepath.Join(tmp, "repo")
	if _, err := apiSpecGit("", apiSpecNetworkTimeout, nil, "clone", "--bare", "--quiet", "--filter=blob:limit=1m", "--", repo, target); err != nil {
		return "", err
	}
	_ = os.RemoveAll(dir)
	if err := os.Rename(target, dir); err != nil {
		return "", err
	}
	_, _ = apiSpecGit(dir, apiSpecLocalTimeout, nil, "config", "remote.origin.fetch", "+refs/heads/*:refs/heads/*")
	r.markFetched(dir)
	return dir, nil
}

func (r *apiSpecRepos) fetchLocked(dir string) error {
	if _, err := apiSpecGit(dir, apiSpecNetworkTimeout, nil, "fetch", "--quiet", "--prune", "--force", "--filter=blob:limit=1m", "origin", "+refs/heads/*:refs/heads/*", "+refs/tags/*:refs/tags/*"); err != nil {
		return err
	}
	if out, err := apiSpecGit(dir, apiSpecNetworkTimeout, nil, "ls-remote", "--symref", "origin", "HEAD"); err == nil {
		for _, line := range strings.Split(string(out), "\n") {
			if rest, ok := strings.CutPrefix(line, "ref: "); ok {
				ref, _, _ := strings.Cut(rest, "\t")
				if strings.HasPrefix(ref, "refs/heads/") && validAPISpecRefName(strings.TrimPrefix(ref, "refs/heads/")) {
					_, _ = apiSpecGit(dir, apiSpecLocalTimeout, nil, "symbolic-ref", "HEAD", ref)
				}
			}
		}
	}
	r.markFetched(dir)
	return nil
}

func apiSpecDefaultBranch(dir string) string {
	out, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, "symbolic-ref", "--quiet", "HEAD")
	if err != nil {
		return ""
	}
	ref := strings.TrimSpace(string(out))
	branch := strings.TrimPrefix(ref, "refs/heads/")
	if branch == ref || !apiSpecRefExists(dir, "refs/heads/"+branch) {
		return ""
	}
	return branch
}

func apiSpecRefExists(dir, ref string) bool {
	_, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, "rev-parse", "--verify", "--quiet", ref+"^{commit}")
	return err == nil
}

func apiSpecBranches(dir string) []string {
	out, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, "for-each-ref", "--format=%(refname:short)", "refs/heads")
	if err != nil {
		return nil
	}
	var branches []string
	for _, line := range strings.Split(string(out), "\n") {
		if line = strings.TrimSpace(line); line != "" {
			branches = append(branches, line)
		}
	}
	return branches
}

type apiSpecTag struct {
	name   string
	commit string
	unix   int64
}

func apiSpecTags(dir string) []apiSpecTag {
	out, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, "for-each-ref", "--format=%(refname:short)%00%(objectname)%00%(*objectname)%00%(creatordate:unix)", "refs/tags")
	if err != nil {
		return nil
	}
	var tags []apiSpecTag
	for _, line := range strings.Split(string(out), "\n") {
		parts := strings.Split(line, "\x00")
		if len(parts) != 4 || parts[0] == "" {
			continue
		}
		commit := parts[1]
		if parts[2] != "" {
			commit = parts[2]
		}
		unix, _ := strconv.ParseInt(parts[3], 10, 64)
		tags = append(tags, apiSpecTag{name: parts[0], commit: commit, unix: unix})
	}
	sort.SliceStable(tags, func(i, j int) bool {
		if c := compareAPISpecVersions(tags[i].name, tags[j].name); c != 0 {
			return c > 0
		}
		return tags[i].unix > tags[j].unix
	})
	return tags
}

func apiSpecCommit(dir, ref string) (string, error) {
	out, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, "rev-parse", "--verify", "--quiet", ref+"^{commit}")
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

func apiSpecCommitDate(dir, commit string) string {
	out, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, "show", "-s", "--format=%cI", commit)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

type apiSpecTreeEntry struct {
	path string
	size int64
}

func apiSpecTree(dir, commit string) ([]apiSpecTreeEntry, error) {
	out, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, "ls-tree", "-r", "-z", "-l", "--full-tree", commit)
	if err != nil {
		return nil, err
	}
	var entries []apiSpecTreeEntry
	for _, record := range bytes.Split(out, []byte{0}) {
		meta, name, ok := bytes.Cut(record, []byte{'\t'})
		if !ok {
			continue
		}
		fields := strings.Fields(string(meta))
		if len(fields) < 4 || fields[1] != "blob" {
			continue
		}
		size, _ := strconv.ParseInt(fields[3], 10, 64)
		entries = append(entries, apiSpecTreeEntry{path: string(name), size: size})
	}
	return entries, nil
}

func apiSpecReadBlobs(dir string, specs []string) (map[string][]byte, error) {
	result := map[string][]byte{}
	if len(specs) == 0 {
		return result, nil
	}
	var input bytes.Buffer
	for _, spec := range specs {
		input.WriteString(spec)
		input.WriteByte('\n')
	}
	out, err := apiSpecGit(dir, apiSpecNetworkTimeout, &input, "cat-file", "--batch")
	if err != nil {
		return nil, err
	}
	reader := bufio.NewReader(bytes.NewReader(out))
	for _, spec := range specs {
		header, err := reader.ReadString('\n')
		if err != nil {
			return result, nil
		}
		fields := strings.Fields(header)
		if len(fields) < 3 || fields[1] != "blob" {
			continue
		}
		size, err := strconv.Atoi(fields[2])
		if err != nil || size < 0 {
			return result, nil
		}
		content := make([]byte, size)
		if _, err := io.ReadFull(reader, content); err != nil {
			return result, nil
		}
		_, _ = reader.ReadByte()
		result[spec] = content
	}
	return result, nil
}

func apiSpecBlobReader(dir, commit string, cache map[string][]byte) apiSpecFileReader {
	return func(rel string) ([]byte, error) {
		if data, ok := cache[rel]; ok {
			return data, nil
		}
		blobs, err := apiSpecReadBlobs(dir, []string{commit + ":" + rel})
		if err != nil {
			return nil, err
		}
		data, ok := blobs[commit+":"+rel]
		if !ok {
			return nil, fmt.Errorf("%s is not in the repository at %s", rel, shortAPISpecCommit(commit))
		}
		if len(data) > maxTextFileReadSize {
			return nil, fmt.Errorf("%s is larger than %d MB", rel, maxTextFileReadSize/(1024*1024))
		}
		cache[rel] = data
		return data, nil
	}
}

func shortAPISpecCommit(commit string) string {
	if len(commit) > 8 {
		return commit[:8]
	}
	return commit
}

func apiSpecScanCandidate(name string) bool {
	lower := strings.ToLower(name)
	if !(strings.HasSuffix(lower, ".yaml") || strings.HasSuffix(lower, ".yml") || strings.HasSuffix(lower, ".json")) {
		return false
	}
	for _, part := range strings.Split(lower, "/") {
		if part == "node_modules" || part == "vendor" || part == "target" || part == "build" || part == "dist" || strings.HasPrefix(part, ".") {
			return false
		}
	}
	base := path.Base(lower)
	return base != "package.json" && base != "package-lock.json" && base != "tsconfig.json" && base != "composer.json"
}

func (r *apiSpecRepos) inspect(repo, branch, tag string, fetch bool) APISpecRepoInfo {
	repo, err := normalizeAPISpecRepo(repo)
	if err != nil {
		return APISpecRepoInfo{Error: err.Error()}
	}
	unlock := r.lock(repo)
	defer unlock()
	info := APISpecRepoInfo{Repo: repo}
	dir, err := r.ensureLocked(repo, fetch)
	if err != nil {
		info.Error = err.Error()
		return info
	}
	info.FetchedAt = r.fetchedAt(dir)
	info.Branches = apiSpecBranches(dir)
	for _, tag := range apiSpecTags(dir) {
		info.Tags = append(info.Tags, tag.name)
	}
	info.DefaultBranch = apiSpecDefaultBranch(dir)
	if info.DefaultBranch == "" && len(info.Branches) > 0 {
		info.DefaultBranch = info.Branches[0]
	}
	info.Branch = strings.TrimSpace(branch)
	if info.Branch == "" {
		info.Branch = info.DefaultBranch
	}
	if info.Branch == "" {
		info.Error = "The repository has no branches yet."
		return info
	}
	if !validAPISpecRefName(info.Branch) {
		info.Error = fmt.Sprintf("%q is not a branch name", info.Branch)
		return info
	}
	info.Tag = strings.TrimSpace(tag)
	var commit string
	if info.Tag != "" {
		if !validAPISpecRefName(info.Tag) {
			info.Error = fmt.Sprintf("%q is not a tag name", info.Tag)
			return info
		}
		commit, err = apiSpecCommit(dir, "refs/tags/"+info.Tag)
		if err != nil {
			info.Error = fmt.Sprintf("The tag %s was not found in the repository.", info.Tag)
			return info
		}
	} else {
		commit, err = apiSpecCommit(dir, "refs/heads/"+info.Branch)
		if err != nil {
			info.Error = fmt.Sprintf("The branch %s was not found in the repository.", info.Branch)
			return info
		}
	}
	info.Commit = commit
	tree, err := apiSpecTree(dir, commit)
	if err != nil {
		info.Error = err.Error()
		return info
	}
	var names []string
	for _, entry := range tree {
		if !apiSpecScanCandidate(entry.path) || entry.size > apiSpecMaxScanFileSize {
			continue
		}
		if len(names) >= apiSpecMaxScanFiles {
			info.Truncated = true
			break
		}
		names = append(names, entry.path)
	}
	specs := make([]string, len(names))
	for i, name := range names {
		specs[i] = commit + ":" + name
	}
	blobs, err := apiSpecReadBlobs(dir, specs)
	if err != nil {
		info.Error = err.Error()
		return info
	}
	cache := map[string][]byte{}
	for _, name := range names {
		if data, ok := blobs[commit+":"+name]; ok {
			cache[name] = data
		}
	}
	info.Candidates = apiSpecCandidates(names, cache, func(name string) (apiSpecBundle, error) {
		return bundleAPISpec(name, apiSpecBlobReader(dir, commit, cache))
	})
	return info
}

func apiSpecCandidates(names []string, cache map[string][]byte, bundleOf func(name string) (apiSpecBundle, error)) []APISpecCandidate {
	var candidates []APISpecCandidate
	referencedBy := map[string]int{}
	candidateSet := map[string]bool{}
	for _, name := range names {
		data, ok := cache[name]
		if !ok {
			continue
		}
		node, err := parseAPISpecNode(data)
		if err != nil {
			continue
		}
		kind := apiSpecKind(node)
		if kind == "" {
			continue
		}
		title, version := apiSpecInfo(node)
		candidate := APISpecCandidate{Path: name, Kind: kind, Title: title, Version: version, FormatVersion: apiSpecFormatVersion(node), Operations: apiSpecOperationCount(node), Webhooks: apiSpecWebhookCount(node)}
		candidateSet[name] = true
		if kind != "asyncapi" {
			bundle, err := bundleOf(name)
			if err != nil {
				candidate.Error = err.Error()
			} else {
				candidate.RefFiles = len(bundle.files) - 1
				candidate.Operations = apiSpecOperationCount(bundle.root)
				candidate.Webhooks = apiSpecWebhookCount(bundle.root)
				for _, file := range bundle.files[1:] {
					referencedBy[file]++
				}
			}
		}
		candidates = append(candidates, candidate)
	}
	for i := range candidates {
		candidate := &candidates[i]
		if candidate.Kind == "asyncapi" || candidate.Error != "" || candidate.Operations > 0 || candidate.Webhooks > 0 || referencedBy[candidate.Path] == 0 {
			continue
		}
		candidate.Kind = "shared"
		candidate.ReferencedBy = referencedBy[candidate.Path]
	}
	var shared []string
	for file := range referencedBy {
		if !candidateSet[file] && file != ".." && !strings.HasPrefix(file, "../") {
			shared = append(shared, file)
		}
	}
	sort.Strings(shared)
	for _, file := range shared {
		candidates = append(candidates, APISpecCandidate{Path: file, Kind: "shared", ReferencedBy: referencedBy[file]})
	}
	return candidates
}

func (r *apiSpecRepos) fetch(repo string) (int64, error) {
	repo, err := normalizeAPISpecRepo(repo)
	if err != nil {
		return 0, err
	}
	unlock := r.lock(repo)
	defer unlock()
	dir, err := r.ensureLocked(repo, true)
	if err != nil {
		return 0, err
	}
	return r.fetchedAt(dir), nil
}

func (r *apiSpecRepos) prepare(loc APISpecLocation) (string, APISpecLocation, func(), error) {
	repo, err := normalizeAPISpecRepo(loc.Repo)
	if err != nil {
		return "", loc, func() {}, err
	}
	loc.Repo = repo
	loc.Follow = normalizeAPISpecFollow(loc.Follow)
	loc.Branch = strings.TrimSpace(loc.Branch)
	loc.Version = strings.TrimSpace(loc.Version)
	if loc.Path != "" {
		cleaned, err := cleanAPISpecPath(loc.Path)
		if err != nil {
			return "", loc, func() {}, err
		}
		loc.Path = cleaned
	}
	unlock := r.lock(repo)
	dir, err := r.ensureLocked(repo, false)
	if err != nil {
		unlock()
		return "", loc, func() {}, err
	}
	if loc.Branch == "" {
		loc.Branch = apiSpecDefaultBranch(dir)
	}
	if loc.Branch != "" && !validAPISpecRefName(loc.Branch) {
		unlock()
		return "", loc, func() {}, fmt.Errorf("%q is not a branch name", loc.Branch)
	}
	return dir, loc, unlock, nil
}

type apiSpecHistoryEntry struct {
	commit  string
	date    string
	version string
}

func apiSpecHistory(dir string, loc APISpecLocation) ([]apiSpecHistoryEntry, string, error) {
	head, err := apiSpecCommit(dir, "refs/heads/"+loc.Branch)
	if err != nil {
		return nil, "", fmt.Errorf("The branch %s was not found in the repository.", loc.Branch)
	}
	paths := []string{loc.Path}
	if bundle, err := bundleAPISpec(loc.Path, apiSpecBlobReader(dir, head, map[string][]byte{})); err == nil {
		paths = bundle.files
	}
	args := []string{"log", "--format=%H%x00%cI", "--max-count=" + strconv.Itoa(apiSpecMaxHistory), head, "--"}
	args = append(args, paths...)
	out, err := apiSpecGit(dir, apiSpecLocalTimeout, nil, args...)
	if err != nil {
		return nil, head, err
	}
	var entries []apiSpecHistoryEntry
	var specs []string
	for _, line := range strings.Split(string(out), "\n") {
		commit, date, ok := strings.Cut(strings.TrimSpace(line), "\x00")
		if !ok || commit == "" {
			continue
		}
		entries = append(entries, apiSpecHistoryEntry{commit: commit, date: date})
		specs = append(specs, commit+":"+loc.Path)
	}
	blobs, err := apiSpecReadBlobs(dir, specs)
	if err != nil {
		return nil, head, err
	}
	kept := entries[:0]
	for _, entry := range entries {
		data, ok := blobs[entry.commit+":"+loc.Path]
		if !ok {
			continue
		}
		if node, err := parseAPISpecNode(data); err == nil {
			_, entry.version = apiSpecInfo(node)
		}
		kept = append(kept, entry)
	}
	return kept, head, nil
}

func apiSpecVersionsFromHistory(history []apiSpecHistoryEntry) []APISpecVersion {
	seen := map[string]bool{}
	var versions []APISpecVersion
	for _, entry := range history {
		label := entry.version
		if label == "" {
			label = "(no version)"
		}
		if seen[label] {
			continue
		}
		seen[label] = true
		versions = append(versions, APISpecVersion{Version: label, Commit: entry.commit, Date: entry.date})
	}
	if len(versions) > 0 {
		versions[0].Latest = true
	}
	sort.SliceStable(versions, func(i, j int) bool {
		return compareAPISpecVersions(versions[i].Version, versions[j].Version) > 0
	})
	return versions
}

func (r *apiSpecRepos) versions(loc APISpecLocation) APISpecVersionsResult {
	dir, loc, unlock, err := r.prepare(loc)
	defer unlock()
	result := APISpecVersionsResult{Follow: normalizeAPISpecFollow(loc.Follow)}
	if err != nil {
		result.Error = err.Error()
		return result
	}
	result.FetchedAt = r.fetchedAt(dir)
	switch loc.Follow {
	case apiSpecFollowTag:
		for i, tag := range apiSpecTags(dir) {
			result.Versions = append(result.Versions, APISpecVersion{Version: tag.name, Commit: tag.commit, Date: time.Unix(tag.unix, 0).UTC().Format(time.RFC3339), Latest: i == 0})
		}
		if len(result.Versions) > 0 {
			result.Head = result.Versions[0].Version
		}
	case apiSpecFollowBranch:
		for _, branch := range apiSpecBranches(dir) {
			commit, err := apiSpecCommit(dir, "refs/heads/"+branch)
			if err != nil {
				continue
			}
			result.Versions = append(result.Versions, APISpecVersion{Version: branch, Commit: commit, Date: apiSpecCommitDate(dir, commit), Latest: branch == loc.Branch})
		}
		result.Head = loc.Branch
	default:
		if loc.Path == "" {
			result.Error = "the spec path is empty"
			return result
		}
		history, _, err := apiSpecHistory(dir, loc)
		if err != nil {
			result.Error = err.Error()
			return result
		}
		if len(history) == 0 {
			result.Error = fmt.Sprintf("%s is not on the branch %s.", loc.Path, loc.Branch)
			return result
		}
		result.Versions = apiSpecVersionsFromHistory(history)
		result.Head = history[0].version
	}
	return result
}

func (r *apiSpecRepos) read(loc APISpecLocation) APISpecReadResult {
	dir, loc, unlock, err := r.prepare(loc)
	defer unlock()
	if err != nil {
		return APISpecReadResult{Error: err.Error()}
	}
	if loc.Path == "" {
		return APISpecReadResult{Error: "the spec path is empty"}
	}
	result := APISpecReadResult{FetchedAt: r.fetchedAt(dir)}
	var commit string
	switch loc.Follow {
	case apiSpecFollowTag:
		tag := loc.Version
		if tag == "" {
			tags := apiSpecTags(dir)
			if len(tags) == 0 {
				return APISpecReadResult{Error: "The repository has no tags yet."}
			}
			tag = tags[0].name
		}
		if !validAPISpecRefName(tag) {
			return APISpecReadResult{Error: fmt.Sprintf("%q is not a tag name", tag)}
		}
		commit, err = apiSpecCommit(dir, "refs/tags/"+tag)
		if err != nil {
			return APISpecReadResult{Error: fmt.Sprintf("The tag %s was not found in the repository.", tag)}
		}
		result.Ref = tag
	case apiSpecFollowBranch:
		branch := loc.Branch
		if loc.Version != "" {
			branch = loc.Version
		}
		if !validAPISpecRefName(branch) {
			return APISpecReadResult{Error: fmt.Sprintf("%q is not a branch name", branch)}
		}
		commit, err = apiSpecCommit(dir, "refs/heads/"+branch)
		if err != nil {
			return APISpecReadResult{Error: fmt.Sprintf("The branch %s was not found in the repository.", branch)}
		}
		result.Ref = branch
	default:
		if loc.Version == "" {
			commit, err = apiSpecCommit(dir, "refs/heads/"+loc.Branch)
			if err != nil {
				return APISpecReadResult{Error: fmt.Sprintf("The branch %s was not found in the repository.", loc.Branch)}
			}
		} else {
			history, _, err := apiSpecHistory(dir, loc)
			if err != nil {
				return APISpecReadResult{Error: err.Error()}
			}
			for _, entry := range history {
				label := entry.version
				if label == "" {
					label = "(no version)"
				}
				if label == loc.Version {
					commit = entry.commit
					break
				}
			}
			if commit == "" {
				return APISpecReadResult{Error: fmt.Sprintf("Version %s of %s was not found on the branch %s.", loc.Version, loc.Path, loc.Branch)}
			}
		}
		result.Ref = loc.Branch
	}
	bundle, err := bundleAPISpec(loc.Path, apiSpecBlobReader(dir, commit, map[string][]byte{}))
	if err != nil {
		return APISpecReadResult{Error: err.Error()}
	}
	content, err := apiSpecJSON(bundle.root)
	if err != nil {
		return APISpecReadResult{Error: err.Error()}
	}
	result.Content = string(content)
	result.Title, result.Version = apiSpecInfo(bundle.root)
	result.Commit = commit
	result.Date = apiSpecCommitDate(dir, commit)
	result.Files = bundle.files
	result.Warnings = bundle.warnings
	return result
}

func compareAPISpecVersions(a, b string) int {
	pa, okA := parseAPISpecSemver(a)
	pb, okB := parseAPISpecSemver(b)
	switch {
	case okA && !okB:
		return 1
	case !okA && okB:
		return -1
	case !okA && !okB:
		return 0
	}
	for i := 0; i < 3; i++ {
		if pa.parts[i] != pb.parts[i] {
			if pa.parts[i] > pb.parts[i] {
				return 1
			}
			return -1
		}
	}
	switch {
	case pa.pre == pb.pre:
		return 0
	case pa.pre == "":
		return 1
	case pb.pre == "":
		return -1
	}
	return comparePreRelease(pa.pre, pb.pre)
}

type apiSpecSemver struct {
	parts [3]int
	pre   string
}

func parseAPISpecSemver(value string) (apiSpecSemver, bool) {
	value = strings.TrimSpace(value)
	if i := strings.LastIndex(value, "/"); i >= 0 {
		value = value[i+1:]
	}
	value = strings.TrimPrefix(strings.TrimPrefix(value, "v"), "V")
	value, _, _ = strings.Cut(value, "+")
	core, pre, _ := strings.Cut(value, "-")
	fields := strings.Split(core, ".")
	if len(fields) == 0 || len(fields) > 3 {
		return apiSpecSemver{}, false
	}
	var out apiSpecSemver
	for i, field := range fields {
		number, err := strconv.Atoi(field)
		if err != nil || number < 0 {
			return apiSpecSemver{}, false
		}
		out.parts[i] = number
	}
	out.pre = pre
	return out, true
}

func comparePreRelease(a, b string) int {
	fa, fb := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(fa) && i < len(fb); i++ {
		na, errA := strconv.Atoi(fa[i])
		nb, errB := strconv.Atoi(fb[i])
		switch {
		case errA == nil && errB == nil && na != nb:
			if na > nb {
				return 1
			}
			return -1
		case errA == nil && errB != nil:
			return -1
		case errA != nil && errB == nil:
			return 1
		case errA != nil && errB != nil && fa[i] != fb[i]:
			if fa[i] > fb[i] {
				return 1
			}
			return -1
		}
	}
	switch {
	case len(fa) > len(fb):
		return 1
	case len(fa) < len(fb):
		return -1
	}
	return 0
}
