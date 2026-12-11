/**
 * A tiny fixed-width ANSI canvas.
 *
 * Every cell keeps its foreground and background style separately, so a
 * sprite can be painted over the sky or the ground without punching a
 * terminal-default hole underneath it. `lines()` returns plain text for tests
 * and non-colour clients, `ansiLines()` groups neighbouring cells with the same
 * style into as few escape sequences as possible.
 */
const RESET = '\x1b[0m';

interface CellStyle {
  fg?: string;
  bg?: string;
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
    const index = y * this.width + x;
    this.chars[index] = char[0]!;
    this.fg[index] = foreground;
    if (background !== undefined) this.bg[index] = background;
  }

  text(x: number, y: number, value: string, foreground?: string, background?: string): void {
    for (let i = 0; i < value.length; i += 1) this.put(x + i, y, value[i]!, foreground, background);
  }

  center(y: number, value: string, foreground?: string, background?: string): void {
    this.text(Math.floor((this.width - value.length) / 2), y, value, foreground, background);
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
    return this.chars[y * this.width + x]!;
  }

  lines(): string[] {
    const out: string[] = [];
    for (let y = 0; y < this.height; y += 1) {
      out.push(this.chars.slice(y * this.width, (y + 1) * this.width).join(''));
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
}
