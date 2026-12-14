//go:build linux && cgo && (production || dev)

package api

// #cgo pkg-config: gtk+-3.0
// int kurloSetWindowIcon(const void *, size_t);
import "C"

import (
	"embed"
	"path/filepath"
	"unsafe"
)

//go:embed appicons/linux/*.png
var linuxAppIcons embed.FS

func applyAppIcon(id string, startup bool) string {
	data, err := linuxAppIcons.ReadFile("appicons/linux/" + id + ".png")
	if err != nil || C.kurloSetWindowIcon(unsafe.Pointer(&data[0]), C.size_t(len(data))) == 0 {
		return "Could not load the Linux window icon."
	}
	if startup && id == classicAppIcon {
		return ""
	}
	path := filepath.Join(requestStoreDir(), "app-icon.png")
	if err := writeFileAtomicMode(path, data, 0600); err != nil {
		return "The window icon changed, but Kurlo could not save the launcher icon."
	}
	if err := updateLinuxLauncherIcon(path, id == classicAppIcon); err != nil {
		return "The window icon changed, but Kurlo could not update the launcher icon."
	}
	return ""
}
