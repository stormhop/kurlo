package api

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

const loginShellPathMarker = "__KURLO_PATH__"

var loginShellPath struct {
	once  sync.Once
	value string
}

func mcpStdioEnvironment(extra []string) []string {
	env := os.Environ()
	if runtime.GOOS != "windows" {
		env = setEnvironmentValue(env, "PATH", mergePathLists(userShellPath(), environmentValue(env, "PATH"), strings.Join(commonToolDirs(), string(os.PathListSeparator))))
	}
	for _, pair := range extra {
		key, value, ok := strings.Cut(pair, "=")
		if !ok || strings.TrimSpace(key) == "" {
			continue
		}
		env = setEnvironmentValue(env, key, value)
	}
	return env
}

func environmentKeyEqual(a, b string) bool {
	if runtime.GOOS == "windows" {
		return strings.EqualFold(a, b)
	}
	return a == b
}

func environmentValue(env []string, key string) string {
	value := ""
	for _, pair := range env {
		if name, current, ok := strings.Cut(pair, "="); ok && environmentKeyEqual(name, key) {
			value = current
		}
	}
	return value
}

func setEnvironmentValue(env []string, key, value string) []string {
	out := make([]string, 0, len(env)+1)
	for _, pair := range env {
		if name, _, ok := strings.Cut(pair, "="); ok && environmentKeyEqual(name, key) {
			continue
		}
		out = append(out, pair)
	}
	return append(out, key+"="+value)
}

func mergePathLists(lists ...string) string {
	seen := map[string]bool{}
	var dirs []string
	for _, list := range lists {
		for _, dir := range filepath.SplitList(list) {
			if dir == "" || seen[dir] {
				continue
			}
			seen[dir] = true
			dirs = append(dirs, dir)
		}
	}
	return strings.Join(dirs, string(os.PathListSeparator))
}

func commonToolDirs() []string {
	dirs := []string{"/opt/homebrew/bin", "/usr/local/bin"}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		dirs = append(dirs, filepath.Join(home, ".local", "bin"), filepath.Join(home, ".volta", "bin"), filepath.Join(home, ".bun", "bin"))
	}
	return dirs
}

func userShellPath() string {
	loginShellPath.once.Do(func() {
		loginShellPath.value = readLoginShellPath(os.Getenv("SHELL"), 5*time.Second)
	})
	return loginShellPath.value
}

func readLoginShellPath(shell string, timeout time.Duration) string {
	if shell == "" {
		shell = "/bin/sh"
		if runtime.GOOS == "darwin" {
			shell = "/bin/zsh"
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, shell, "-ilc", "printf '"+loginShellPathMarker+"%s"+loginShellPathMarker+"' \"$PATH\"")
	configureMCPStdioProcess(cmd)
	cmd.Cancel = func() error {
		killMCPStdioProcess(cmd)
		return nil
	}
	cmd.WaitDelay = time.Second
	out, _ := cmd.Output()
	return parseLoginShellPath(out)
}

func parseLoginShellPath(out []byte) string {
	marker := []byte(loginShellPathMarker)
	start := bytes.LastIndex(out, marker)
	if start < 0 {
		return ""
	}
	before := out[:start]
	open := bytes.LastIndex(before, marker)
	if open < 0 {
		return ""
	}
	return strings.TrimSpace(string(before[open+len(marker):]))
}

func lookPathIn(name, pathList string) (string, error) {
	if runtime.GOOS == "windows" || strings.ContainsAny(name, `/\`) {
		return exec.LookPath(name)
	}
	for _, dir := range filepath.SplitList(pathList) {
		if dir == "" {
			continue
		}
		candidate := filepath.Join(dir, name)
		if info, err := os.Stat(candidate); err == nil && info.Mode().IsRegular() && info.Mode().Perm()&0o111 != 0 {
			return candidate, nil
		}
	}
	return "", exec.ErrNotFound
}
