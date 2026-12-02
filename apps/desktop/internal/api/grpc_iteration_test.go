package api

import (
	"context"
	"net"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"google.golang.org/grpc"
	grpcTest "google.golang.org/grpc/interop/grpc_testing"
	"google.golang.org/grpc/reflection"
)

type iterationGrpcService struct {
	grpcTest.UnimplementedTestServiceServer
}

func (iterationGrpcService) UnaryCall(context.Context, *grpcTest.SimpleRequest) (*grpcTest.SimpleResponse, error) {
	return &grpcTest.SimpleResponse{}, nil
}

func TestSendGrpcRequestGivesScriptsTheRunnerIteration(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	server := grpc.NewServer()
	grpcTest.RegisterTestServiceServer(server, iterationGrpcService{})
	reflection.Register(server)
	go server.Serve(listener)
	t.Cleanup(server.Stop)
	check := `pm.test("row", () => { pm.expect(pm.iterationData.get("size")).to.equal("7"); pm.expect(pm.info.iteration).to.equal(2); pm.expect(pm.info.iterationCount).to.equal(3); });`
	resp := NewApp().SendGrpcRequest(model.GrpcRequest{
		Target: listener.Addr().String(), FullMethod: "grpc.testing.TestService/UnaryCall", Message: "{}", UseReflection: true, TimeoutMs: 5000,
		PreRequestScript: check, TestScript: check,
		IterationData: map[string]string{"size": "7"}, Iteration: 2, IterationCount: 3,
	})
	if resp.GrpcCode != "OK" {
		t.Fatalf("response: %+v", resp)
	}
	for _, result := range []model.ScriptResult{resp.PreRequestResult, resp.TestResult} {
		if len(result.Tests) != 1 || !result.Tests[0].Passed {
			t.Fatalf("script: %+v", result)
		}
	}
}

func TestMCPGrpcScriptsReadRequestVariables(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	server := grpc.NewServer()
	grpcTest.RegisterTestServiceServer(server, iterationGrpcService{})
	reflection.Register(server)
	go server.Serve(listener)
	t.Cleanup(server.Stop)
	root := t.TempDir()
	workspaces := []map[string]any{{"id": "ws", "name": "Demo"}}
	collections := []map[string]any{{"id": "col", "workspaceId": "ws", "name": "Smoke"}}
	check := `pm.test("vars", () => pm.expect(pm.variables.get("derived")).to.equal("eu-x")); pm.test("pin", () => pm.expect("got " + pm.variables.get("pin")).to.equal("other"));`
	requests := []map[string]any{{
		"id": "req", "collectionId": "col", "name": "Probe", "url": listener.Addr().String(), "requestType": "grpc",
		"grpcMethod": "grpc.testing.TestService/UnaryCall", "bodyContent": "{}", "auth": map[string]any{"type": "none"},
		"vars": []any{requestVar("region", "eu", false), requestVar("derived", "{{region}}-x", false), requestVar("pin", "98765", true)}, "preRequestScriptJs": check, "testScriptJs": check,
	}}
	ensureStoreFilesystemNames(workspaces, collections, requests, nil, nil, false)
	if err := writeFilesystemWorkspaceStore(root, workspaces, collections, requests, nil, nil, nil); err != nil {
		t.Fatal(err)
	}
	s := newMCPServer(mcpServerOptions{workspace: root}, nil)
	result, err := s.toolRunCollection(context.Background(), []byte(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	run := result.(mcpCollectionRun)
	if len(run.Results) != 1 || len(run.Results[0].Tests) < 2 {
		t.Fatalf("run: %+v", run)
	}
	for _, test := range run.Results[0].Tests {
		if test.Name == "vars" && !test.Passed {
			t.Fatalf("the script did not see the request variables: %+v", test)
		}
		if test.Name == "pin" && (strings.Contains(test.Error, "98765") || !strings.Contains(test.Error, "got [secret]")) {
			t.Fatalf("the secret variable must be read and masked: %+v", test)
		}
	}
}
