package api

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func mapReader(files map[string]string) apiSpecFileReader {
	return func(rel string) ([]byte, error) {
		content, ok := files[rel]
		if !ok {
			return nil, os.ErrNotExist
		}
		return []byte(content), nil
	}
}

func bundledJSON(t *testing.T, root string, files map[string]string) map[string]any {
	t.Helper()
	bundle, err := bundleAPISpec(root, mapReader(files))
	if err != nil {
		t.Fatalf("bundle: %v", err)
	}
	data, err := apiSpecJSON(bundle.root)
	if err != nil {
		t.Fatalf("json: %v", err)
	}
	var doc map[string]any
	if err := json.Unmarshal(data, &doc); err != nil {
		t.Fatalf("invalid JSON %s: %v", data, err)
	}
	return doc
}

func TestBundleAPISpecHoistsComponentsFromOtherFiles(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"billing/openapi.yaml": `openapi: 3.1.0
info: {title: Billing API, version: 1.4.0}
paths:
  /invoices/{id}:
    get:
      responses:
        "200":
          description: ok
          content:
            application/json:
              schema:
                $ref: "../shared/components.yaml#/components/schemas/Invoice"
        "404":
          $ref: "../shared/components.yaml#/components/responses/NotFound"
components:
  schemas:
    Invoice:
      type: string
`,
		"shared/components.yaml": `components:
  schemas:
    Invoice:
      type: object
      properties:
        amount:
          $ref: "#/components/schemas/Money"
        lines:
          type: array
          items:
            $ref: "./line.yaml"
    Money:
      type: integer
  responses:
    NotFound:
      description: Not found
`,
		"shared/line.yaml": `type: object
properties:
  next:
    $ref: "./line.yaml"
`,
	}
	bundle, err := bundleAPISpec("billing/openapi.yaml", mapReader(files))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(bundle.files, ",") != "billing/openapi.yaml,shared/components.yaml,shared/line.yaml" {
		t.Fatalf("files = %v", bundle.files)
	}
	doc := bundledJSON(t, "billing/openapi.yaml", files)
	schemas := doc["components"].(map[string]any)["schemas"].(map[string]any)
	if schemas["Invoice"].(map[string]any)["type"] != "string" {
		t.Fatalf("the root Invoice must stay: %v", schemas["Invoice"])
	}
	shared := schemas["Invoice_2"].(map[string]any)
	amount := shared["properties"].(map[string]any)["amount"].(map[string]any)
	if amount["$ref"] != "#/components/schemas/Money" {
		t.Fatalf("amount ref = %v", amount)
	}
	items := shared["properties"].(map[string]any)["lines"].(map[string]any)["items"].(map[string]any)
	if items["$ref"] != "#/components/schemas/line" {
		t.Fatalf("whole-file schema should be hoisted: %v", items)
	}
	line := schemas["line"].(map[string]any)
	if line["properties"].(map[string]any)["next"].(map[string]any)["$ref"] != "#/components/schemas/line" {
		t.Fatalf("a self reference must point at the hoisted schema: %v", line)
	}
	response := doc["paths"].(map[string]any)["/invoices/{id}"].(map[string]any)["get"].(map[string]any)["responses"].(map[string]any)
	if response["404"].(map[string]any)["$ref"] != "#/components/responses/NotFound" {
		t.Fatalf("404 = %v", response["404"])
	}
	if response["200"].(map[string]any)["content"].(map[string]any)["application/json"].(map[string]any)["schema"].(map[string]any)["$ref"] != "#/components/schemas/Invoice_2" {
		t.Fatalf("200 = %v", response["200"])
	}
}

func TestBundleAPISpecInlinesPathItemsAndKeepsOrder(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"api.yaml": `openapi: 3.0.3
info: {title: Orders, version: "2.0"}
paths:
  /z-last:
    get: {responses: {"200": {description: ok}}}
  /a-first:
    $ref: "paths/first.yaml"
`,
		"paths/first.yaml": `post:
  summary: Create
  responses:
    "201":
      description: created
`,
	}
	bundle, err := bundleAPISpec("api.yaml", mapReader(files))
	if err != nil {
		t.Fatal(err)
	}
	data, _ := apiSpecJSON(bundle.root)
	text := string(data)
	if strings.Index(text, "/z-last") > strings.Index(text, "/a-first") {
		t.Fatalf("paths lost their order: %s", text)
	}
	if !strings.Contains(text, `"/a-first":{"post":{"summary":"Create"`) {
		t.Fatalf("path item was not inlined: %s", text)
	}
	if !strings.Contains(text, `"version":"2.0"`) {
		t.Fatalf("a quoted version must stay a string: %s", text)
	}
}

