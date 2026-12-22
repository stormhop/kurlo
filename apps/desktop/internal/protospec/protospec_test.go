package protospec

import (
	"context"
	"encoding/json"
	"io/fs"
	"path"
	"strings"
	"testing"
)

func treeOf(files map[string]string) *Tree {
	return &Tree{
		Read: func(name string) ([]byte, error) {
			if source, ok := files[name]; ok {
				return []byte(source), nil
			}
			return nil, fs.ErrNotExist
		},
		Exists: func(name string) bool { _, ok := files[path.Clean(name)]; return ok },
		Find: func(name string) []string {
			var found []string
			for file := range files {
				if strings.HasSuffix(file, "/"+name) {
					found = append(found, file)
				}
			}
			return found
		},
	}
}

const paymentsProto = `syntax = "proto3";
package payments.v1;
import "common/v1/money.proto";
import "google/api/annotations.proto";
import "google/protobuf/timestamp.proto";
import "google/type/date.proto";
// Moves money.
service Payments {
  // Creates a payment.
  rpc Create(CreateRequest) returns (CreateReply) {
    option (google.api.http) = { post: "/v1/payments" body: "*" };
    option deprecated = true;
  }
  rpc Watch(CreateRequest) returns (stream CreateReply);
}
message CreateRequest {
  common.v1.Money amount = 1 [(buf.validate.field).required = true, json_name = "sum"];
  google.protobuf.Timestamp created_at = 2 [(buf.validate.field).required = true];
  google.type.Date day = 3;
  oneof target { string card = 4; int64 account = 5; }
  map<string, Kind> kinds = 6;
  repeated CreateRequest children = 7;
}
enum Kind { KIND_UNSPECIFIED = 0; KIND_CARD = 1; }
message CreateReply { string id = 1; }
`

func TestDocumentDescribesServicesAndTypes(t *testing.T) {
	set, err := treeOf(map[string]string{
		"proto/payments/v1/payments.proto": strings.Replace(paymentsProto, "import \"google/type", "import \"buf/validate/validate.proto\";\nimport \"google/type", 1),
		"proto/common/v1/money.proto":      "syntax = \"proto3\";\npackage common.v1;\nmessage Money { string currency = 1; int64 units = 2; }\n",
	}).Load("proto/payments/v1/payments.proto")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(set.Paths, " ") != "proto/payments/v1/payments.proto proto/common/v1/money.proto" {
		t.Fatalf("paths = %v", set.Paths)
	}
	if len(set.Warnings) != 1 || !strings.Contains(set.Warnings[0], "buf/validate/validate.proto, google/api/annotations.proto") {
		t.Fatalf("warnings = %v", set.Warnings)
	}
	encoded, title, err := set.Document(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if title != "payments.v1.Payments" {
		t.Fatalf("title = %q", title)
	}
	var document struct {
		Services []struct {
			Description string
			Methods     []struct {
				FullName, Description       string
				Deprecated, ServerStreaming bool
			}
		}
		Messages   []string
		Components struct {
			Schemas map[string]struct {
				Properties map[string]map[string]any
				Example    map[string]any
				Enum       []string
			}
		}
	}
	if err := json.Unmarshal(encoded, &document); err != nil {
		t.Fatal(err)
	}
	service := document.Services[0]
	if service.Description != "Moves money." || service.Methods[0].Description != "Creates a payment." || !service.Methods[0].Deprecated || !service.Methods[1].ServerStreaming || service.Methods[0].FullName != "payments.v1.Payments/Create" {
		t.Fatalf("service = %+v", service)
	}
	request := document.Components.Schemas["payments.v1.CreateRequest"]
	if request.Properties["sum"]["$ref"] != "#/components/schemas/common.v1.Money" || request.Properties["createdAt"]["format"] != "date-time" || request.Properties["createdAt"]["x-proto-name"] != "created_at" || request.Properties["account"]["x-proto-oneof"] != "target" {
		t.Fatalf("request = %v", request.Properties)
	}
	if request.Example["createdAt"] != "1970-01-01T00:00:00Z" || document.Components.Schemas["google.type.Date"].Properties["year"] == nil || len(document.Components.Schemas["payments.v1.Kind"].Enum) != 2 {
		t.Fatalf("document = %s", encoded)
	}
	if !strings.HasPrefix(string(encoded), `{"protobuf":"proto3","info"`) || strings.Index(string(encoded), `"sum"`) > strings.Index(string(encoded), `"createdAt"`) {
		t.Fatalf("fields lost their order: %s", encoded)
	}
}

func TestLoadFindsImports(t *testing.T) {
	money := "syntax = \"proto3\";\npackage common;\nmessage Money { int64 units = 1; }\n"
	root := "syntax = \"proto3\";\nimport \"common/money.proto\";\nmessage Order { common.Money total = 1; }\n"
	for name, test := range map[string]struct {
		files map[string]string
		roots []string
		root  string
		want  string
		fails string
	}{
		"skipped folder":   {files: map[string]string{"api/order.proto": root, "third_party/x/common/money.proto": money}, want: "third_party/x/common/money.proto"},
		"declared root":    {files: map[string]string{"api/order.proto": root, "a/common/money.proto": money, "b/common/money.proto": money}, roots: []string{"b"}, want: "b/common/money.proto"},
		"buf workspace":    {files: map[string]string{"api/order.proto": root, "a/common/money.proto": money, "b/common/money.proto": money, "buf.work.yaml": "version: v1\ndirectories: [api, b]\n"}, want: "b/common/money.proto"},
		"buf modules":      {files: map[string]string{"api/order.proto": root, "a/common/money.proto": money, "b/common/money.proto": money, "buf.yaml": "version: v2\nmodules:\n  - path: a\n"}, want: "a/common/money.proto"},
		"nearest copy":     {files: map[string]string{"x/finish/api/order.proto": root, "x/finish/shared/common/money.proto": money, "x/start/common/money.proto": money}, root: "x/finish/api/order.proto", want: "x/finish/shared/common/money.proto"},
		"ambiguous import": {files: map[string]string{"api/order.proto": root, "a/common/money.proto": money, "b/common/money.proto": money}, fails: "a/common/money.proto, b/common/money.proto"},
	} {
		t.Run(name, func(t *testing.T) {
			tree := treeOf(test.files)
			tree.Roots = test.roots
			if test.root == "" {
				test.root = "api/order.proto"
			}
			set, err := tree.Load(test.root)
			if test.fails != "" {
				if err == nil || !strings.Contains(err.Error(), test.fails) {
					t.Fatalf("error = %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if set.Paths[1] != test.want {
				t.Fatalf("paths = %v", set.Paths)
			}
			if _, err := set.Compile(context.Background()); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestMissingTypeNamesTheImport(t *testing.T) {
	set, err := treeOf(map[string]string{"order.proto": "syntax = \"proto3\";\nimport \"common/money.proto\";\nmessage Order { common.Money total = 1; }\n"}).Load("order.proto")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := set.Compile(context.Background()); err == nil || !strings.Contains(err.Error(), "common/money.proto") {
		t.Fatalf("error = %v", err)
	}
}

func TestBundledTypesCompile(t *testing.T) {
	err := fs.WalkDir(bundled, "google", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		set, err := treeOf(map[string]string{"root.proto": "syntax = \"proto3\";\nimport \"" + name + "\";\n"}).Load("root.proto")
		if err != nil {
			return err
		}
		_, err = set.Compile(context.Background())
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}
