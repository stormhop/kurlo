//go:build (!darwin && !windows && !linux) || (darwin && !cgo) || (linux && (!cgo || (!production && !dev)))

package api

func applyAppIcon(id string, startup bool) string {
	return "App icons are unavailable in this build."
}
