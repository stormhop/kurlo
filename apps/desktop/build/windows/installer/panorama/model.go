package panorama

import (
	"image"
	"strings"
)

const (
	width  = 566
	height = 411
	banner = 184
)

type screen int

const (
	setup screen = iota
	running
	ready
	failed
)

type action int

const (
	none action = iota
	change
	shortcut
	cancel
	primary
	minimize
	closeWindow
	minimizeButton
)

type stage int

const (
	preparing stage = iota
	checking
	webview
	copying
	finishing
	shortcuts
	removingApp
	removingLinks
	removingRegistration
)

type problem struct {
	title, detail string
	retry         bool
}

func failure(code int) problem {
	switch code {
	case 11:
		return problem{"Couldn’t install Microsoft Edge WebView2", "Kurlo needs WebView2 to run. Check your internet connection and try again.", true}
	case 12:
		return problem{"Can’t write to this folder", "Choose another installation folder or check your Windows account permissions.", false}
	case 13:
		return problem{"Couldn’t replace Kurlo", "Close Kurlo, including any running background processes, and try again.", true}
	case 14:
		return problem{"Couldn’t create a shortcut", "Check your Start menu and desktop permissions or go back to change the shortcut option.", false}
	case 15:
		return problem{"Couldn’t finish setup", "Windows couldn’t register the uninstaller. Check available disk space and try again.", true}
	case 16:
		return problem{"Couldn’t launch Kurlo", "Kurlo is installed. Try opening the app from the Start menu.", false}
	default:
		return problem{"Installation interrupted", "Check that the installer is still available and that you have enough disk space. Then try again.", true}
	}
}

type model struct {
	uninstall              bool
	page                   screen
	step                   stage
	version, arch, path    string
	dark, desktop, reduced bool
	percent                int
	elapsed                float64
	issue                  problem
	hover, down, focus     action
}

type control struct {
	id    action
	title string
	rect  image.Rectangle
}

func (m model) controls() []control {
	var c []control
	add := func(id action, name string, x, y, w, h int) {
		c = append(c, control{id, name, image.Rect(x, y, x+w, y+h)})
	}
	switch m.page {
	case setup:
		if !m.uninstall {
			add(change, "Change…", 453, 238, 87, 36)
			add(shortcut, "Create a desktop shortcut", 26, 289, 197, 32)
		}
		add(cancel, "Cancel", 357, 359, 78, 36)
		if m.uninstall {
			add(primary, "Uninstall", 444, 359, 96, 36)
		} else {
			add(primary, "Install", 444, 359, 96, 36)
		}
	case running:
		add(minimizeButton, "Minimize", 453, 359, 87, 36)
	case ready:
		if m.uninstall {
			add(primary, "Close", 444, 359, 96, 36)
		} else {
			add(cancel, "Close", 342, 359, 78, 36)
			add(primary, "Launch Kurlo", 429, 359, 111, 36)
		}
	case failed:
		add(cancel, "Cancel", 357, 359, 78, 36)
		label := "Try again"
		if !m.issue.retry {
			label = "Back"
		}
		add(primary, label, 444, 359, 96, 36)
	}
	add(minimize, "Minimize", 478, 0, 44, 34)
	if m.page != running {
		add(closeWindow, "Close", 522, 0, 44, 34)
	}
	return c
}

func (m model) hit(x, y int) action {
	for _, c := range m.controls() {
		if image.Pt(x, y).In(c.rect) {
			return c.id
		}
	}
	return none
}

func (m *model) tab(reverse bool) {
	controls := m.controls()
	at := -1
	for i, c := range controls {
		if c.id == m.focus {
			at = i
		}
	}
	if reverse {
		if at < 0 {
			at = 0
		}
		at += len(controls) - 1
	} else {
		at++
	}
	m.focus = controls[at%len(controls)].id
}

func (m *model) show(page screen) {
	m.page = page
	m.down, m.hover, m.focus = none, none, none
	m.step, m.elapsed, m.percent = preparing, 0, 0
}

func (m *model) fail(code int) {
	if m.uninstall {
		switch code {
		case 21:
			m.issue = problem{"Couldn’t remove Kurlo", "Close Kurlo and try again. If Kurlo is already closed, check that you have permission to remove it.", true}
		case 22:
			m.issue = problem{"Couldn’t finish uninstalling", "Windows couldn’t remove all shortcuts or installation details. Check your folder permissions and try again.", true}
		default:
			m.issue = problem{"Uninstall interrupted", "Windows couldn’t complete the uninstall. Try again.", true}
		}
	} else {
		m.issue = failure(code)
	}
	m.show(failed)
}

func (m model) title() string {
	if m.uninstall {
		return [...]string{"Uninstall Kurlo?", "Uninstalling Kurlo", "Kurlo uninstalled", "Uninstall paused"}[m.page]
	}
	return [...]string{"Install Kurlo", "Installing Kurlo", "Kurlo is ready", "Setup paused"}[m.page]
}

func (m model) keyAction(enter bool) action {
	if m.focus != none {
		return m.focus
	}
	if !enter || m.page == running || (m.uninstall && m.page != ready) {
		return none
	}
	return primary
}

func (m model) task() string {
	if m.uninstall {
		switch m.step {
		case removingApp:
			return "Removing application files…"
		case removingLinks:
			return "Removing shortcuts…"
		case removingRegistration:
			return "Removing installation details…"
		}
		return "Preparing to uninstall…"
	}
	switch m.step {
	case checking:
		return "Checking WebView2 Runtime…"
	case webview:
		return "Installing Microsoft Edge WebView2…"
	case copying:
		return "Copying application files…"
	case shortcuts:
		if !m.desktop {
			return "Adding Kurlo to the Start menu…"
		}
		return "Creating shortcuts…"
	case finishing:
		return "Registering Kurlo…"
	}
	return "Preparing to install…"
}

func (m model) description() string {
	return "Version " + m.version + "  ·  Windows " + m.arch
}

func (m model) workerOptions(removeOld bool) string {
	if m.uninstall {
		return " /S /PANORAMA _?=" + m.path
	}
	line := " /S /PANORAMA"
	if !m.desktop {
		line += " /NODESKTOP"
	}
	if removeOld {
		line += " /REMOVEOLD"
	}
	return line + " /D=" + m.path
}

func destination(selected string) string {
	clean := strings.TrimRight(selected, "\\")
	if strings.EqualFold(clean, "Kurlo") || strings.HasSuffix(strings.ToLower(clean), "\\kurlo") {
		return clean
	}
	return clean + "\\Kurlo"
}
