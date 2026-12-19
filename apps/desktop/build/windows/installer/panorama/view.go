package panorama

import (
	"image"
	"image/draw"
	"math"
	"strconv"

	"golang.org/x/image/math/fixed"
)

const white = 0xffffff

func (c *canvas) header(m model) {
	draw.Draw(c.RGBA, c.sky.Bounds(), c.sky, image.Point{}, draw.Src)
	c.label(28, 83, display, m.title(), white)
	c.label(28, 113, regular, m.description(), 0xdcdefd)
	x, y, index := 310, 97, 0
	if (m.page == ready) != m.uninstall {
		x, y = 349, 94
	}
	if m.page == running {
		x, y, index = 330, 65, 6
		if !m.reduced {
			rise := (1 - math.Cos(2*math.Pi*m.elapsed/1.1)) / 2
			x += int(3 * rise)
			y -= int(5 * rise)
			index = 5 + int(math.Round(4*math.Sin(2*math.Pi*m.elapsed/.36)))
		}
	}
	bird := c.birds[index]
	draw.Draw(c.RGBA, bird.Bounds().Add(image.Pt(c.px(x), c.px(y))), bird, image.Point{}, draw.Over)
	if m.hover == minimize {
		c.box(478, 0, 44, 34, 0, 0x444775)
	}
	if m.hover == closeWindow {
		c.box(522, 0, 44, 34, 0, 0xc42b1c)
	}
	c.line(white, 1.1, 495, 17.5, 505, 17.5)
	closeColor := uint32(white)
	if m.page == running {
		closeColor = 0x8e8da5
	}
	c.line(closeColor, 1.2, 539.8, 12.8, 548.2, 21.2)
	c.line(closeColor, 1.2, 548.2, 12.8, 539.8, 21.2)
}

func (c *canvas) folder(x, y float64) {
	c.line(c.muted, 1.25, x+1, y+12, x+1, y+3, x+2, y+2, x+6, y+2, x+8, y+4, x+14, y+4, x+15, y+5, x+15, y+12, x+14, y+13, x+2, y+13, x+1, y+12)
}

func (c *canvas) tick(x, y float64, col uint32) {
	c.line(col, 1.65, x, y+3, x+3.1, y+6.1, x+9.4, y)
}

func (c *canvas) circle(x, y int, col uint32) {
	c.box(x, y, 16, 16, 8, col)
	c.box(x+1, y+1, 14, 14, 7, c.bg)
}

func (c *canvas) scope() {
	c.box(30, 369, 8, 8, 4, c.muted)
	c.box(31, 370, 6, 6, 3, c.bg)
	c.line(c.muted, 1.25, 28.5, 383.5, 28.5, 381, 29.5, 379.5, 31, 379, 37, 379, 38.5, 379.5, 39.5, 381, 39.5, 383.5)
	c.label(49, 381, regular, "For your Windows account", c.muted)
}

func (c *canvas) settings(m model) {
	text, fieldWidth := "Install location", 417
	if m.uninstall {
		text, fieldWidth = "This will remove Kurlo and its shortcuts.", 514
	}
	c.label(26, 225, heading, text, c.text)
	c.box(26, 238, fieldWidth, 36, 8, c.divider)
	c.box(27, 239, fieldWidth-2, 34, 7, c.field)
	c.folder(38, 248)
	c.label(63, 260, regular, c.fit(m.path, fieldWidth-49), c.text)
	c.scope()
	if m.uninstall {
		c.circle(26, 297, c.success)
		c.tick(29.3, 302, c.success)
		c.label(51, 310, regular, "Your workspaces and settings will stay on this PC.", c.text)
		return
	}
	if m.desktop {
		fill := c.accent
		if m.hover == shortcut {
			fill = c.active
		}
		c.box(26, 297, 16, 16, 4, fill)
		c.tick(29.3, 302, white)
	} else {
		fill := c.border
		if m.hover == shortcut {
			fill = c.accent
		}
		c.box(26, 297, 16, 16, 4, fill)
		c.box(27, 298, 14, 14, 3, c.field)
	}
	c.label(51, 310, regular, "Create a desktop shortcut", c.text)
}

