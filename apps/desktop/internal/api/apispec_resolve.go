package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/kafkaschema"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const (
	specReferencePrefix = "spec:"
	specFilesDirName    = "spec-files"
	specFilesKeep       = 30 * 24 * time.Hour
	specURLFresh        = 5 * time.Minute
	specFetchRetryAfter = time.Minute
)

type specFileWant struct {
	topic   string
	kind    string
	message string
}

type specFile struct {
	path    string
	roots   []string
	message string
	kind    string
	choices []string
}

type specFiles struct {
	mu      sync.Mutex
	commits map[string]string
	fetched map[string]bool
	urls    map[string]specURLContent
}

type specURLContent struct {
	content string
	at      time.Time
}

var resolvedSpecs = &specFiles{commits: map[string]string{}, fetched: map[string]bool{}, urls: map[string]specURLContent{}}

var specFileNameUnsafe = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

func isSpecReference(path string) bool {
	return strings.HasPrefix(strings.TrimSpace(path), specReferencePrefix)
}

func specFilesDir() string { return filepath.Join(requestStoreDir(), specFilesDirName) }

var specFileLabels sync.Map

func schemaFileLabel(path string) string {
	if name, ok := specFileLabels.Load(path); ok {
		return name.(string)
	}
	if strings.HasPrefix(filepath.Clean(path), specFilesDir()+string(filepath.Separator)) {
		return filepath.Base(path)
	}
	return path
}

func specAddress(source model.SpecSource) string {
	address := defaultString(defaultString(source.Git, source.URL), source.File)
	if parsed, err := url.Parse(address); err == nil && parsed.User != nil {
		return parsed.Redacted()
	}
	return address
}

func specKey(parts ...any) string {
	encoded, _ := json.Marshal(parts)
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:])[:32]
}

func specFileName(name string) string {
	name = strings.Trim(specFileNameUnsafe.ReplaceAllString(name, "-"), "-.")
	if name == "" {
		return "spec"
	}
	return name[:min(len(name), 80)]
}

func resolveSpecFile(ctx context.Context, root, reference string, specs map[string]model.SpecSource, want specFileWant) (specFile, error) {
	id := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(reference), specReferencePrefix))
	source, ok := specs[id]
	if !ok {
		return specFile{}, fmt.Errorf("the spec %q is not in this workspace; add it under Specs or choose another schema", id)
	}
	type outcome struct {
		file specFile
		err  error
	}
	done := make(chan outcome, 1)
	go func() {
		file, err := resolvedSpecs.open(ctx, root, source, want)
		done <- outcome{file, err}
	}()
	select {
	case <-ctx.Done():
		return specFile{}, ctx.Err()
	case found := <-done:
		if found.err != nil && found.file.choices == nil {
			return found.file, fmt.Errorf("could not read the spec %s from %s: %w", source.Name, specAddress(source), found.err)
		}
		if found.err == nil && source.Name != "" {
			specFileLabels.Store(found.file.path, source.Name)
		}
		return found.file, found.err
	}
}

func (f *specFiles) open(ctx context.Context, root string, source model.SpecSource, want specFileWant) (specFile, error) {
	dir, err := f.materialize(ctx, root, source)
	if err != nil {
		return specFile{}, err
	}
	entries, err := os.ReadDir(filepath.Join(dir, "spec"))
	if err != nil || len(entries) != 1 {
		return specFile{}, errors.New("the cached copy is damaged; fetch the source again")
	}
	target := filepath.Join(dir, "spec", entries[0].Name())
	if isProtoSpecPath(target) {
		return specFile{path: target, roots: []string{dir}, message: want.message, kind: "PROTOBUF"}, nil
	}
	return asyncAPISpecFile(dir, target, want)
}

