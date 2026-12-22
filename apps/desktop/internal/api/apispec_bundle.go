package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

const (
	apiSpecMaxBundleFiles = 400
	apiSpecMaxRefDepth    = 64
)

type apiSpecFileReader func(rel string) ([]byte, error)

type apiSpecBundle struct {
	root     *yaml.Node
	files    []string
	warnings []string
}

type apiSpecBundler struct {
	read        apiSpecFileReader
	rootFile    string
	docs        map[string]*yaml.Node
	files       []string
	warnings    []string
	warned      map[string]bool
	hoisted     map[string]string
	inlining    map[string]bool
	additions   map[string]*yaml.Node
	additionKey []string
	usedNames   map[string]bool
	swagger     bool
	asyncapi    bool
	aliases     []apiSpecAlias
	owners      map[*yaml.Node]bool
	allowParent bool
	depth       int
}

type apiSpecAlias struct {
	file    string
	pointer string
	local   string
}

var apiSpecComponentNameUnsafe = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

func parseAPISpecNode(data []byte) (*yaml.Node, error) {
	data = bytes.TrimPrefix(data, []byte("\ufeff"))
	var doc yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("could not read it as JSON or YAML: %v", err)
	}
	if doc.Kind != yaml.DocumentNode || len(doc.Content) == 0 {
		return nil, errors.New("the file is empty")
	}
	return doc.Content[0], nil
}

func apiSpecDeref(node *yaml.Node) *yaml.Node {
	for node != nil && node.Kind == yaml.AliasNode {
		node = node.Alias
	}
	return node
}

func apiSpecMapGet(node *yaml.Node, key string) *yaml.Node {
	node = apiSpecDeref(node)
	if node == nil || node.Kind != yaml.MappingNode {
		return nil
	}
	for i := 0; i+1 < len(node.Content); i += 2 {
		if node.Content[i].Value == key {
			return apiSpecDeref(node.Content[i+1])
		}
	}
	return nil
}

func apiSpecMapSet(node *yaml.Node, key string, value *yaml.Node) {
	for i := 0; i+1 < len(node.Content); i += 2 {
		if node.Content[i].Value == key {
			node.Content[i+1] = value
			return
		}
	}
	node.Content = append(node.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: key}, value)
}

func apiSpecScalar(node *yaml.Node, key string) string {
	value := apiSpecMapGet(node, key)
	if value == nil || value.Kind != yaml.ScalarNode {
		return ""
	}
	return strings.TrimSpace(value.Value)
}

func apiSpecKind(root *yaml.Node) string {
	root = apiSpecDeref(root)
	if root == nil || root.Kind != yaml.MappingNode {
		return ""
	}
	switch {
	case apiSpecMapGet(root, "openapi") != nil:
		return "openapi"
	case apiSpecMapGet(root, "swagger") != nil:
		return "swagger"
	case apiSpecMapGet(root, "asyncapi") != nil:
		return "asyncapi"
	}
	return ""
}

func apiSpecFormatVersion(root *yaml.Node) string {
	for _, key := range []string{"openapi", "swagger", "asyncapi"} {
		if value := apiSpecScalar(root, key); value != "" {
			return value
		}
	}
	return ""
}

func apiSpecInfo(root *yaml.Node) (title, version string) {
	info := apiSpecMapGet(root, "info")
	return apiSpecScalar(info, "title"), apiSpecScalar(info, "version")
}

var apiSpecOperationMethods = []string{"get", "put", "post", "delete", "options", "head", "patch", "query"}

func apiSpecLocalTarget(root, node *yaml.Node) *yaml.Node {
	seen := map[string]bool{}
	node = apiSpecDeref(node)
	for node != nil && node.Kind == yaml.MappingNode {
		ref := apiSpecScalar(node, "$ref")
		if !strings.HasPrefix(ref, "#/") || seen[ref] {
			return node
		}
		seen[ref] = true
		target := apiSpecDeref(root)
		for _, part := range strings.Split(ref[2:], "/") {
			target = apiSpecMapGet(target, strings.ReplaceAll(strings.ReplaceAll(part, "~1", "/"), "~0", "~"))
			if target == nil {
				return node
			}
		}
		node = target
	}
	return node
}

