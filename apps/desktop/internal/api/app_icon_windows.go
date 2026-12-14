package api

import (
	"embed"
	"os"
	"path/filepath"
	"runtime"
	"unsafe"

	"golang.org/x/sys/windows"
)

//go:embed appicons/windows/*.ico
var windowsAppIcons embed.FS

var (
	iconUser32       = windows.NewLazySystemDLL("user32.dll")
	findIconWindow   = iconUser32.NewProc("FindWindowExW")
	loadIconImage    = iconUser32.NewProc("LoadImageW")
	iconMetrics      = iconUser32.NewProc("GetSystemMetrics")
	setWindowIcon    = iconUser32.NewProc("SendMessageW")
	destroyIcon      = iconUser32.NewProc("DestroyIcon")
	notifyIconChange = windows.NewLazySystemDLL("shell32.dll").NewProc("SHChangeNotify")
	windowIcons      [2]uintptr
)

func appIconWindow() uintptr {
	class, _ := windows.UTF16PtrFromString("wailsWindow")
	var window uintptr
	for {
		window, _, _ = findIconWindow.Call(0, window, uintptr(unsafe.Pointer(class)), 0)
		if window == 0 {
			return 0
		}
		var pid uint32
		if _, err := windows.GetWindowThreadProcessId(windows.HWND(window), &pid); err == nil && pid == uint32(os.Getpid()) {
			return window
		}
	}
}

func applyAppIcon(id string, _ bool) string {
	const (
		imageIcon     = 1
		loadFromFile  = 0x10
		wmSetIcon     = 0x80
		smCXSmallIcon = 49
		smCXIcon      = 11
		updateItem    = 0x2000
		pathW         = 5
	)
	path := filepath.Join(requestStoreDir(), "app-icon.ico")
	data, err := windowsAppIcons.ReadFile("appicons/windows/" + id + ".ico")
	if err != nil || writeFileAtomicMode(path, data, 0600) != nil {
		return "Could not save the Windows icon."
	}
	file, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return "Could not open the Windows icon."
	}
	defer runtime.KeepAlive(file)
	notifyIconChange.Call(updateItem, pathW, uintptr(unsafe.Pointer(file)), 0)
	window := appIconWindow()
	if window == 0 {
		return "Could not find the Kurlo window."
	}
	for i, metric := range []uintptr{smCXSmallIcon, smCXIcon} {
		size, _, _ := iconMetrics.Call(metric)
		icon, _, _ := loadIconImage.Call(0, uintptr(unsafe.Pointer(file)), imageIcon, size, size, loadFromFile)
		if icon == 0 {
			return "Could not load the Windows icon."
		}
		setWindowIcon.Call(window, wmSetIcon, uintptr(i), icon)
		if windowIcons[i] != 0 {
			destroyIcon.Call(windowIcons[i])
		}
		windowIcons[i] = icon
	}
	return ""
}