func asyncAPISpecFile(dir, target string, want specFileWant) (specFile, error) {
	document := specFile{path: target, message: want.message}
	if want.topic == "" {
		return document, nil
	}
	data, err := os.ReadFile(target)
	if err != nil {
		return specFile{}, err
	}
	node, err := parseAPISpecNode(data)
	if err != nil {
		return specFile{}, err
	}
	payloads, err := asyncAPIPayloads(node, want.topic)
	if err != nil {
		if want.kind == "" {
			return document, nil
		}
		return specFile{}, err
	}
	for _, payload := range payloads {
		if want.kind == "" || payload.kind == want.kind {
			document.kind = payload.kind
			document.choices = append(document.choices, payload.name)
		}
	}
	payload, err := asyncAPIPayloadFor(node, want.topic, want.kind, want.message)
	if errors.Is(err, errNoAsyncAPIPayload) {
		if want.kind == "" {
			return document, nil
		}
		return specFile{}, fmt.Errorf("%s has no %s message in this spec", want.topic, map[string]string{"AVRO": "Avro", "PROTOBUF": "Protobuf"}[want.kind])
	}
	if err != nil {
		return document, err
	}
	extension := map[string]string{"AVRO": ".avsc", "PROTOBUF": ".proto"}[payload.kind]
	document.path = filepath.Join(dir, "payloads", specKey(payload.source), specFileName(payload.name)+extension)
	document.kind = payload.kind
	if document.message == payload.name {
		document.message = ""
		if payload.kind == "PROTOBUF" && regexp.MustCompile(`\bmessage\s+`+regexp.QuoteMeta(payload.name)+`\b`).MatchString(payload.source) {
			document.message = payload.name
		}
	}
	if _, err := os.Stat(document.path); err == nil {
		return document, nil
	}
	if err := os.MkdirAll(filepath.Dir(document.path), 0o700); err != nil {
		return specFile{}, err
	}
	return document, replaceFileAtomicMode(document.path, []byte(payload.source), 0o600)
}

func (f *specFiles) materialize(ctx context.Context, root string, source model.SpecSource) (string, error) {
	if strings.TrimSpace(source.Git) != "" {
		return f.materializeGit(source)
	}
	if address := strings.TrimSpace(source.File); address != "" {
		if strings.Contains(address, "{{") {
			return "", fmt.Errorf("the path %q uses a variable that is not set", address)
		}
		absolute, err := resolveOpenAPISourcePath(root, address)
		if err != nil {
			return "", err
		}
		document, err := readLocalSpecDocument(absolute, localProtoRoots(root, source.ProtoPaths))
		if err != nil {
			return "", err
		}
		return storeSpecFiles("", source, document)
	}
	document, err := f.download(ctx, source)
	if err != nil {
		return "", err
	}
	return storeSpecFiles("", source, document)
}

func (f *specFiles) download(ctx context.Context, source model.SpecSource) (apiSpecDocument, error) {
	key := specKey(source.URL, source.Headers)
	f.mu.Lock()
	cached, known := f.urls[key]
	f.mu.Unlock()
	if !known || time.Since(cached.at) > specURLFresh {
		var headers []cliKV
		for _, row := range source.Headers {
			headers = append(headers, cliKV{Key: row.Key, Value: row.Value, Enabled: row.Enabled})
		}
		content, _, err := fetchOpenAPISource(ctx, "", &cliOpenAPISource{Source: source.URL, Headers: headers, SkipTLSVerification: source.SkipTLSVerification}, nil, false, nil)
		if err != nil && !known {
			return apiSpecDocument{}, err
		}
		if err == nil {
			cached = specURLContent{content: content, at: time.Now()}
			f.mu.Lock()
			f.urls[key] = cached
			f.mu.Unlock()
		}
	}
	name := "spec.yaml"
	if source.Kind == apiSpecKindProto {
		name = "spec.proto"
		if parsed, err := url.Parse(source.URL); err == nil && isProtoSpecPath(parsed.Path) {
			name = specFileName(filepath.Base(parsed.Path))
		}
	}
	read := func(file string) ([]byte, error) {
		if file == name {
			return []byte(cached.content), nil
		}
		return nil, fmt.Errorf("%s is not available for a spec read from a URL", file)
	}
	if isProtoSpecPath(name) {
		return protoSpecDocument(name, listedProtoTree([]string{name}, read, nil))
	}
	return bundledSpecDocument(name, read, false)
}

func (f *specFiles) materializeGit(source model.SpecSource) (string, error) {
	loc := APISpecLocation{Repo: source.Git, Follow: source.Follow, Branch: source.Branch, Path: source.Path, Version: source.Version, ProtoPaths: source.ProtoPaths}
	repos := defaultAPISpecRepos
	repo, err := normalizeAPISpecRepo(loc.Repo)
	if err != nil {
		return "", err
	}
	if !apiSpecCacheReady(repos.dir(repo)) {
		if _, err := repos.fetch(repo); err != nil {
			return "", err
		}
	} else if source.Refresh && source.Version == "" && f.firstFetch(repo) {
		_, _ = repos.fetch(repo)
	}
	dir, loc, err := repos.locate(loc)
	if err != nil {
		return "", err
	}
	commit, err := f.commit(repos, dir, loc)
	if err != nil && loc.Version != "" && time.Since(time.UnixMilli(repos.fetchedAt(dir))) > specFetchRetryAfter {
		if _, fetchErr := repos.fetch(repo); fetchErr != nil {
			return "", fetchErr
		}
		commit, err = f.commit(repos, dir, loc)
	}
	if err != nil {
		return "", err
	}
	key := specKey(repo, commit, loc.Path, loc.ProtoPaths)
	if stored, ok := storedSpecFiles(key); ok {
		return stored, nil
	}
	document, err := gitSpecDocument(dir, commit, loc)
	if err != nil {
		return "", err
	}
	return storeSpecFiles(key, source, document)
}