func (c *canvas) progress(m model) {
	c.label(26, 231, heading, m.task(), c.text)
	c.box(26, 250, 514, 6, 3, c.divider)
	if m.uninstall || m.step < copying {
		x := 26
		if !m.reduced {
			x += int(197 * (1 - math.Cos(math.Pi*m.elapsed*1.35)))
		}
		c.box(x, 250, 120, 6, 3, c.accent)
	} else {
		value := strconv.Itoa(m.percent) + "%"
		c.write(fixed.I(c.px(540))-c.measure(regular, value), 231, regular, value, c.secondary, true)
		c.box(26, 250, 514*m.percent/100, 6, 3, c.accent)
	}
	c.folder(26, 275)
	c.label(50, 287, regular, c.fit(m.path, 490), c.muted)
	c.scope()
}

func (c *canvas) complete(m model) {
	for _, y := range []int{212, 270} {
		c.circle(27, y, c.success)
		c.tick(30.5, float64(y)+5, c.success)
	}
	location := "Installed in"
	if m.uninstall {
		location = "Removed from"
	}
	c.label(56, 226, heading, location, c.text)
	c.label(56, 248, regular, c.fit(m.path, 484), c.secondary)
	what, where := "Shortcut created", "Start menu"
	if m.uninstall {
		what, where = "Workspaces and settings kept", "They’ll be available if you reinstall Kurlo."
	} else if m.desktop {
		what, where = "Shortcuts created", "Start menu and desktop"
	}
	c.label(56, 284, heading, what, c.text)
	c.label(56, 306, regular, where, c.secondary)
}

func (c *canvas) message(issue problem) {
	c.circle(27, 224, c.danger)
	c.line(c.danger, 1.6, 35, 227, 35, 233)
	c.box(34, 235, 2, 2, 1, c.danger)
	c.label(56, 238, heading, issue.title, c.text)
	c.wrapped(issue.detail, 56, 260, 473)
}

func (c *canvas) button(b control, m model) {
	x, y, w, h := b.rect.Min.X, b.rect.Min.Y, b.rect.Dx(), b.rect.Dy()
	bg, edge, text := c.bg, c.border, c.secondary
	if b.id == primary {
		bg, edge, text = c.accent, c.accent, white
		pressed := m.hover == b.id || m.down == b.id
		if m.uninstall && m.page == setup {
			bg = 0xc3352b
			if pressed {
				bg = 0xa62c24
			}
			edge = bg
		} else if pressed {
			bg, edge = c.active, c.active
		}
	} else if m.hover == b.id || m.down == b.id {
		bg, text = c.hover, c.text
	}
	c.box(x, y, w, h, 8, edge)
	c.box(x+1, y+1, w-2, h-2, 7, bg)
	left := (fixed.I(c.px(x)+c.px(x+w)) - c.measure(buttonText, b.title)) / 2
	baseline := y + 22
	if m.down == b.id {
		baseline++
	}
	c.write(left, baseline, buttonText, b.title, text, true)
}

func (c *canvas) paint(m model) {
	c.palette = light
	if m.dark {
		c.palette = dark
	}
	c.box(0, banner, width, height-banner, 0, c.bg)
	c.header(m)
	c.box(0, 342, width, 1, 0, c.divider)
	switch m.page {
	case setup:
		c.settings(m)
	case running:
		c.progress(m)
	case ready:
		c.complete(m)
	case failed:
		c.message(m.issue)
	}
	for _, b := range m.controls() {
		if b.id != shortcut && b.id != closeWindow && b.id != minimize {
			c.button(b, m)
		}
		if b.id == m.focus {
			r := b.rect.Inset(2)
			x, y, u, v := float64(r.Min.X), float64(r.Min.Y), float64(r.Max.X), float64(r.Max.Y)
			col := c.accent
			if b.id == primary || b.id == minimize || b.id == closeWindow {
				col = white
			}
			c.line(col, 1.2, x+3, y, u-3, y, u, y+3, u, v-3, u-3, v, x+3, v, x, v-3, x, y+3, x+3, y)
		}
	}
}
