package main

import (
	"os"
	"strconv"

	"github.com/stormhop/kurlo/apps/desktop/build/windows/installer/panorama"
)

var payloadSize string

func main() {
	size, err := strconv.ParseInt(payloadSize, 10, 64)
	if err != nil || size <= 0 || len(os.Args) != 6 {
		os.Exit(2)
	}
	switch os.Args[5] {
	case "install", "upgrade", "uninstall":
		os.Exit(panorama.Run(os.Args[1], os.Args[2], os.Args[3], os.Args[4], os.Args[5], size))
	default:
		os.Exit(2)
	}
}