func apiSpecOperationCount(root *yaml.Node) int {
	paths := apiSpecMapGet(root, "paths")
	if paths == nil || paths.Kind != yaml.MappingNode {
		return 0
	}
	count := 0
	for i := 1; i < len(paths.Content); i += 2 {
		item := apiSpecLocalTarget(root, paths.Content[i])
		if item == nil || item.Kind != yaml.MappingNode {
			continue
		}
		for _, method := range apiSpecOperationMethods {
			operation := apiSpecLocalTarget(root, apiSpecMapGet(item, method))
			if operation != nil && operation.Kind == yaml.MappingNode {
				count++
			}
		}
	}
	return count
}

func apiSpecWebhookCount(root *yaml.Node) int {
	webhooks := apiSpecMapGet(root, "webhooks")
	if webhooks == nil || webhooks.Kind != yaml.MappingNode {
		return 0
	}
	return len(webhooks.Content) / 2
}

func bundleAPISpec(rootFile string, read apiSpecFileReader) (apiSpecBundle, error) {
	return bundleAPISpecWith(rootFile, read, false)
}

func bundleAPISpecWith(rootFile string, read apiSpecFileReader, allowParent bool) (apiSpecBundle, error) {
	rootFile = path.Clean(strings.TrimPrefix(rootFile, "./"))
	b := &apiSpecBundler{
		allowParent: allowParent,
		read:        read,
		rootFile:    rootFile,
		docs:        map[string]*yaml.Node{},
		warned:      map[string]bool{},
		hoisted:     map[string]string{},
		inlining:    map[string]bool{},
		additions:   map[string]*yaml.Node{},
		usedNames:   map[string]bool{},
	}
	root, err := b.load(rootFile)
	if err != nil {
		return apiSpecBundle{}, err
	}
	if root.Kind != yaml.MappingNode {
		return apiSpecBundle{}, fmt.Errorf("%s is not an OpenAPI or AsyncAPI document", rootFile)
	}
	b.swagger = apiSpecMapGet(root, "swagger") != nil
	b.asyncapi = apiSpecKind(root) == apiSpecKindAsyncAPI
	if err := b.aliasRootSections(root); err != nil {
		return apiSpecBundle{}, err
	}
	b.reserveExistingNames(root)
	out, err := b.walk(root, rootFile)
	if err != nil {
		return apiSpecBundle{}, err
	}
	b.mergeAdditions(out)
	return apiSpecBundle{root: out, files: b.files, warnings: b.warnings}, nil
}

func (b *apiSpecBundler) warn(key, message string) {
	if b.warned[key] {
		return
	}
	b.warned[key] = true
	b.warnings = append(b.warnings, message)
}

func (b *apiSpecBundler) load(file string) (*yaml.Node, error) {
	if doc, ok := b.docs[file]; ok {
		return doc, nil
	}
	if len(b.docs) >= apiSpecMaxBundleFiles {
		return nil, fmt.Errorf("the spec references more than %d files", apiSpecMaxBundleFiles)
	}
	data, err := b.read(file)
	if err != nil {
		return nil, err
	}
	node := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: string(data)}
	if !isProtoSpecPath(file) {
		if node, err = parseAPISpecNode(data); err != nil {
			return nil, fmt.Errorf("%s: %v", file, err)
		}
	}
	b.docs[file] = node
	b.files = append(b.files, file)
	return node, nil
}

func (b *apiSpecBundler) componentKinds() []string {
	if b.swagger {
		return []string{"definitions", "parameters", "responses"}
	}
	if b.asyncapi {
		return []string{"schemas", "servers", "channels", "operations", "messages", "securitySchemes", "serverVariables", "parameters", "correlationIds", "replies", "replyAddresses", "externalDocs", "tags", "operationTraits", "messageTraits", "serverBindings", "channelBindings", "operationBindings", "messageBindings"}
	}
	return []string{"schemas", "responses", "parameters", "examples", "requestBodies", "headers", "securitySchemes", "links", "callbacks", "pathItems"}
}

