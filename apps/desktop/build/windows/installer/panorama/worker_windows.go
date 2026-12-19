package panorama

import (
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
)

func (w *window) start() {
	remove := false
	if w.legacy {
		answer, _ := windows.MessageBox(windows.HWND(w.hwnd), utf16("An older copy of Kurlo is installed for all users in Program Files. Remove that copy now? Windows will ask for permission once. Your requests, collections and settings are kept."), utf16("Kurlo Setup"), windows.MB_YESNO|windows.MB_ICONQUESTION|windows.MB_DEFBUTTON2)
		const idYes = 6
		remove = answer == idYes
	}
	job := &job{start: time.Now(), size: w.bytes, result: make(chan int, 1)}
	cmd := exec.Command(w.installer)
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: syscall.EscapeArg(w.installer) + w.workerOptions(remove)}
	cmd.Stdout = job
	cmd.WaitDelay = 2 * time.Second
	cmd.Dir = filepath.Dir(w.installer)
	if err := cmd.Start(); err != nil {
		w.fail(2)
		return
	}
	w.legacy = false
	if !w.uninstall {
		job.staging = filepath.Join(w.path, ".kurlo-setup-"+strconv.Itoa(cmd.Process.Pid), w.product)
	}
	w.job = job
	w.show(running)
	setTimer.Call(w.hwnd, 1, 33, 0)
	go func() {
		code := 0
		if err := cmd.Wait(); err != nil && !errors.Is(err, exec.ErrWaitDelay) {
			code = cmd.ProcessState.ExitCode()
			if code <= 0 {
				code = 2
			}
		}
		job.result <- code
	}()
}

func (w *window) tick() {
	if w.job == nil {
		return
	}
	select {
	case code := <-w.job.result:
		killTimer.Call(w.hwnd, 1)
		w.job = nil
		if code == 0 {
			code = w.verifyFiles(w.product, w.bytes)
		}
		if code != 0 {
			w.fail(code)
		} else {
			w.exit = 0
			w.show(ready)
		}
	default:
		w.job.update(&w.model)
	}
	w.refresh()
}

func (w *window) activate(id action) {
	switch id {
	case minimize, minimizeButton:
		showWindow.Call(w.hwnd, 6)
	case cancel, closeWindow:
		if w.page != running {
			destroyWindow.Call(w.hwnd)
		}
		return
	case shortcut:
		w.desktop = !w.desktop
	case change:
		dir, err := pickFolder(w.hwnd, w.path)
		if err != nil {
			windows.MessageBox(windows.HWND(w.hwnd), utf16(fmt.Sprintf("Couldn’t open the folder picker. %v", err)), utf16("Kurlo Setup"), windows.MB_ICONERROR)
		} else if dir != "" {
			w.path = destination(dir)
		}
	case primary:
		switch w.page {
		case failed:
			if w.issue.retry {
				w.start()
			} else if w.exit == 0 {
				w.show(ready)
			} else {
				w.show(setup)
			}
		case setup:
			w.start()
		case ready:
			if w.uninstall {
				destroyWindow.Call(w.hwnd)
				return
			}
			cmd := exec.Command(filepath.Join(w.path, w.product))
			cmd.Dir = w.path
			if err := cmd.Start(); err != nil {
				w.fail(16)
			} else {
				cmd.Process.Release()
				destroyWindow.Call(w.hwnd)
				return
			}
		}
	}
	w.refresh()
}
