package api

import (
	"os"
	"path/filepath"
)

func attachRequestFiles(root string, workspaces []map[string]any, collections []cliCollection, requests []cliSavedRequest, results []cliRunResult) {
	workspaceDirs := make(map[string]string, len(workspaces))
	for _, workspace := range workspaces {
		workspaceDirs[stringValue(workspace, "id")] = stringValue(workspace, filesystemNameField)
	}
	collectionDirs := make(map[string]string, len(collections))
	for _, collection := range collections {
		collectionDirs[collection.ID] = filepath.Join(root, fileStoreWorkspacesDir, workspaceDirs[collection.WorkspaceID], fileStoreCollectionsDir, collection.FilesystemName, fileStoreRequestsDir)
	}
	files := make(map[string]string, len(requests))
	for _, req := range requests {
		if _, known := files[req.ID]; !known {
			files[req.ID] = requestFileInWorkspace(root, collectionDirs[req.CollectionID], req)
		}
	}
	for i := range results {
		results[i].File = files[results[i].RequestID]
	}
}

func requestFileInWorkspace(root, requestsDir string, req cliSavedRequest) string {
	if requestsDir == "" {
		return ""
	}
	path := filepath.Join(requestsDir, req.FilesystemName+fileStoreYAMLExt)
	if _, err := os.Stat(path); err != nil {
		if path, _, err = findNestedRequestYAML(root, requestsDir, req.ID); err != nil {
			return ""
		}
		if root, err = filepath.Abs(root); err != nil {
			return ""
		}
	}
	relative, err := filepath.Rel(root, path)
	if err != nil {
		return ""
	}
	return filepath.ToSlash(relative)
}
