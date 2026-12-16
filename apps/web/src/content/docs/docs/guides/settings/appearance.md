---
title: "Appearance"
description: "Choose an app icon, set light and dark themes, and zoom the whole interface."
---

Open **Settings → Appearance** to change the theme, interface size, and app icon (unreleased).

The **Mode** row chooses **Light**, **Dark**, or **System**, then select separate light and dark variants. Each variant is shown as a miniature of Kurlo in its own colours — sidebar, request bar, a table and a highlighted response — so you can compare them before switching. System mode follows the operating-system appearance and uses the matching selected variant.

| Mode | Variants |
|------|----------|
| Light | Light, GitHub Light, JetBrains Light, VS Code Light Modern, Catppuccin Latte, Flexoki Paper, High Contrast Light |
| Dark | Dark, GitHub Dark Dimmed, JetBrains Dark, VS Code Dark Modern, One Dark, Tokyo Night, Catppuccin Mocha, Nord, Everforest, High Contrast Dark |

Every variant keeps text, method labels and status colours at a contrast ratio of at least 4.5:1; the two High Contrast variants raise text to 7:1 and draw stronger borders. Light Monochrome, Light Pastel, Dark Monochrome, Dark Pastel, Catppuccin Frappé and Catppuccin Macchiato were removed in favour of these: a saved choice moves to Light, Flexoki Paper, Dark, Everforest or Catppuccin Mocha.

![Appearance settings with six app icons and theme previews](../../../../../assets/screenshots/settings-theme.png)

Theme preferences apply only to Kurlo's UI; they do not change generated code, request headers, or response rendering.

The **Zoom** row makes the whole interface larger or smaller: **−** and **+** step from 80% to 150% and **Reset** returns to 100%. The same steps are on `Cmd/Ctrl =`, `Cmd/Ctrl -` and `Cmd/Ctrl 0`, in the command palette as **Zoom in**, **Zoom out** and **Reset zoom**, and on macOS in the **View** menu. The size is stored on this device.

On Windows and Linux Kurlo draws its own title bar: drag the top bar to move the window, double-click it to maximize, and use the buttons on the right to minimize, maximize or close. The empty spot between the request tabs and the environment switcher always stays free to grab, however many tabs are open: the tabs scroll instead of filling it. On Linux `Ctrl Q` quits.

## Code font

**Unreleased.** Code font settings will be available in a future Kurlo release.

**Code font** and **Code font size** change the text in scripts, request bodies, messages and the other code editors, and in response bodies, raw responses, response diffs and message logs, without touching the rest of the interface. Type the name of a font installed on your computer, such as `JetBrains Mono`, or several names separated by commas; Kurlo uses the first one it finds and falls back to Geist Mono. Leave the field empty to go back to Geist Mono. **−** and **+** set the size from 10 to 24 px, and **Reset** returns to 12 px. The size adds to the zoom, so at 125% zoom a 16 px code font looks like 20 px. Both are stored on this device.

## App icon

**Unreleased.** Choosing a built-in app icon will be available in a future Kurlo release.

Select a bird in the **App icon** row. A check mark shows your choice. The first icon, **Classic**, restores the original. The icon stays the same when you switch themes or workspaces. Kurlo saves it on this device and reapplies it at launch.

On macOS, Kurlo updates the Dock and asks Finder to save the icon on the app bundle so it stays visible after you quit. If the bundle is read-only, the icon changes only while Kurlo is running. Finder stores a custom icon as metadata, which can cause a strict code signature check to fail. Choose **Classic** to remove that metadata before running a strict check.

On Windows and Linux, Kurlo changes the window icon. Pinned shortcuts and launchers can keep a separate icon even after a restart. If your shortcut editor lets you choose an icon, point it to the file Kurlo updates each time you choose a bird.

- Windows uses `%APPDATA%\Kurlo\app-icon.ico`.
- Linux uses `$XDG_CONFIG_HOME/Kurlo/app-icon.png`, normally `~/.config/Kurlo/app-icon.png`. For a user launcher named `kurlo.desktop` with `Icon=kurlo`, Kurlo also links this image into the user’s hicolor theme if the icon slot is free.

## See also

- [Shortcuts](/docs/guides/settings/shortcuts/)
- [Global shortcuts](/docs/reference/keyboard-shortcuts/global/)
- [Startup and tabs](/docs/guides/settings/start-and-tabs/)
