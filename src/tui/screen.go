package main

import "strings"

// A tiny fixed-width ANSI canvas.
//
// Every cell keeps its foreground and background style separately, so a sprite
// can be painted over the sky or the ground without punching a terminal-default
// hole underneath it. Wide glyphs (CJK, fullwidth forms and emoji) occupy two
// cells: the glyph lives in the left cell and an internal sentinel fills the
// right one, so layout maths always works in terminal columns rather than Go
// rune counts. Lines() returns plain text for tests and non-colour clients,
// AnsiLines() groups neighbouring cells with the same style into as few escape
// sequences as possible.

const ansiReset = "\x1b[0m"
const wideTail rune = 0

// Canvas is a fixed-size grid of styled runes.
type Canvas struct {
	Width  int
	Height int
	chars  []rune
	fg     []string
	bg     []string
}

// NewCanvas creates an 80x24-style buffer filled with spaces.
func NewCanvas(width, height int) *Canvas {
	c := &Canvas{
		Width:  width,
		Height: height,
		chars:  make([]rune, width*height),
		fg:     make([]string, width*height),
		bg:     make([]string, width*height),
	}
	for i := range c.chars {
		c.chars[i] = ' '
	}
	return c
}

// CharWidth reports the terminal columns used by one rune: 2 for East Asian
// wide glyphs and emoji, 1 otherwise.
func CharWidth(char rune) int {
	cp := int(char)
	if cp == 0 {
		return 0
	}
	if (cp >= 0x1100 && cp <= 0x115f) ||
		(cp >= 0x2e80 && cp <= 0x303e) ||
		(cp >= 0x3041 && cp <= 0x33ff) ||
		(cp >= 0x3400 && cp <= 0x4dbf) ||
		(cp >= 0x4e00 && cp <= 0x9fff) ||
		(cp >= 0xa000 && cp <= 0xa4cf) ||
		(cp >= 0xac00 && cp <= 0xd7a3) ||
		(cp >= 0xf900 && cp <= 0xfaff) ||
		(cp >= 0xfe10 && cp <= 0xfe19) ||
		(cp >= 0xfe30 && cp <= 0xfe6f) ||
		(cp >= 0xff00 && cp <= 0xff60) ||
		(cp >= 0xffe0 && cp <= 0xffe6) ||
		(cp >= 0x1f300 && cp <= 0x1faff) ||
		(cp >= 0x20000 && cp <= 0x3fffd) {
		return 2
	}
	return 1
}

// DisplayWidth reports the terminal columns used by a string.
func DisplayWidth(value string) int {
	width := 0
	for _, char := range value {
		width += CharWidth(char)
	}
	return width
}

// Clear resets every cell to a space with the given background.
func (c *Canvas) Clear(background string) {
	for i := range c.chars {
		c.chars[i] = ' '
		c.fg[i] = ""
		c.bg[i] = background
	}
}

// Put writes one rune at a terminal cell. Empty background keeps the existing
// background, matching the TypeScript canvas.
func (c *Canvas) Put(x, y int, char rune, foreground, background string) {
	if x < 0 || x >= c.Width || y < 0 || y >= c.Height {
		return
	}
	width := CharWidth(char)
	if width == 0 {
		return
	}
	if width == 2 && x+1 >= c.Width {
		return
	}

	index := y*c.Width + x
	keptBg := c.bg[index]
	c.erase(x, y)
	c.chars[index] = char
	c.fg[index] = foreground
	if background != "" {
		c.bg[index] = background
	} else {
		c.bg[index] = keptBg
	}
	if width == 2 {
		tail := index + 1
		keptTailBg := c.bg[tail]
		c.erase(x+1, y)
		c.chars[tail] = wideTail
		c.fg[tail] = foreground
		if background != "" {
			c.bg[tail] = background
		} else if keptBg != "" {
			c.bg[tail] = keptBg
		} else {
			c.bg[tail] = keptTailBg
		}
	}
}

// Text writes a string, advancing by terminal columns rather than rune count.
func (c *Canvas) Text(x, y int, value, foreground, background string) {
	cursor := x
	for _, glyph := range value {
		width := CharWidth(glyph)
		if width == 0 {
			continue
		}
		c.Put(cursor, y, glyph, foreground, background)
		cursor += width
	}
}

// Center writes a string centred on a row.
func (c *Canvas) Center(y int, value, foreground, background string) {
	c.Text((c.Width-DisplayWidth(value))/2, y, value, foreground, background)
}

// FillRect writes one rune across a rectangle.
func (c *Canvas) FillRect(x, y, width, height int, char rune, foreground, background string) {
	for row := y; row < y+height; row++ {
		for col := x; col < x+width; col++ {
			c.Put(col, row, char, foreground, background)
		}
	}
}

// Get returns the visible glyph at a cell, hiding wide tails.
func (c *Canvas) Get(x, y int) string {
	if x < 0 || x >= c.Width || y < 0 || y >= c.Height {
		return " "
	}
	char := c.chars[y*c.Width+x]
	if char == wideTail {
		return " "
	}
	return string(char)
}

// Lines returns plain text rows; wide glyph tails are omitted.
func (c *Canvas) Lines() []string {
	out := make([]string, 0, c.Height)
	for y := 0; y < c.Height; y++ {
		var line strings.Builder
		for x := 0; x < c.Width; x++ {
			char := c.chars[y*c.Width+x]
			if char != wideTail {
				line.WriteRune(char)
			}
		}
		out = append(out, line.String())
	}
	return out
}

// AnsiLines returns rows with grouped SGR escape sequences.
func (c *Canvas) AnsiLines() []string {
	out := make([]string, 0, c.Height)
	for y := 0; y < c.Height; y++ {
		var line strings.Builder
		currentFg, currentBg := "", ""
		for x := 0; x < c.Width; x++ {
			index := y*c.Width + x
			if c.chars[index] == wideTail {
				continue
			}
			fg := c.fg[index]
			bg := c.bg[index]
			if fg != currentFg || bg != currentBg {
				parts := []string{"0"}
				if fg != "" {
					parts = append(parts, fg)
				}
				if bg != "" {
					parts = append(parts, bg)
				}
				line.WriteString("\x1b[")
				line.WriteString(strings.Join(parts, ";"))
				line.WriteString("m")
				currentFg, currentBg = fg, bg
			}
			line.WriteRune(c.chars[index])
		}
		if currentFg != "" || currentBg != "" {
			line.WriteString(ansiReset)
		}
		out = append(out, line.String())
	}
	return out
}

// erase clears one cell, repairing the other half when a wide glyph is split.
func (c *Canvas) erase(x, y int) {
	index := y*c.Width + x
	char := c.chars[index]
	if char == wideTail {
		if x > 0 {
			c.resetCell(index - 1)
		}
	} else if CharWidth(char) == 2 && x+1 < c.Width {
		if c.chars[index+1] == wideTail {
			c.resetCell(index + 1)
		}
	}
	c.resetCell(index)
}

func (c *Canvas) resetCell(index int) {
	c.chars[index] = ' '
	c.fg[index] = ""
	c.bg[index] = ""
}