func (b *apiSpecBundler) componentParent(root *yaml.Node, kind string) *yaml.Node {
	if b.swagger {
		return apiSpecMapGet(root, kind)
	}
	return apiSpecMapGet(apiSpecMapGet(root, "components"), kind)
}

func (b *apiSpecBundler) reserveExistingNames(root *yaml.Node) {
	for _, kind := range b.componentKinds() {
		parent := b.componentParent(root, kind)
		if parent == nil || parent.Kind != yaml.MappingNode {
			continue
		}
		for i := 0; i < len(parent.Content); i += 2 {
			b.usedNames[kind+"/"+parent.Content[i].Value] = true
		}
	}
}

func (b *apiSpecBundler) componentRef(kind, name string) string {
	escaped := strings.ReplaceAll(strings.ReplaceAll(name, "~", "~0"), "/", "~1")
	if b.swagger {
		return "#/" + kind + "/" + escaped
	}
	return "#/components/" + kind + "/" + escaped
}

func (b *apiSpecBundler) uniqueName(kind, name string) string {
	name = strings.Trim(apiSpecComponentNameUnsafe.ReplaceAllString(name, "_"), "_")
	if name == "" {
		name = "Shared"
	}
	candidate := name
	for i := 2; b.usedNames[kind+"/"+candidate]; i++ {
		candidate = name + "_" + strconv.Itoa(i)
	}
	b.usedNames[kind+"/"+candidate] = true
	return candidate
}

func splitAPISpecRef(ref string) (string, string) {
	file, fragment, _ := strings.Cut(ref, "#")
	if decoded, err := url.PathUnescape(fragment); err == nil {
		fragment = decoded
	}
	return file, fragment
}

func resolveAPISpecPointer(root *yaml.Node, pointer string) (*yaml.Node, error) {
	node := apiSpecDeref(root)
	if pointer == "" || pointer == "/" {
		return node, nil
	}
	if !strings.HasPrefix(pointer, "/") {
		return nil, fmt.Errorf("%q is not a JSON pointer", pointer)
	}
	for _, part := range strings.Split(pointer[1:], "/") {
		part = strings.ReplaceAll(strings.ReplaceAll(part, "~1", "/"), "~0", "~")
		switch node.Kind {
		case yaml.MappingNode:
			next := apiSpecMapGet(node, part)
			if next == nil {
				return nil, fmt.Errorf("%q was not found", pointer)
			}
			node = next
		case yaml.SequenceNode:
			index, err := strconv.Atoi(part)
			if err != nil || index < 0 || index >= len(node.Content) {
				return nil, fmt.Errorf("%q was not found", pointer)
			}
			node = apiSpecDeref(node.Content[index])
		default:
			return nil, fmt.Errorf("%q was not found", pointer)
		}
	}
	return node, nil
}

func (b *apiSpecBundler) resolveFile(from, ref string) (string, error) {
	if strings.HasPrefix(ref, "/") || strings.Contains(ref, "\\") {
		return "", fmt.Errorf("%s: $ref %q must be a relative path", from, ref)
	}
	target := path.Clean(path.Join(path.Dir(from), ref))
	if !b.allowParent && (target == ".." || strings.HasPrefix(target, "../")) {
		return "", fmt.Errorf("%s: $ref %q points outside the repository", from, ref)
	}
	return target, nil
}

func looksLikeAPISpecSchema(node *yaml.Node) bool {
	node = apiSpecDeref(node)
	if node == nil || node.Kind != yaml.MappingNode {
		return false
	}
	for _, key := range []string{"type", "properties", "allOf", "oneOf", "anyOf", "items", "enum", "additionalProperties", "$ref"} {
		if apiSpecMapGet(node, key) != nil {
			return true
		}
	}
	return false
}

