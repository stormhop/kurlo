---
title: "Installation"
description: "Get past macOS Gatekeeper and Windows SmartScreen warnings, and fix AppImage and GTK errors on Linux."
---

Resolve first-launch OS security prompts and missing desktop runtime libraries on macOS, Windows, and Linux.

## macOS: "Kurlo Not Opened" or "Apple could not verify Kurlo"

Kurlo 3.3.3 and earlier shipped without Apple notarization. For those versions, [verify the download](/docs/getting-started/installation/verify/) before using **System Settings → Privacy & Security → Open Anyway**.

For newer releases, leave Gatekeeper enabled. Download the DMG again from the [official releases page](https://github.com/stormhop/kurlo/releases/latest) and [verify it](/docs/getting-started/installation/verify/). If the warning persists, report the Kurlo version, macOS version and exact message.

## macOS: "Kurlo is damaged and can't be opened"

Discard the downloaded copy and download the DMG again. Check its SHA-256 hash against the release checksums before reinstalling. If the hash differs, do not open it.

## Windows: SmartScreen warning "Windows protected your PC"

Confirm the installer or the portable app came from the official release repository and verify its SHA-256 checksum, then click **More info** → **Run anyway**. Neither the NSIS installer nor the portable `.exe` is currently Authenticode-signed. In-app updater binaries are separately verified by SHA-256 and minisign before installation.

## WebView2 setup paused on Windows

Kurlo needs Microsoft Edge WebView2. If setup pauses, check your internet connection and select **Try again**. On a managed PC, ask your administrator to install the [WebView2 Evergreen Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) and run the Kurlo installer again.

## Linux: AppImage won't launch

The most common cause is a missing executable bit:

```bash
chmod +x kurlo-*.AppImage
./kurlo-*.AppImage
```

If you see `libfuse.so.2: cannot open shared object file`, install FUSE 2:

```bash
sudo apt install libfuse2     # Debian/Ubuntu
sudo dnf install fuse-libs    # Fedora
```

## Linux: GTK / WebKit errors

An error such as `libwebkit2gtk-4.1.so.0: cannot open shared object file` means the GTK 3 or WebKitGTK 4.1 runtime is missing. Install it:

```bash
# Debian / Ubuntu
sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0

# Fedora
sudo dnf install gtk3 webkit2gtk4.1
```

Kurlo 2.2.2 and earlier linked against WebKitGTK 4.0, which Ubuntu 24.04 and later no longer ship, so those versions fail on them with `libwebkit2gtk-4.0.so.37: cannot open shared object file`. Use a newer release.

## See also

- [Installation](/docs/getting-started/installation/)
- [Verify the download](/docs/getting-started/installation/verify/)
- [Updates](/docs/troubleshooting/updates/)