func (f *specFiles) firstFetch(repo string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	first := !f.fetched[repo]
	f.fetched[repo] = true
	return first
}

func (f *specFiles) commit(repos *apiSpecRepos, dir string, loc APISpecLocation) (string, error) {
	key := specKey(loc, repos.fetchedAt(dir))
	f.mu.Lock()
	commit := f.commits[key]
	f.mu.Unlock()
	if commit != "" {
		return commit, nil
	}
	commit, _, err := apiSpecPinnedCommit(dir, loc)
	if err != nil {
		return "", err
	}
	f.mu.Lock()
	f.commits[key] = commit
	f.mu.Unlock()
	return commit, nil
}

func storedSpecFiles(key string) (string, bool) {
	dir := filepath.Join(specFilesDir(), key)
	info, err := os.Stat(filepath.Join(dir, "spec"))
	if err != nil || !info.IsDir() {
		return "", false
	}
	now := time.Now()
	_ = os.Chtimes(dir, now, now)
	return dir, true
}

func storeSpecFiles(key string, source model.SpecSource, document apiSpecDocument) (string, error) {
	files := map[string]string{}
	switch document.kind {
	case apiSpecKindProto:
		for name, content := range document.protos.Files {
			files[name] = content
		}
		files["spec/"+document.protos.RootName] = document.protos.Source
	case apiSpecKindAsyncAPI:
		files["spec/"+specFileName(defaultString(document.title, source.Name))+".json"] = document.content
	default:
		return "", errors.New("it is not a .proto or AsyncAPI spec, so it has no message schemas")
	}
	if key == "" {
		key = specKey(files)
	}
	if stored, ok := storedSpecFiles(key); ok {
		return stored, nil
	}
	if err := os.MkdirAll(specFilesDir(), 0o700); err != nil {
		return "", err
	}
	pruneSpecFiles()
	tmp, err := os.MkdirTemp(specFilesDir(), ".new-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	for name, content := range files {
		target := filepath.Join(tmp, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(target), 0o700); err != nil {
			return "", err
		}
		if err := os.WriteFile(target, []byte(content), 0o600); err != nil {
			return "", err
		}
	}
	dir := filepath.Join(specFilesDir(), key)
	if err := os.Rename(tmp, dir); err != nil {
		if stored, ok := storedSpecFiles(key); ok {
			return stored, nil
		}
		return "", err
	}
	return dir, nil
}

func pruneSpecFiles() {
	entries, err := os.ReadDir(specFilesDir())
	if err != nil {
		return
	}
	for _, entry := range entries {
		if info, err := entry.Info(); err == nil && time.Since(info.ModTime()) > specFilesKeep {
			_ = os.RemoveAll(filepath.Join(specFilesDir(), entry.Name()))
		}
	}
}

func withKafkaSpecFiles(ctx context.Context, req model.HttpRequest) (model.HttpRequest, error) {
	k := *req.Kafka
	replace := func(path, message *string, topic, kind string) error {
		if !isSpecReference(*path) {
			return nil
		}
		found, err := resolveSpecFile(ctx, req.FileRoot, *path, req.Specs, specFileWant{topic: strings.TrimSpace(topic), kind: kind, message: *message})
		if err != nil {
			return err
		}
		*path, *message = found.path, found.message
		return nil
	}
	if k.Mode == "consume" {
		k.Topics = append([]model.KafkaTopic(nil), k.Topics...)
		for i := range k.Topics {
			row := &k.Topics[i]
			if err := replace(&row.SchemaPath, &row.SchemaMessage, row.Name, ""); err != nil {
				return req, err
			}
			if err := replace(&row.KeySchemaPath, &row.KeySchemaMessage, "", ""); err != nil {
				return req, err
			}
		}
		req.Kafka = &k
		return req, nil
	}
	fromRegistry := func(format, source string) bool { return kafkaRegistryTypes[format] != "" && source != "file" }
	if !fromRegistry(k.Format, k.SchemaSource) && k.Format != "tombstone" {
		if err := replace(&k.SchemaPath, &k.SchemaMessage, k.Topic, kafkaRegistryTypes[k.Format]); err != nil {
			return req, err
		}
	}
	if kafkaRegistryTypes[k.KeyFormat] != "" && !fromRegistry(k.KeyFormat, k.KeySchemaSource) {
		if err := replace(&k.KeySchemaPath, &k.KeySchemaMessage, "", ""); err != nil {
			return req, err
		}
	}
	req.Kafka = &k
	return req, nil
}