func (b *apiSpecBundler) componentTarget(pointer string, target *yaml.Node) (string, string, bool) {
	parts := strings.Split(strings.TrimPrefix(pointer, "/"), "/")
	unescape := func(value string) string {
		return strings.ReplaceAll(strings.ReplaceAll(value, "~1", "/"), "~0", "~")
	}
	if b.swagger && len(parts) == 2 && (parts[0] == "definitions" || parts[0] == "parameters" || parts[0] == "responses") {
		return parts[0], unescape(parts[1]), true
	}
	if b.swagger && len(parts) == 2 && parts[0] == "components" {
		return "", "", false
	}
	if !b.swagger && len(parts) == 3 && parts[0] == "components" {
		for _, kind := range b.componentKinds() {
			if parts[1] == kind {
				return kind, unescape(parts[2]), true
			}
		}
	}
	if b.swagger && len(parts) == 3 && parts[0] == "components" && parts[1] == "schemas" {
		return "definitions", unescape(parts[2]), true
	}
	if !b.swagger && len(parts) == 2 && parts[0] == "definitions" {
		return "schemas", unescape(parts[1]), true
	}
	return "", "", false
}

func (b *apiSpecBundler) aliasRootSections(root *yaml.Node) error {
	b.owners = map[*yaml.Node]bool{}
	if !b.asyncapi {
		return nil
	}
	for _, section := range []string{"servers", "channels", "operations"} {
		entries := apiSpecMapGet(root, section)
		if entries == nil || entries.Kind != yaml.MappingNode {
			continue
		}
		for i := 0; i+1 < len(entries.Content); i += 2 {
			entry := apiSpecDeref(entries.Content[i+1])
			file, pointer := splitAPISpecRef(apiSpecScalar(entry, "$ref"))
			if file == "" || strings.Contains(file, "://") {
				continue
			}
			resolved, err := b.resolveFile(b.rootFile, file)
			if err != nil {
				return err
			}
			if resolved == b.rootFile {
				continue
			}
			b.owners[entry] = true
			name := strings.ReplaceAll(strings.ReplaceAll(entries.Content[i].Value, "~", "~0"), "/", "~1")
			b.aliases = append(b.aliases, apiSpecAlias{file: resolved, pointer: strings.TrimSuffix(pointer, "/"), local: "#/" + section + "/" + name})
		}
	}
	return nil
}

func (b *apiSpecBundler) aliased(file, pointer string) string {
	for _, alias := range b.aliases {
		if alias.file != file {
			continue
		}
		if pointer == alias.pointer {
			return alias.local
		}
		if rest, ok := strings.CutPrefix(pointer, alias.pointer+"/"); ok {
			return alias.local + "/" + rest
		}
	}
	return ""
}

func (b *apiSpecBundler) rootEntry(file, pointer string, siblings []*yaml.Node) (*yaml.Node, error) {
	doc, err := b.load(file)
	if err != nil {
		return nil, err
	}
	target, err := resolveAPISpecPointer(doc, pointer)
	if err != nil {
		return nil, fmt.Errorf("%s: $ref %s#%s: %v", b.rootFile, file, pointer, err)
	}
	content, err := b.walk(target, file)
	if err != nil || content.Kind != yaml.MappingNode {
		return content, err
	}
	for i := 0; i+1 < len(siblings); i += 2 {
		apiSpecMapSet(content, siblings[i].Value, siblings[i+1])
	}
	return content, nil
}

