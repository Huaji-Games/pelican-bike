/**
 * Terminal-sized endless runner, in the spirit of Chrome's offline dino.
 *
 * Pure game state: no IO, no timers. `tick(dt)` advances the simulation and
 * `render()` returns a full frame of `ROWS` strings, each `COLS` characters
 * wide, so any transport (telnet today, SSH later) can reuse it.
 */
export const COLS = 80;
export const ROWS = 24;

const GROUND_ROW = 19;
const PELICAN_X = 8;
const PELICAN_SPRITE = ['  __ ', " (o'>", 'o=o  '];
const PELICAN_W = PELICAN_SPRITE[0]!.length;
const PELICAN_H = PELICAN_SPRITE.length;

const BASE_SPEED = 22;
const MAX_SPEED = 62;
const SPEED_RAMP = 0.8;
const GRAVITY = 55;
const JUMP_VELOCITY = 19;

const OBSTACLE_KINDS: readonly (readonly string[])[] = [
  ['#'],
  ['##'],
  ['^^'],
  ['/\\', '##'],
];

/** Shared by every connection, so all players compete for one `HI` score. */
let highScore = 0;

export type Action = 'jump' | 'restart';

interface Obstacle {
  x: number;
  rows: readonly string[];
}

export class Game {
  private phase: 'ready' | 'running' | 'over' = 'ready';
  private jump = 0;
  private velocity = 0;
  private speed = BASE_SPEED;
  private elapsed = 0;
  private distance = 0;
  private score = 0;
  private obstacles: Obstacle[] = [];
  private sinceSpawn = 0;
  private nextSpawn = 32;

  press(action: Action): void {
    if (action === 'restart') {
      this.start();
      return;
    }
    if (this.phase === 'ready') {
      this.start();
      return;
    }
    if (this.phase === 'over') {
      // Like the dino game: mashing space after a crash starts a new run.
      this.start();
      return;
    }
    if (this.jump === 0) this.velocity = JUMP_VELOCITY;
  }

  tick(dt: number): void {
    if (this.phase !== 'running') return;

    this.elapsed += dt;
    this.speed = Math.min(MAX_SPEED, BASE_SPEED + this.elapsed * SPEED_RAMP);

    this.velocity -= GRAVITY * dt;
    this.jump += this.velocity * dt;
    if (this.jump <= 0) {
      this.jump = 0;
      this.velocity = 0;
    }

    const travelled = this.speed * dt;
    this.distance += travelled;
    this.score = Math.floor(this.distance);

    this.sinceSpawn += travelled;
    if (this.sinceSpawn >= this.nextSpawn) {
      const kind = OBSTACLE_KINDS[Math.floor(Math.random() * OBSTACLE_KINDS.length)]!;
      this.obstacles.push({ x: COLS, rows: kind });
      this.sinceSpawn = 0;
      // Keep roughly constant reaction time as the game speeds up.
      this.nextSpawn = Math.max(18, this.speed * (0.9 + Math.random() * 0.9));
    }

    for (const obstacle of this.obstacles) obstacle.x -= travelled;
    this.obstacles = this.obstacles.filter((obstacle) => obstacle.x + obstacle.rows[0]!.length > 0);

    if (this.collides()) this.gameOver();
  }

  render(): string[] {
    const grid = Array.from({ length: ROWS }, () => new Array<string>(COLS).fill(' '));
    for (let x = 0; x < COLS; x += 1) grid[GROUND_ROW]![x] = '_';

    for (const obstacle of this.obstacles) {
      const left = Math.round(obstacle.x);
      const height = obstacle.rows.length;
      for (let row = 0; row < height; row += 1) {
        const cells = obstacle.rows[row]!;
        for (let col = 0; col < cells.length; col += 1) {
          const char = cells[col]!;
          if (char === ' ') continue;
          const x = left + col;
          if (x >= 0 && x < COLS) grid[GROUND_ROW - height + row]![x] = char;
        }
      }
    }

    const bottom = GROUND_ROW - Math.round(this.jump);
    for (let row = 0; row < PELICAN_H; row += 1) {
      const y = bottom - PELICAN_H + row;
      for (let col = 0; col < PELICAN_W; col += 1) {
        const char = PELICAN_SPRITE[row]![col]!;
        if (char === ' ') continue;
        const x = PELICAN_X + col;
        if (x < COLS && y >= 0 && y < ROWS) grid[y]![x] = char;
      }
    }

    const shownHigh = Math.max(highScore, this.score);
    writeText(grid, 0, 1, ` SCORE ${pad(this.score, 6)}   HI ${pad(shownHigh, 6)}`);
    writeText(grid, ROWS - 1, 1, 'SPACE / W / UP = JUMP     Q = QUIT');

    if (this.phase === 'ready') {
      centerText(grid, 7, "PELICAN'T RIDE");
      centerText(grid, 9, 'SINGLE PLAYER');
      centerText(grid, 11, 'PRESS SPACE TO START');
    } else if (this.phase === 'over') {
      centerText(grid, 8, 'GAME OVER');
      centerText(grid, 10, `SCORE ${pad(this.score, 6)}   HI ${pad(highScore, 6)}`);
      centerText(grid, 12, '[R / SPACE] RESTART     [Q] QUIT');
    }

    return grid.map((line) => line.join(''));
  }

  private start(): void {
    this.phase = 'running';
    this.jump = 0;
    this.velocity = 0;
    this.speed = BASE_SPEED;
    this.elapsed = 0;
    this.distance = 0;
    this.score = 0;
    this.obstacles = [];
    this.sinceSpawn = 0;
    this.nextSpawn = 32;
  }

  private gameOver(): void {
    this.phase = 'over';
    highScore = Math.max(highScore, this.score);
  }

  private collides(): boolean {
    // Slightly forgiving horizontal hitbox, like the dino game.
    const left = PELICAN_X + 1;
    const right = PELICAN_X + PELICAN_W - 1;
    const bottom = GROUND_ROW - this.jump;
    return this.obstacles.some((obstacle) => {
      const width = obstacle.rows[0]!.length;
      const height = obstacle.rows.length;
      return left < obstacle.x + width && right > obstacle.x && bottom > GROUND_ROW - height;
    });
  }
}

function pad(value: number, width: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(width, '0');
}

function writeText(grid: string[][], row: number, col: number, text: string): void {
  if (row < 0 || row >= ROWS) return;
  for (let i = 0; i < text.length; i += 1) {
    const x = col + i;
    if (x >= 0 && x < COLS) grid[row]![x] = text[i]!;
  }
}

function centerText(grid: string[][], row: number, text: string): void {
  writeText(grid, row, Math.floor((COLS - text.length) / 2), text);
}
