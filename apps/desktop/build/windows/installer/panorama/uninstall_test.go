package panorama

import (
	"os"
	"path/filepath"
	"testing"
)

func TestUninstallConfirmation(t *testing.T) {
	m := model{uninstall: true}
	if m.keyAction(true) != none || m.keyAction(false) != none {
		t.Fatal("unfocused keys must not uninstall")
	}
	if m.hit(482, 253) != none || m.hit(120, 303) != none {
		t.Fatal("installation options still active")
	}
	if m.hit(495, 375) != primary || m.hit(390, 375) != cancel {
		t.Fatal("incorrect uninstall actions")
	}
	m.tab(false)
	if m.keyAction(true) != cancel {
		t.Fatal("first tab should focus cancel")
	}
	m.tab(false)
	if m.keyAction(true) != primary {
		t.Fatal("keyboard confirmation unavailable")
	}
	m.show(running)
	if m.keyAction(true) != none || m.hit(485, 375) != minimizeButton {
		t.Fatal("uninstall can start twice")
	}
	for _, code := range []int{21, 22, 2} {
		m.fail(code)
		if !m.issue.retry || m.keyAction(true) != none || m.controls()[1].title != "Try again" {
			t.Errorf("retry state for %d: %+v", code, m)
		}
	}
	m.show(ready)
	if m.controls()[0].title != "Close" || m.hit(386, 375) != none || m.keyAction(true) != primary {
		t.Fatal("unexpected action after uninstall")
	}
}

func TestWorkerCommandLines(t *testing.T) {
	const dir = "D:\\Тест Kurlo\\Рабочая папка\\Kurlo"
	m := model{path: dir, desktop: true}
	if got := m.workerOptions(false); got != " /S /PANORAMA /D="+dir {
		t.Fatal(got)
	}
	m.desktop = false
	if got := m.workerOptions(true); got != " /S /PANORAMA /NODESKTOP /REMOVEOLD /D="+dir {
		t.Fatal(got)
	}
	m.uninstall = true
	if got := m.workerOptions(true); got != " /S /PANORAMA _?="+dir {
		t.Fatal(got)
	}
}

func TestUninstallProgress(t *testing.T) {
	m := model{uninstall: true, page: running}
	j := &job{}
	for _, step := range []struct{ data, label string }{
		{"6", "Removing application files…"},
		{"7", "Removing shortcuts…"},
		{"8", "Removing installation details…"},
	} {
		if _, err := j.Write([]byte(step.data)); err != nil {
			t.Fatal(err)
		}
		j.update(&m)
		if m.task() != step.label || m.percent != 0 {
			t.Fatalf("step %s: %q, %d", step.data, m.task(), m.percent)
		}
	}
}

func TestUninstallCompletion(t *testing.T) {
	m := model{path: t.TempDir()}
	for _, name := range []string{"Kurlo.exe", "uninstall.exe", "other.txt"} {
		if err := os.WriteFile(filepath.Join(m.path, name), []byte("test"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	check := func(want int) {
		t.Helper()
		if got := m.verifyFiles("Kurlo.exe", 4); got != want {
			t.Fatalf("verification code %d, want %d", got, want)
		}
	}
	check(0)
	m.uninstall = true
	check(21)
	if err := os.Remove(filepath.Join(m.path, "Kurlo.exe")); err != nil {
		t.Fatal(err)
	}
	check(22)
	if err := os.Remove(filepath.Join(m.path, "uninstall.exe")); err != nil {
		t.Fatal(err)
	}
	check(0)
	m.uninstall = false
	check(13)
}
