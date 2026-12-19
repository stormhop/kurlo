package panorama

import (
	"fmt"
	"path/filepath"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

type shellObject struct {
	vtable *[21]uintptr
}

//go:uintptrescapes
func (s *shellObject) call(method int, args ...uintptr) uint32 {
	hr, _, _ := syscall.SyscallN(s.vtable[method], append([]uintptr{uintptr(unsafe.Pointer(s))}, args...)...)
	return uint32(hr)
}

func pickFolder(owner uintptr, current string) (string, error) {
	const (
		release         = 2
		show            = 3
		getDisplayName  = 5
		setOptions      = 9
		setFolder       = 12
		setTitle        = 17
		getResult       = 20
		pickFolders     = 0x20
		forceFileSystem = 0x40
		pathMustExist   = 0x800
		fileSystemPath  = 0x80058000
		cancelled       = 0x800704c7
	)
	clsid, _ := windows.GUIDFromString("{DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7}")
	iid, _ := windows.GUIDFromString("{D57C7288-D4AD-4768-BE02-9D969532D960}")
	itemID, _ := windows.GUIDFromString("{43826D1E-E718-42EE-BC55-A1E261C37BFE}")
	var dialog, folder, result *shellObject
	hr, _, _ := windows.NewLazySystemDLL("ole32.dll").NewProc("CoCreateInstance").Call(
		uintptr(unsafe.Pointer(&clsid)), 0, 1, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&dialog)))
	if int32(hr) < 0 {
		return "", fmt.Errorf("CoCreateInstance (%#x)", uint32(hr))
	}
	defer dialog.call(release)
	if status := dialog.call(setOptions, pickFolders|forceFileSystem|pathMustExist); status != 0 {
		return "", fmt.Errorf("SetOptions (%#x)", status)
	}
	title := utf16("Choose where to install Kurlo")
	dialog.call(setTitle, uintptr(unsafe.Pointer(title)))
	parent := utf16(filepath.Dir(current))
	hr, _, _ = shell32.NewProc("SHCreateItemFromParsingName").Call(uintptr(unsafe.Pointer(parent)), 0, uintptr(unsafe.Pointer(&itemID)), uintptr(unsafe.Pointer(&folder)))
	if int32(hr) >= 0 {
		dialog.call(setFolder, uintptr(unsafe.Pointer(folder)))
		folder.call(release)
	}
	if status := dialog.call(show, owner); status == cancelled {
		return "", nil
	} else if status != 0 {
		return "", fmt.Errorf("Show (%#x)", status)
	}
	if status := dialog.call(getResult, uintptr(unsafe.Pointer(&result))); status != 0 {
		return "", fmt.Errorf("GetResult (%#x)", status)
	}
	defer result.call(release)
	var path *uint16
	if status := result.call(getDisplayName, fileSystemPath, uintptr(unsafe.Pointer(&path))); status != 0 {
		return "", fmt.Errorf("GetDisplayName (%#x)", status)
	}
	defer windows.CoTaskMemFree(unsafe.Pointer(path))
	return windows.UTF16PtrToString(path), nil
}
