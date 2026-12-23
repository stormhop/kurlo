package api

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestWorkspaceEnvironmentsSurviveRestart(t *testing.T) {
	app, _ := appWorkspaceForTest(t)
	var store map[string]any
	if err := json.Unmarshal([]byte(kurloSaveFlowPayload("https://api.example.test", "secret-token", []string{"req-main"}, "")), &store); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{"workspace-main": "environment-local", "workspace-other": "environment-stage"}
	store["workspaceEnvironments"] = want
	payload, err := json.Marshal(store)
	if err != nil {
		t.Fatal(err)
	}
	if result := app.SaveRequestStoreWithError(string(payload)); !result.Ok {
		t.Fatal(result.Error)
	}
	loaded := NewApp().LoadRequestStore()
	if loaded == "" {
		t.Fatal("load failed")
	}
	store = nil
	if err := json.Unmarshal([]byte(loaded), &store); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(store["workspaceEnvironments"], want) {
		t.Fatalf("workspaceEnvironments = %v", store["workspaceEnvironments"])
	}
}
