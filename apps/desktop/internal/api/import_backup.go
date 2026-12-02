package api

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"time"
)

const (
	importBackupsDirName = "import-backups"
	maxImportBackups     = 3
)

func importBackupsDir() string {
	return filepath.Join(requestStoreDir(), importBackupsDirName)
}

func backupBeforeImport(root string) error {
	sources := map[string]string{
		"requests.json":        requestStorePath(),
		fileStoreRootIndex:     filepath.Join(root, fileStoreRootIndex),
		fileStoreWorkspacesDir: filepath.Join(root, fileStoreWorkspacesDir),
		historyResponseDirName: historyResponseDir(),
		"request-view.json":    filepath.Join(requestStoreDir(), "request-view.json"),
	}
	found := false
	for _, source := range sources {
		if _, err := os.Stat(source); err == nil {
			found = true
		} else if !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	if !found {
		return nil
	}
	dir := importBackupsDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	partial, err := os.MkdirTemp(dir, ".partial-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(partial)
	for name, source := range sources {
		if err := copyForImportBackup(source, filepath.Join(partial, name)); err != nil {
			return err
		}
	}
	stamp := time.Now().Format("20060102-150405.000")
	if err := os.Rename(partial, filepath.Join(dir, stamp)); err != nil {
		return err
	}
	pruneImportBackups(dir)
	return syncDir(dir)
}

func pruneImportBackups(dir string) {
	backups, err := filepath.Glob(filepath.Join(dir, "[0-9]*"))
	if err != nil {
		return
	}
	for len(backups) > maxImportBackups {
		_ = os.RemoveAll(backups[0])
		backups = backups[1:]
	}
}

func copyForImportBackup(source, target string) error {
	source, err := filepath.EvalSymlinks(source)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return filepath.WalkDir(source, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(source, path)
		if err != nil {
			return err
		}
		destination := filepath.Join(target, rel)
		if entry.IsDir() {
			if entry.Name() == ".git" {
				return filepath.SkipDir
			}
			return os.MkdirAll(destination, 0o700)
		}
		if !entry.Type().IsRegular() {
			return nil
		}
		return copyFileForImportBackup(path, destination)
	})
}

func copyFileForImportBackup(source, destination string) error {
	in, err := os.Open(source)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(destination, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return fmt.Errorf("copy %s: %w", filepath.Base(source), err)
	}
	if err := out.Sync(); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}
