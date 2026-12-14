package api

// #cgo LDFLAGS: -framework AppKit
// #include <stdlib.h>
// int kurloSetAppIcon(const void *, size_t, const char *, int);
import "C"

import (
	"embed"
	"unsafe"
)

//go:embed appicons/mac/*.png
var macAppIcons embed.FS

func applyAppIcon(id string, startup bool) string {
	var image []byte
	if id != classicAppIcon {
		var err error
		image, err = macAppIcons.ReadFile("appicons/mac/" + id + ".png")
		if err != nil {
			return "Could not load the app icon."
		}
	}
	path := C.CString(runningAppBundle())
	defer C.free(unsafe.Pointer(path))
	var restore C.int
	if startup {
		restore = 1
	}
	switch C.kurloSetAppIcon(unsafe.Pointer(unsafe.SliceData(image)), C.size_t(len(image)), path, restore) {
	case -1:
		return "Could not load the app icon."
	case 0:
		return "The Dock icon changed for this session. Finder could not save the icon."
	}
	return ""
}
