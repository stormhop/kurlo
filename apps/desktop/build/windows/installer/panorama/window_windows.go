package panorama

import (
	"runtime"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var (
	user32        = windows.NewLazySystemDLL("user32.dll")
	gdi32         = windows.NewLazySystemDLL("gdi32.dll")
	shell32       = windows.NewLazySystemDLL("shell32.dll")
	showWindow    = user32.NewProc("ShowWindow")
	destroyWindow = user32.NewProc("DestroyWindow")
	defWindowProc = user32.NewProc("DefWindowProcW")
	invalidate    = user32.NewProc("InvalidateRect")
	beginPaint    = user32.NewProc("BeginPaint")
	endPaint      = user32.NewProc("EndPaint")
	setTimer      = user32.NewProc("SetTimer")
	killTimer     = user32.NewProc("KillTimer")
	sendMessage   = user32.NewProc("SendMessageW")
	loadCursor    = user32.NewProc("LoadCursorW")
	setCursor     = user32.NewProc("SetCursor")
	stretchDIBits = gdi32.NewProc("StretchDIBits")
)

type windowClass struct {
	size, style                        uint32
	proc                               uintptr
	classExtra, windowExtra            int32
	instance, icon, cursor, background uintptr
	menu, name                         *uint16
	smallIcon                          uintptr
}

type point struct{ x, y int32 }
type rectangle struct{ left, top, right, bottom int32 }
type message struct {
	window  uintptr
	id      uint32
	wp, lp  uintptr
	time    uint32
	point   point
	private uint32
}
type paintStruct struct {
	dc              uintptr
	erase           int32
	rect            rectangle
	restore, update int32
	reserved        [32]byte
}
type bitmap struct {
	size               uint32
	width, height      int32
	planes, bits       uint16
	compression, bytes uint32
	x, y               int32
	used, important    uint32
}

type window struct {
	model
	installer, product string
	bytes              int64
	legacy             bool
	hwnd               uintptr
	view               *canvas
	job                *job
	exit               int
	tracking           bool
}

func utf16(s string) *uint16 {
	return windows.StringToUTF16Ptr(s)
}

func (w *window) refresh() {
	invalidate.Call(w.hwnd, 0, 0)
}

func (w *window) settings() {
	key, err := registry.OpenKey(registry.CURRENT_USER, "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", registry.QUERY_VALUE)
	if err == nil {
		n, _, err := key.GetIntegerValue("AppsUseLightTheme")
		w.dark = err == nil && n == 0
		key.Close()
	}
	var animate uint32
	ok, _, _ := user32.NewProc("SystemParametersInfoW").Call(0x1042, 0, uintptr(unsafe.Pointer(&animate)), 0)
	w.reduced = ok != 0 && animate == 0
	w.refresh()
}

func (w *window) layout(dpi int, center bool) {
	if dpi <= 0 {
		dpi = 96
	}
	w.view = newCanvas(dpi)
	size := w.view.Bounds().Size()
	var rect rectangle
	if center {
		user32.NewProc("SystemParametersInfoW").Call(0x30, 0, uintptr(unsafe.Pointer(&rect)), 0)
		rect.left += (rect.right - rect.left - int32(size.X)) / 2
		rect.top += (rect.bottom - rect.top - int32(size.Y)) / 2
	} else {
		user32.NewProc("GetWindowRect").Call(w.hwnd, uintptr(unsafe.Pointer(&rect)))
	}
	user32.NewProc("SetWindowPos").Call(w.hwnd, 0, uintptr(rect.left), uintptr(rect.top), uintptr(size.X), uintptr(size.Y), 0x14)
	d := uintptr(w.view.px(20))
	mask, _, _ := gdi32.NewProc("CreateRoundRectRgn").Call(0, 0, uintptr(size.X+1), uintptr(size.Y+1), d, d)
	if mask != 0 {
		if ok, _, _ := user32.NewProc("SetWindowRgn").Call(w.hwnd, mask, 1); ok == 0 {
			gdi32.NewProc("DeleteObject").Call(mask)
		}
	}
	w.refresh()
}

func (w *window) paint() {
	var ps paintStruct
	dc, _, _ := beginPaint.Call(w.hwnd, uintptr(unsafe.Pointer(&ps)))
	defer endPaint.Call(w.hwnd, uintptr(unsafe.Pointer(&ps)))
	w.render(dc)
}

func (w *window) render(dc uintptr) {
	m := w.model
	for _, ch := range m.path {
		if _, ok := w.view.face(regular, ch).GlyphAdvance(ch); !ok {
			m.path = ""
			break
		}
	}
	w.view.paint(m)
	pixels := w.view.Pix
	for i := 0; i < len(pixels); i += 4 {
		pixels[i], pixels[i+2] = pixels[i+2], pixels[i]
	}
	size := w.view.Bounds().Size()
	info := bitmap{size: 40, width: int32(size.X), height: -int32(size.Y), planes: 1, bits: 32}
	x, y := uintptr(size.X), uintptr(size.Y)
	stretchDIBits.Call(dc, 0, 0, x, y, 0, 0, x, y, uintptr(unsafe.Pointer(&pixels[0])), uintptr(unsafe.Pointer(&info)), 0, 0xcc0020)
	if m.path == "" && w.path != "" && w.page != failed {
		w.systemPath(dc)
	}
}

func (w *window) systemPath(dc uintptr) {
	const (
		singleLine     = 0x20
		verticalCenter = 4
		noPrefix       = 0x800
		pathEllipsis   = 0x4000
	)
	c := w.view
	r, col := c.area(63, 239, 368, 34), c.text
	switch w.page {
	case setup:
		if w.uninstall {
			r = c.area(63, 239, 465, 34)
		}
	case running:
		r, col = c.area(50, 273, 490, 20), c.muted
	case ready:
		r, col = c.area(56, 234, 484, 20), c.secondary
	}
	bounds := rectangle{int32(r.Min.X), int32(r.Min.Y), int32(r.Max.X), int32(r.Max.Y)}
	font, _, _ := gdi32.NewProc("CreateFontW").Call(uintptr(-c.px(13)), 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 5, 0, uintptr(unsafe.Pointer(utf16("Segoe UI"))))
	old, _, _ := gdi32.NewProc("SelectObject").Call(dc, font)
	gdi32.NewProc("SetBkMode").Call(dc, 1)
	gdi32.NewProc("SetTextColor").Call(dc, uintptr(col&0xff00|col>>16|(col&0xff)<<16))
	user32.NewProc("DrawTextW").Call(dc, uintptr(unsafe.Pointer(utf16(w.path))), ^uintptr(0), uintptr(unsafe.Pointer(&bounds)), singleLine|verticalCenter|noPrefix|pathEllipsis)
	gdi32.NewProc("SelectObject").Call(dc, old)
	gdi32.NewProc("DeleteObject").Call(font)
}

func (w *window) pointer(lp uintptr) (int, int) {
	return int(float64(int16(lp)) / w.view.scale), int(float64(int16(lp>>16)) / w.view.scale)
}

func (w *window) move(lp uintptr) {
	next := w.hit(w.pointer(lp))
	if !w.tracking {
		track := struct {
			size, flags uint32
			hwnd        uintptr
			hover       uint32
		}{flags: 2, hwnd: w.hwnd}
		track.size = uint32(unsafe.Sizeof(track))
		ok, _, _ := user32.NewProc("TrackMouseEvent").Call(uintptr(unsafe.Pointer(&track)))
		w.tracking = ok != 0
	}
	if next != none {
		cursor, _, _ := loadCursor.Call(0, 32649)
		setCursor.Call(cursor)
	}
	if w.hover != next {
		w.hover = next
		w.refresh()
	}
}

func (w *window) key(key uintptr) {
	switch key {
	case 9:
		shift, _, _ := user32.NewProc("GetKeyState").Call(0x10)
		w.tab(int16(shift) < 0)
		w.refresh()
	case 27:
		w.activate(cancel)
	case 13, 32:
		if id := w.keyAction(key == 13); id != none {
			w.activate(id)
		}
	}
}

func (w *window) proc(hwnd, msg, wp, lp uintptr) uintptr {
	if w.view != nil {
		switch msg {
		case 0x000f:
			w.paint()
			return 0
		case 0x0318:
			w.render(wp)
			return 0
		case 0x0014:
			return 1
		case 0x001a, 0x031a:
			w.settings()
			return 0
		case 0x02e0:
			w.layout(int(wp&0xffff), false)
			return 0
		case 0x0200:
			w.move(lp)
			return 0
		case 0x02a3:
			w.tracking = false
			w.hover = none
			w.refresh()
			return 0
		case 0x0201:
			x, y := w.pointer(lp)
			w.focus = none
			w.down = w.hit(x, y)
			if w.down != none {
				user32.NewProc("SetCapture").Call(hwnd)
			} else if y < banner {
				sendMessage.Call(hwnd, 0xa1, 2, 0)
			}
			w.refresh()
			return 0
		case 0x0202:
			id := w.down
			w.down = none
			user32.NewProc("ReleaseCapture").Call()
			if id != none && id == w.hit(w.pointer(lp)) {
				w.activate(id)
			}
			w.refresh()
			return 0
		case 0x0215:
			w.down = none
			w.refresh()
			return 0
		case 0x0100:
			if lp&(1<<30) == 0 || wp == 9 {
				w.key(wp)
			}
			return 0
		case 0x0113:
			if wp == 1 {
				w.tick()
			}
			return 0
		case 0x0010:
			w.activate(closeWindow)
			return 0
		case 0x0002:
			user32.NewProc("PostQuitMessage").Call(0)
			return 0
		}
	}
	ret, _, _ := defWindowProc.Call(hwnd, msg, wp, lp)
	return ret
}

func Run(installer, path, version, product, mode string, size int64) int {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	user32.NewProc("SetProcessDpiAwarenessContext").Call(^uintptr(3))
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED); err == nil {
		defer windows.CoUninitialize()
	}
	arch := "x64"
	if runtime.GOARCH == "arm64" {
		arch = "Arm64"
	}
	w := &window{
		installer: installer, product: product, legacy: mode == "upgrade", bytes: size, exit: 1,
		model: model{version: version, path: path, arch: arch, desktop: true, uninstall: mode == "uninstall"},
	}
	var module windows.Handle
	if err := windows.GetModuleHandleEx(2, nil, &module); err != nil {
		return 2
	}
	cls := windowClass{name: utf16("KurloPanorama"), instance: uintptr(module), proc: syscall.NewCallback(w.proc), style: 0x20000}
	cls.size = uint32(unsafe.Sizeof(cls))
	cls.cursor, _, _ = loadCursor.Call(0, 32512)
	shell32.NewProc("ExtractIconExW").Call(uintptr(unsafe.Pointer(utf16(installer))), 0, uintptr(unsafe.Pointer(&cls.icon)), uintptr(unsafe.Pointer(&cls.smallIcon)), 1)
	if atom, _, _ := user32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&cls))); atom == 0 {
		return 2
	}
	name := utf16("Kurlo Setup")
	if w.uninstall {
		name = utf16("Uninstall Kurlo")
	}
	hwnd, _, _ := user32.NewProc("CreateWindowExW").Call(0x40000, uintptr(unsafe.Pointer(cls.name)), uintptr(unsafe.Pointer(name)), 0x800a0000, 0, 0, width, height, 0, 0, cls.instance, 0)
	if hwnd == 0 {
		return 2
	}
	w.hwnd = hwnd
	dpi, _, _ := user32.NewProc("GetDpiForWindow").Call(hwnd)
	w.settings()
	w.layout(int(dpi), true)
	showWindow.Call(hwnd, 5)
	user32.NewProc("SetForegroundWindow").Call(hwnd)
	get := user32.NewProc("GetMessageW")
	translate := user32.NewProc("TranslateMessage")
	dispatch := user32.NewProc("DispatchMessageW")
	var msg message
	for {
		ok, _, _ := get.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(ok) <= 0 {
			break
		}
		translate.Call(uintptr(unsafe.Pointer(&msg)))
		dispatch.Call(uintptr(unsafe.Pointer(&msg)))
	}
	return w.exit
}
