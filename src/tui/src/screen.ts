/**
 * A tiny fixed-width ANSI canvas.
 *
 * Every cell keeps its foreground and background style separately, so a
 * sprite can be painted over the sky or the ground without punching a
 * terminal-default hole underneath it. Wide glyphs (CJK, fullwidth forms and
 * emoji) occupy two cells: the glyph lives in the left cell and an internal
 * sentinel fills the right one, so layout maths always works in terminal
 * columns instead of JavaScript code units. `lines()` returns plain text for
 * tests and non-colour clients, `ansiLines()` groups neighbouring cells with
 * the same style into as few escape sequences as possible.
 */
const RESET = '\x1b[0m';
const WIDE_TAIL = '\u0000';

interface CellStyle {
  fg?: string;
  bg?: string;
}

/** Terminal columns used by one code point: 2 for East Asian wide glyphs. */
export function charWidth(char: string): number {
  const cp = char.codePointAt(0) ?? 0;
  if (cp === 0) return 0;
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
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
    (cp >= 0x20000 && cp <= 0x3fffd)
  ) {
    return 2;
  }
  return 1;
}

/** Terminal columns used by a string. */
export function displayWidth(value: string): number {
  let width = 0;
  for (const char of value) width += charWidth(char);
  return width;
}

export class Canvas {
  readonly width: number;
  readonly height: number;
  private readonly chars: string[];
  private readonly fg: Array<string | undefined>;
  private readonly bg: Array<string | undefined>;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.chars = new Array<string>(width * height).fill(' ');
    this.fg = new Array<string | undefined>(width * height).fill(undefined);
    this.bg = new Array<string | undefined>(width * height).fill(undefined);
  }

  clear(background?: string): void {
    this.chars.fill(' ');
    this.fg.fill(undefined);
    this.bg.fill(background);
  }

  put(x: number, y: number, char: string, foreground?: string, background?: string): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height || char === '') return;
    const glyph = Array.from(char)[0]!;
    const wide = charWidth(glyph) === 2;
    if (charWidth(glyph) === 0) return;
    if (wide && x + 1 >= this.width) return;

    const index = y * this.width + x;
    const keptBg = this.bg[index];
    this.erase(x, y);
    this.chars[index] = glyph;
    this.fg[index] = foreground;
    this.bg[index] = background ?? keptBg;
    if (wide) {
      const tail = index + 1;
      const keptTailBg = this.bg[tail];
      this.erase(x + 1, y);
      this.chars[tail] = WIDE_TAIL;
      this.fg[tail] = foreground;
      this.bg[tail] = background ?? keptBg ?? keptTailBg;
    }
  }

  /** Write a string, advancing by terminal columns rather than code units. */
  text(x: number, y: number, value: string, foreground?: string, background?: string): void {
    let cursor = x;
    for (const glyph of Array.from(value)) {
      const width = charWidth(glyph);
      if (width === 0) continue;
      this.put(cursor, y, glyph, foreground, background);
      cursor += width;
    }
  }

  center(y: number, value: string, foreground?: string, background?: string): void {
    this.text(Math.floor((this.width - displayWidth(value)) / 2), y, value, foreground, background);
  }

  fillRect(
    x: number,
    y: number,
    width: number,
    height: number,
    char = ' ',
    foreground?: string,
    background?: string,
  ): void {
    for (let row = y; row < y + height; row += 1) {
      for (let col = x; col < x + width; col += 1) this.put(col, row, char, foreground, background);
    }
  }

  get(x: number, y: number): string {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return ' ';
    const char = this.chars[y * this.width + x]!;
    return char === WIDE_TAIL ? ' ' : char;
  }

  lines(): string[] {
    const out: string[] = [];
    for (let y = 0; y < this.height; y += 1) {
      let line = '';
      for (let x = 0; x < this.width; x += 1) {
        const char = this.chars[y * this.width + x]!;
        if (char !== WIDE_TAIL) line += char;
      }
      out.push(line);
    }
    return out;
  }

  ansiLines(): string[] {
    const out: string[] = [];
    for (let y = 0; y < this.height; y += 1) {
      let line = '';
      let current: CellStyle = {};
      for (let x = 0; x < this.width; x += 1) {
        const index = y * this.width + x;
        if (this.chars[index] === WIDE_TAIL) continue;
        const fg = this.fg[index];
        const bg = this.bg[index];
        if (fg !== current.fg || bg !== current.bg) {
          const parts: string[] = ['0'];
          if (fg !== undefined) parts.push(fg);
          if (bg !== undefined) parts.push(bg);
          line += `\x1b[${parts.join(';')}m`;
          current = { fg, bg };
        }
        line += this.chars[index]!;
      }
      if (current.fg !== undefined || current.bg !== undefined) line += RESET;
      out.push(line);
    }
    return out;
  }

  /** Clear one cell, repairing the other half when a wide glyph is split. */
  private erase(x: number, y: number): void {
    const index = y * this.width + x;
    const char = this.chars[index]!;
    if (char === WIDE_TAIL) {
      if (x > 0) this.resetCell(index - 1);
    } else if (charWidth(char) === 2 && x + 1 < this.width) {
      if (this.chars[index + 1] === WIDE_TAIL) this.resetCell(index + 1);
    }
    this.resetCell(index);
  }

  private resetCell(index: number): void {
    this.chars[index] = ' ';
    this.fg[index] = undefined;
    this.bg[index] = undefined;
  }
}
