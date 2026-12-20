---
title: "Updates and support"
description: "Check for and install updates, choose an update mode, and reach support from the About tab."
---

Choose how Kurlo updates, and find what you need to report a problem.

## Updates

Updates live in the **About** tab, under the version. The first row shows the current state and one action: **Check for updates**, **Check again**, **Install** or **Download**, **Restart now**, or **Try again** after an error. When a new release is found, its notes appear below the list.

Choose an **Update mode** for this device.

- **Manual** skips the startup check. Press **Check for updates** when you want to check GitHub for a release.
- **Notify me** (default) checks after launch. When a release is available, select **View** in the notification to open **About**.
- **Install automatically** installs a discovered release in the background and asks you to restart. This option is available on builds that support in-place installation.

Development builds created with `make dev` or `go run` have the release updater disabled.

When updates are disabled by administrator policy (`policy.json`) or `KURLO_DISABLE_UPDATES=1`, **About** shows **Updates disabled** and locks **Update mode**. When your organization serves updates from an internal mirror, **About** shows an **Update source** row with the mirror's host. See [Air-gapped & restricted networks](/docs/getting-started/installation/air-gapped/).

For a Windows MSIX installation, download and open the next `.msix` package to upgrade in place. The package directory is managed by Windows.

## What's new

The first time Kurlo starts after updating to a new version, it opens a **What's new** screen with that release's notes. It appears once per version: relaunching the same build, downgrading, and a first-ever install all stay quiet — a brand-new user has nothing to catch up on.

The first launch after updating from a 2.x version to 3.0 or later shows **Meet Agent mode** instead: the three agents you can use, with **Try Agent mode** to open the [Agent](/docs/guides/agent/) tab and **All changes** for the release notes. **Later** closes it, and it does not come back.

![Meet Agent mode, shown once after updating to Kurlo 3.0](../../../../../assets/screenshots/agent-spotlight.png)

You can reopen it any time from **About → What's new**. The notes are bundled with the build, so the screen works offline and always describes the version you are actually running.

## Support and About

**Help & support** opens a screen in two groups. Under **Help**, **Report a bug** opens the GitHub bug report form, **Ask a question** opens GitHub Discussions, and **Diagnostics** copies a summary (version, platform, Git and storage state) to paste into an issue or opens the folder holding `kurlo.log`. Under **Support Kurlo** you can star the repository, subscribe on Boosty or leave a one-time tip on DonationAlerts (see [Support Kurlo](/docs/support/)). **About** shows the installed Kurlo version and platform; include both when reporting a problem.

For common failures, start with [Troubleshooting](/docs/troubleshooting/).