func TestBundleAPISpecRejectsRefsOutsideTheRepository(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"api.yaml": `openapi: 3.0.3
info: {title: X, version: "1"}
paths:
  /a:
    $ref: "../../etc/passwd"
`,
	}
	if _, err := bundleAPISpec("api.yaml", mapReader(files)); err == nil || !strings.Contains(err.Error(), "outside the repository") {
		t.Fatalf("err = %v", err)
	}
}

func TestBundleAPISpecKeepsURLRefsWithAWarning(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"api.yaml": `openapi: 3.0.3
info: {title: X, version: "1"}
paths: {}
components:
  schemas:
    Remote:
      $ref: "https://example.test/schemas.yaml#/Thing"
`,
	}
	bundle, err := bundleAPISpec("api.yaml", mapReader(files))
	if err != nil {
		t.Fatal(err)
	}
	if len(bundle.warnings) != 1 || !strings.Contains(bundle.warnings[0], "URL") {
		t.Fatalf("warnings = %v", bundle.warnings)
	}
}

func TestBundleAPISpecSwaggerDefinitions(t *testing.T) {
	t.Parallel()
	files := map[string]string{
		"swagger.json": `{"swagger":"2.0","info":{"title":"Pets","version":"1.0.0"},"paths":{"/pets":{"get":{"responses":{"200":{"description":"ok","schema":{"$ref":"defs.json#/definitions/Pet"}}}}}}}`,
		"defs.json":    `{"definitions":{"Pet":{"type":"object","properties":{"id":{"type":"integer","format":"int64"},"price":{"type":"number","example":1.5}}}}}`,
	}
	doc := bundledJSON(t, "swagger.json", files)
	pet := doc["definitions"].(map[string]any)["Pet"].(map[string]any)
	if pet["properties"].(map[string]any)["price"].(map[string]any)["example"] != 1.5 {
		t.Fatalf("pet = %v", pet)
	}
}

func TestBundleLocalAPISpecFollowsParentFolders(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "billing"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "shared"), 0o755); err != nil {
		t.Fatal(err)
	}
	root := filepath.Join(dir, "billing", "openapi.yaml")
	content := "openapi: 3.0.3\ninfo: {title: Billing, version: 1.2.0}\npaths: {}\ncomponents:\n  schemas:\n    Money:\n      $ref: ../shared/money.yaml\n"
	if err := os.WriteFile(root, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "shared", "money.yaml"), []byte("type: integer\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	result := bundleLocalAPISpec(root, content)
	if result.Error != "" {
		t.Fatal(result.Error)
	}
	if result.Version != "1.2.0" || len(result.Files) != 2 || !strings.Contains(result.Content, `"money":{"type":"integer"}`) {
		t.Fatalf("result = %+v", result)
	}
	plain := bundleLocalAPISpec(root, "openapi: 3.0.3\ninfo: {title: Plain, version: 1.0.0}\npaths: {}\n")
	if plain.Content != "openapi: 3.0.3\ninfo: {title: Plain, version: 1.0.0}\npaths: {}\n" {
		t.Fatalf("a spec without external refs must be returned as it is: %q", plain.Content)
	}
}

func TestCompareAPISpecVersions(t *testing.T) {
	t.Parallel()
	cases := []struct {
		a, b string
		want int
	}{
		{"1.10.0", "1.9.0", 1},
		{"v2.0.0", "1.99.9", 1},
		{"1.0.0", "1.0.0-rc.1", 1},
		{"1.0.0-rc.2", "1.0.0-rc.10", -1},
		{"billing/v1.4.0", "billing/v1.3.9", 1},
		{"1.2", "1.2.0", 0},
		{"latest", "1.0.0", -1},
	}
	for _, c := range cases {
		if got := compareAPISpecVersions(c.a, c.b); got != c.want {
			t.Errorf("compare(%q, %q) = %d, want %d", c.a, c.b, got, c.want)
		}
	}
}