func (b *apiSpecBundler) external(file, pointer string, siblings []*yaml.Node) (*yaml.Node, error) {
	if local := b.aliased(file, pointer); local != "" {
		return refNode(local, siblings), nil
	}
	b.depth++
	defer func() { b.depth-- }()
	if b.depth > apiSpecMaxRefDepth {
		return nil, errors.New("the spec nests $ref deeper than Kurlo can follow")
	}
	key := file + "#" + pointer
	if ref, ok := b.hoisted[key]; ok {
		return refNode(ref, siblings), nil
	}
	doc, err := b.load(file)
	if err != nil {
		return nil, err
	}
	target, err := resolveAPISpecPointer(doc, pointer)
	if err != nil {
		return nil, fmt.Errorf("%s: $ref %s: %v", file, key, err)
	}
	kind, name, isComponent := b.componentTarget(pointer, target)
	if !isComponent && pointer == "" && looksLikeAPISpecSchema(target) {
		kind = "schemas"
		if b.swagger {
			kind = "definitions"
		}
		name = strings.TrimSuffix(path.Base(file), path.Ext(file))
		isComponent = true
	}
	if !isComponent && b.inlining[key] {
		kind = "schemas"
		if b.swagger {
			kind = "definitions"
		}
		name = strings.TrimSuffix(path.Base(file), path.Ext(file))
		if pointer != "" {
			name += "_" + path.Base(pointer)
		}
		isComponent = true
	}
	if isComponent {
		unique := b.uniqueName(kind, name)
		ref := b.componentRef(kind, unique)
		b.hoisted[key] = ref
		content, err := b.walk(target, file)
		if err != nil {
			return nil, err
		}
		b.additions[kind+"/"+unique] = content
		b.additionKey = append(b.additionKey, kind+"/"+unique)
		return refNode(ref, siblings), nil
	}
	b.inlining[key] = true
	content, err := b.walk(target, file)
	delete(b.inlining, key)
	if err != nil {
		return nil, err
	}
	if len(siblings) > 0 && content.Kind == yaml.MappingNode {
		merged := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		merged.Content = append(merged.Content, content.Content...)
		for i := 0; i+1 < len(siblings); i += 2 {
			apiSpecMapSet(merged, siblings[i].Value, siblings[i+1])
		}
		return merged, nil
	}
	return content, nil
}

func refNode(ref string, siblings []*yaml.Node) *yaml.Node {
	node := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
	node.Content = append(node.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: "$ref"}, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: ref})
	node.Content = append(node.Content, siblings...)
	return node
}

func (b *apiSpecBundler) walk(node *yaml.Node, file string) (*yaml.Node, error) {
	node = apiSpecDeref(node)
	if node == nil {
		return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!null", Value: "null"}, nil
	}
	switch node.Kind {
	case yaml.MappingNode:
		if refValue := apiSpecMapGet(node, "$ref"); refValue != nil && refValue.Kind == yaml.ScalarNode {
			var siblings []*yaml.Node
			for i := 0; i+1 < len(node.Content); i += 2 {
				if node.Content[i].Value == "$ref" {
					continue
				}
				value, err := b.walk(node.Content[i+1], file)
				if err != nil {
					return nil, err
				}
				siblings = append(siblings, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: node.Content[i].Value}, value)
			}
			if b.owners[node] {
				target, pointer := splitAPISpecRef(strings.TrimSpace(refValue.Value))
				resolved, err := b.resolveFile(file, target)
				if err != nil {
					return nil, err
				}
				return b.rootEntry(resolved, pointer, siblings)
			}
			return b.ref(refValue.Value, file, siblings)
		}
		out := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		for i := 0; i+1 < len(node.Content); i += 2 {
			key := apiSpecDeref(node.Content[i])
			value, err := b.walk(node.Content[i+1], file)
			if err != nil {
				return nil, err
			}
			out.Content = append(out.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: key.Value}, value)
		}
		return out, nil
	case yaml.SequenceNode:
		out := &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq"}
		for _, child := range node.Content {
			value, err := b.walk(child, file)
			if err != nil {
				return nil, err
			}
			out.Content = append(out.Content, value)
		}
		return out, nil
	default:
		copied := *node
		return &copied, nil
	}
}

func (b *apiSpecBundler) ref(ref, file string, siblings []*yaml.Node) (*yaml.Node, error) {
	ref = strings.TrimSpace(ref)
	target, pointer := splitAPISpecRef(ref)
	lower := strings.ToLower(target)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		b.warn("url:"+target, fmt.Sprintf("%s: $ref %s points to a URL; Kurlo keeps it as it is", file, ref))
		return refNode(ref, siblings), nil
	}
	if target == "" {
		if file == b.rootFile {
			return refNode(ref, siblings), nil
		}
		return b.external(file, pointer, siblings)
	}
	resolved, err := b.resolveFile(file, target)
	if err != nil {
		return nil, err
	}
	if resolved == b.rootFile {
		if pointer == "" {
			return nil, fmt.Errorf("%s: $ref %q points back to the whole spec", file, ref)
		}
		return refNode("#"+pointer, siblings), nil
	}
	return b.external(resolved, pointer, siblings)
}