func withNatsSpecFiles(ctx context.Context, req model.HttpRequest) (model.HttpRequest, error) {
	n := *req.Nats
	if !isSpecReference(n.SchemaPath) || n.Mode != "subscribe" && n.Format != "protobuf" {
		return req, nil
	}
	subject := n.Subject
	if n.Mode == "subscribe" {
		subject = ""
		if len(n.Subjects) > 0 {
			subject = n.Subjects[0]
		}
	}
	found, err := resolveSpecFile(ctx, req.FileRoot, n.SchemaPath, req.Specs, specFileWant{topic: strings.TrimSpace(subject), kind: "PROTOBUF", message: n.SchemaMessage})
	if err != nil {
		return req, err
	}
	n.SchemaPath, n.SchemaMessage = found.path, found.message
	req.Nats = &n
	return req, nil
}

func withGrpcSpecFiles(ctx context.Context, req model.GrpcRequest) (model.GrpcRequest, error) {
	if !isSpecReference(req.ProtoFilePath) {
		return req, nil
	}
	found, err := resolveSpecFile(ctx, req.FileRoot, req.ProtoFilePath, req.Specs, specFileWant{})
	if err != nil {
		return req, err
	}
	if kafkaschema.FileType(found.path) != "PROTOBUF" {
		return req, errors.New("gRPC requests need a .proto spec")
	}
	req.ProtoFilePath, req.ProtoImportPaths = found.path, found.roots
	return req, nil
}

func attachWorkspaceSpecs(workspaces []map[string]any, collections []cliCollection, requests []cliSavedRequest) {
	byWorkspace := map[string]map[string]model.SpecSource{}
	for _, workspace := range workspaces {
		id := stringValue(workspace, "id")
		specs, err := workspaceAPISpecsOf(workspaces, id)
		if err != nil || len(specs.Specs) == 0 {
			continue
		}
		byWorkspace[id] = specs.sources()
	}
	if len(byWorkspace) == 0 {
		return
	}
	owners := map[string]string{}
	for _, collection := range collections {
		owners[collection.ID] = collection.WorkspaceID
	}
	for i := range requests {
		requests[i].specs = byWorkspace[owners[requests[i].CollectionID]]
	}
}

func (s workspaceAPISpecs) sources() map[string]model.SpecSource {
	owners := map[string]workspaceAPISpecSource{}
	for _, source := range s.Sources {
		owners[source.ID] = source
	}
	found := map[string]model.SpecSource{}
	for _, spec := range s.Specs {
		owner, ok := owners[spec.Source]
		if !ok {
			continue
		}
		source := model.SpecSource{
			Name: defaultString(spec.Name, spec.ID), Kind: spec.Kind, Git: owner.Git, URL: owner.URL, File: owner.File, Follow: owner.Follow, Branch: owner.Branch,
			Path: spec.Path, Version: spec.Version, ProtoPaths: owner.ProtoPaths, SkipTLSVerification: owner.SkipTLSVerified, Refresh: true,
		}
		for _, row := range owner.Headers {
			source.Headers = append(source.Headers, model.KeyValue{Key: row.Key, Value: row.Value, Enabled: row.Enabled})
		}
		found[spec.ID] = source
	}
	return found
}

func resolvedSpecSources(specs map[string]model.SpecSource, values map[string]string) map[string]model.SpecSource {
	if len(specs) == 0 {
		return nil
	}
	resolved := make(map[string]model.SpecSource, len(specs))
	for id, source := range specs {
		source.URL = resolveTemplateValue(source.URL, values)
		source.File = resolveTemplateValue(source.File, values)
		source.Headers = resolveTemplateRows(source.Headers, values)
		resolved[id] = source
	}
	return resolved
}