func (b *apiSpecBundler) mergeAdditions(root *yaml.Node) {
	if len(b.additionKey) == 0 {
		return
	}
	for _, key := range b.additionKey {
		kind, name, _ := strings.Cut(key, "/")
		var parent *yaml.Node
		if b.swagger {
			parent = apiSpecMapGet(root, kind)
			if parent == nil {
				parent = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
				apiSpecMapSet(root, kind, parent)
			}
		} else {
			components := apiSpecMapGet(root, "components")
			if components == nil {
				components = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
				apiSpecMapSet(root, "components", components)
			}
			parent = apiSpecMapGet(components, kind)
			if parent == nil {
				parent = &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
				apiSpecMapSet(components, kind, parent)
			}
		}
		apiSpecMapSet(parent, name, b.additions[key])
	}
}

func apiSpecHasExternalRefs(node *yaml.Node) bool {
	node = apiSpecDeref(node)
	if node == nil {
		return false
	}
	switch node.Kind {
	case yaml.MappingNode:
		for i := 0; i+1 < len(node.Content); i += 2 {
			if node.Content[i].Value == "$ref" {
				value := apiSpecDeref(node.Content[i+1])
				if value != nil && value.Kind == yaml.ScalarNode && !strings.HasPrefix(strings.TrimSpace(value.Value), "#") {
					return true
				}
			}
			if apiSpecHasExternalRefs(node.Content[i+1]) {
				return true
			}
		}
	case yaml.SequenceNode:
		for _, child := range node.Content {
			if apiSpecHasExternalRefs(child) {
				return true
			}
		}
	}
	return false
}

func apiSpecJSON(node *yaml.Node) ([]byte, error) {
	var buf bytes.Buffer
	if err := writeAPISpecJSON(&buf, node, 0); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func writeAPISpecJSON(buf *bytes.Buffer, node *yaml.Node, depth int) error {
	if depth > 512 {
		return errors.New("the spec is nested too deeply")
	}
	node = apiSpecDeref(node)
	if node == nil {
		buf.WriteString("null")
		return nil
	}
	switch node.Kind {
	case yaml.DocumentNode:
		if len(node.Content) == 0 {
			buf.WriteString("null")
			return nil
		}
		return writeAPISpecJSON(buf, node.Content[0], depth+1)
	case yaml.MappingNode:
		buf.WriteByte('{')
		for i := 0; i+1 < len(node.Content); i += 2 {
			if i > 0 {
				buf.WriteByte(',')
			}
			key, _ := json.Marshal(apiSpecDeref(node.Content[i]).Value)
			buf.Write(key)
			buf.WriteByte(':')
			if err := writeAPISpecJSON(buf, node.Content[i+1], depth+1); err != nil {
				return err
			}
		}
		buf.WriteByte('}')
	case yaml.SequenceNode:
		buf.WriteByte('[')
		for i, child := range node.Content {
			if i > 0 {
				buf.WriteByte(',')
			}
			if err := writeAPISpecJSON(buf, child, depth+1); err != nil {
				return err
			}
		}
		buf.WriteByte(']')
	default:
		buf.Write(apiSpecScalarJSON(node))
	}
	return nil
}

func apiSpecScalarJSON(node *yaml.Node) []byte {
	switch node.ShortTag() {
	case "!!null":
		return []byte("null")
	case "!!bool":
		var value bool
		if err := node.Decode(&value); err == nil {
			return []byte(strconv.FormatBool(value))
		}
	case "!!int":
		if json.Valid([]byte(node.Value)) {
			return []byte(node.Value)
		}
		var value int64
		if err := node.Decode(&value); err == nil {
			return []byte(strconv.FormatInt(value, 10))
		}
	case "!!float":
		if json.Valid([]byte(node.Value)) {
			return []byte(node.Value)
		}
		var value float64
		if err := node.Decode(&value); err == nil && !math.IsInf(value, 0) && !math.IsNaN(value) {
			return []byte(strconv.FormatFloat(value, 'g', -1, 64))
		}
	}
	encoded, _ := json.Marshal(node.Value)
	return encoded
}
