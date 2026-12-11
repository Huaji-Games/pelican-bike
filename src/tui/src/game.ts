/**
 * Pelican't Ride: Infinite Flow - the terminal edition.
 *
 * Pure game state and rendering: no IO, no timers. `tick(dt)` advances the run
 * and `render()` / `renderAnsi()` return a full 80x24 frame, so any transport
 * (telnet today, SSH later) can reuse it. The only mutable module state is the
 * shared best score, which is what makes separate telnet sessions compete.
 */
import {
  BIOMES,
  BLESSINGS,
  DECOR_ART,
  HAZARD_ART,
  HAZARD_NAMES,
  HERO_H,
  HERO_W,
  PELICAN_AIR,
  PELICAN_PEDAL,
  PELICAN_RIDE,
  PELICAN_WIPEOUT,
  RELIC_TAGS,
  UI,
  WIDE_HAZARD_ART,
  type BlessingDef,
  type BlessingId,
  type Biome,
  type HazardKind,
} from './content';
import { Canvas } from './screen';
import {
  GROUND_BASE,
  HORIZON,
  VIEW_TOP,
  groundHeight,
  groundSlope,
  hash,
  mulberry32,
  solidSpan,
} from './world';

export const COLS = 80;
export const ROWS = 24;

const FOOTER = ROWS - 1;
const PLAYER_X = 10;
const PLAYER_CENTER = PLAYER_X + Math.floor(HERO_W / 2);
const BIOME_SPAN = 1700;
const RELIC_SPAN = 780;
const CRUISE = 27;
const MAX_SPEED = 62;
const GRAVITY = 72;
const JUMP_V = 32;
const TIDE_START = -26;
const METERS_PER_UNIT = 0.1;

let highScore = 0;
let bestDistance = 0;

export type Phase = 'ready' | 'running' | 'blessing' | 'over';
export type Action =
  | 'jump'
  | 'boost'
  | 'tuck'
  | 'restart'
  | 'choose1'
  | 'choose2'
  | 'choose3'
  | 'color';

interface Hazard {
  kind: HazardKind;
  wx: number;
  w: number;
  h: number;
  art: readonly string[];
  /** Altitude of the hazard's bottom above the ground; gulls only. */
  alt: number;
  drift: number;
  bob: number;
  dead: boolean;
  passed: boolean;
}

interface Fish {
  wx: number;
  alt: number;
  golden: boolean;
  phase: number;
  dead: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  char: string;
  style: string;
  gravity: number;
}

interface ToastState {
  text: string;
  style: string;
  ttl: number;
}

export interface GameOptions {
  /** Disable hazards and the tide; used by the attract loop and tests. */
  calm?: boolean;
}

export interface GameState {
  phase: Phase;
  cause: string;
  distance: number;
  score: number;
  fish: number;
  combo: number;
  maxCombo: number;
  tide: number;
  speed: number;
  stamina: number;
  shields: number;
  maxJumps: number;
  relics: Partial<Record<BlessingId, number>>;
  offers: BlessingId[];
  airborne: boolean;
  y: number;
  hazards: number;
  fishes: number;
}

export class Game {
  private readonly seed: number;
  private readonly calm: boolean;
  private rng: () => number;
  private fxRng: () => number;
  private runCount = 0;

  private phase: Phase = 'ready';
  private colour = true;
  private time = 0;
  private scroll = 0;
  private speed = CRUISE;
  private y = GROUND_BASE;
  private vy = 0;
  private airborne = false;
  private jumpsLeft = 1;
  private tuck = 0;
  private stamina = 100;
  private boostPad = 0;
  private invuln = 0;
  private combo = 0;
  private comboTimer = 0;
  private maxCombo = 0;
  private fish = 0;
  private score = 0;
  private tideX = TIDE_START;
  private spawnCursor = COLS;
  private nextRelic = RELIC_SPAN;
  private biomeIndex = 0;
  private bubbleTimer = 0;
  private overAt = 0;
  private cause = '';

  private hazards: Hazard[] = [];
  private fishes: Fish[] = [];
  private particles: Particle[] = [];
  private offers: BlessingDef[] = [];
  private owned = new Map<BlessingId, number>();
  private toastState: ToastState | null = null;

  private maxJumps = 1;
  private jumpPower = 1;
  private speedMult = 1;
  private scoreMult = 1;
  private magnet = 0;
  private shields = 0;
  private glide = 0;
  private feast = 0;
  private undertow = 0;
  private boostCost = 22;
  private regen = 7;

  constructor(seed = Date.now() % 0xffffffff, options: GameOptions = {}) {
    this.seed = seed >>> 0;
    this.calm = options.calm === true;
    this.rng = mulberry32(this.seed);
    this.fxRng = mulberry32((this.seed ^ 0x9e3779b9) >>> 0);
    this.y = groundHeight(PLAYER_CENTER) ?? GROUND_BASE;
  }

  get colourEnabled(): boolean {
    return this.colour;
  }

  press(action: Action): void {
    switch (action) {
      case 'color':
        this.colour = !this.colour;
        return;
      case 'restart':
        this.start();
        return;
      case 'jump':
        if (this.phase === 'ready' || this.phase === 'over') {
          this.start();
          return;
        }
        if (this.phase === 'running') this.jump();
        return;
      case 'boost':
        if (this.phase === 'running') this.boost();
        return;
      case 'tuck':
        if (this.phase === 'running' && this.airborne) {
          this.tuck = 0.28;
          this.vy += 9;
          this.puff(PLAYER_X + 2, this.y - 2, 4, ['v', '|'], UI.spark, 1.4);
        }
        return;
      case 'choose1':
        this.choose(0);
        return;
      case 'choose2':
        this.choose(1);
        return;
      case 'choose3':
        this.choose(2);
        return;
    }
  }

  tick(dt: number): void {
    const step = Math.max(0, Math.min(0.1, dt));
    this.time += step;
    this.updateParticles(step);
    if (this.toastState) {
      this.toastState.ttl -= step;
      if (this.toastState.ttl <= 0) this.toastState = null;
    }

    if (this.phase === 'ready') {
      this.attract(step);
      return;
    }
    if (this.phase !== 'running') return;

    this.updateRunning(step);
  }

  state(): GameState {
    return {
      phase: this.phase,
      cause: this.cause,
      distance: this.meters,
      score: Math.floor(this.score),
      fish: this.fish,
      combo: this.combo,
      maxCombo: this.maxCombo,
      tide: this.tideX,
      speed: this.speed,
      stamina: this.stamina,
      shields: this.shields,
      maxJumps: this.maxJumps,
      relics: Object.fromEntries(this.owned) as Partial<Record<BlessingId, number>>,
      offers: this.offers.map((offer) => offer.id),
      airborne: this.airborne,
      y: this.y,
      hazards: this.hazards.length,
      fishes: this.fishes.length,
    };
  }

  render(): string[] {
    return this.buildCanvas().lines();
  }

  renderAnsi(): string[] {
    return this.buildCanvas().ansiLines();
  }

  private get meters(): number {
    return Math.floor(this.scroll * METERS_PER_UNIT);
  }

  private start(): void {
    this.runCount += 1;
    this.rng = mulberry32((this.seed + this.runCount * 0x85ebca6b) >>> 0);
    this.fxRng = mulberry32((this.seed ^ (this.runCount * 0x9e3779b9)) >>> 0);
    this.phase = 'running';
    this.scroll = 0;
    this.speed = CRUISE;
    this.y = groundHeight(PLAYER_CENTER) ?? GROUND_BASE;
    this.vy = 0;
    this.airborne = false;
    this.jumpsLeft = 1;
    this.tuck = 0;
    this.stamina = 100;
    this.boostPad = 0;
    this.invuln = 1.1;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.fish = 0;
    this.score = 0;
    this.tideX = TIDE_START;
    this.hazards = [];
    this.fishes = [];
    this.particles = [];
    this.offers = [];
    this.owned = new Map();
    this.spawnCursor = COLS + 12;
    this.nextRelic = RELIC_SPAN;
    this.biomeIndex = 0;
    this.bubbleTimer = 0;
    this.overAt = 0;
    this.cause = '';
    this.maxJumps = 1;
    this.jumpPower = 1;
    this.speedMult = 1;
    this.scoreMult = 1;
    this.magnet = 0;
    this.shields = 0;
    this.glide = 0;
    this.feast = 0;
    this.undertow = 0;
    this.boostCost = 22;
    this.regen = 7;
    this.toast(`${BIOMES[0]!.name} / ${BIOMES[0]!.tagline}`, UI.accent, 2.4);
  }

  private attract(step: number): void {
    this.scroll += 5 * step;
    this.speed = CRUISE;
    this.y = groundHeight(this.scroll + PLAYER_CENTER) ?? GROUND_BASE;
    const index = Math.floor(this.scroll / BIOME_SPAN) % BIOMES.length;
    this.biomeIndex = index;
  }

  private updateRunning(step: number): void {
    this.invuln = Math.max(0, this.invuln - step);
    this.tuck = Math.max(0, this.tuck - step);
    this.boostPad *= Math.exp(-1.9 * step);
    this.stamina = Math.min(100, this.stamina + this.regen * step);

    const wx = this.scroll + PLAYER_CENTER;
    const ground = groundHeight(wx);
    const slope = groundSlope(wx);
    const target = Math.min(
      MAX_SPEED,
      (CRUISE + Math.min(16, this.meters * 0.004) + this.combo * 0.35) * this.speedMult +
        this.boostPad +
        slope * 11,
    );
    this.speed += (target - this.speed) * Math.min(1, step * 2.6);
    this.speed = Math.max(12, this.speed);
    this.scroll += this.speed * step;

    this.score +=
      step * (6 + this.speed * 0.3) * (1 + this.combo * 0.04) * this.scoreMult;

    this.updateVertical(step, ground);
    if (this.phase !== 'running') return;

    this.spawnAhead();
    this.moveHazards(step);
    this.collectFish();
    this.checkHazards();
    if (this.phase !== 'running') return;

    if (this.comboTimer > 0) {
      this.comboTimer -= step;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    if (!this.calm) {
      const rate = 0.7 + this.meters / 1600 - this.undertow * 0.35;
      const relief = Math.max(0, this.speed - 30) * 0.055 + (this.boostPad > 0.4 ? 0.7 : 0);
      this.tideX += (rate - relief) * step;
      if (this.tideX >= PLAYER_X - 1) {
        this.crash('the tide caught you');
        return;
      }
      this.updateTideBubbles(step);
    }

    if (this.scroll >= this.nextRelic) {
      this.openRelics();
      return;
    }

    const index = Math.floor(this.scroll / BIOME_SPAN) % BIOMES.length;
    if (index !== this.biomeIndex) {
      this.biomeIndex = index;
      const biome = BIOMES[index]!;
      this.toast(`${biome.name} / ${biome.tagline}`, biome.accent, 2.6);
      this.confetti(PLAYER_X + 4, this.y - 3, biome.accent, 10);
    }
  }

  private updateVertical(step: number, ground: number | null): void {
    if (!this.airborne) {
      if (ground === null || ground > this.y + 0.45) {
        this.airborne = true;
        this.vy = 0;
      } else {
        this.y = ground;
      }
    }

    if (!this.airborne) return;

    const gravity = GRAVITY * Math.max(0.35, 1 - this.glide * 0.22) * (this.tuck > 0 ? 2.15 : 1);
    this.vy += gravity * step;
    this.y += this.vy * step;

    if (ground !== null && this.y >= ground) {
      const impact = this.vy;
      this.y = ground;
      this.vy = 0;
      this.airborne = false;
      this.jumpsLeft = this.maxJumps;
      if (impact > 9) {
        this.puff(PLAYER_X + 3, this.y, 7, ['.', '*', "'"], UI.dust, 2.2);
        this.score += 2 * this.scoreMult;
      }
      return;
    }

    if (this.y > ROWS + 3) this.crash('the abyss had other plans');
  }

  private jump(): void {
    if (this.jumpsLeft <= 0) return;
    const first = !this.airborne;
    this.jumpsLeft -= 1;
    this.airborne = true;
    this.vy = -JUMP_V * this.jumpPower * (first ? 1 : 0.86);
    this.puff(PLAYER_X + 2, this.y, first ? 7 : 4, ['.', "'", '-'], UI.dust, 1.8);
    if (!first) this.puff(PLAYER_X + 4, this.y - 2, 3, ['*'], UI.spark, 1.2);
  }

  private boost(): void {
    if (this.stamina < this.boostCost) {
      this.toast('NO STAMINA / EAT A FISH', UI.warn, 0.8);
      return;
    }
    this.stamina -= this.boostCost;
    this.boostPad = Math.min(19, this.boostPad + 9);
    this.tideX = Math.max(-40, this.tideX - 1.2);
    this.score += 2 * this.scoreMult;
    this.puff(PLAYER_X - 1, this.y - 2, 8, ['-', '~', '='], UI.boost, 4.4);
  }

  private updateTideBubbles(step: number): void {
    this.bubbleTimer -= step;
    if (this.bubbleTimer > 0 || this.tideX < -2) return;
    this.bubbleTimer = 0.16;
    const x = Math.max(0, Math.floor(this.tideX));
    this.particles.push({
      x,
      y: VIEW_TOP + 2 + this.fxRng() * 12,
      vx: 2 + this.fxRng() * 5,
      vy: -2 - this.fxRng() * 2,
      life: 0.7,
      max: 0.7,
      char: this.fxRng() < 0.4 ? 'o' : '~',
      style: UI.waterFoam,
      gravity: 0,
    });
  }

  private spawnAhead(): void {
    if (this.calm) return;
    const horizon = this.scroll + COLS + 10;
    while (this.spawnCursor < horizon) {
      const at = this.spawnCursor;
      const biome = this.biomeAt(at);
      const kind = biome.hazardWeights[Math.floor(this.rng() * biome.hazardWeights.length)]!;
      const wideArt = WIDE_HAZARD_ART[kind];
      const art = wideArt && this.rng() < 0.4 ? wideArt : HAZARD_ART[kind];
      const width = art[0]!.length;
      const height = art.length;

      // Gulls are a "do not jump" lane. Pairing one with a ground hazard would
      // force a jump straight into feathers, so keep them well apart.
      const nearGull = this.hazards.some(
        (hazard) => hazard.kind === 'gull' && Math.abs(hazard.wx - at) < 58,
      );
      const nearGround = this.hazards.some(
        (hazard) => hazard.kind !== 'gull' && Math.abs(hazard.wx - at) < 58,
      );
      const blocked =
        (kind === 'gull' && (nearGround || !solidSpan(at - 10, width + 30))) ||
        (kind !== 'gull' && nearGull);

      if (!blocked && solidSpan(at, width)) {
        this.hazards.push({
          kind,
          wx: at,
          w: width,
          h: height,
          art,
          alt: kind === 'gull' ? 4.6 + this.rng() * 2.6 : 0,
          drift: 0,
          bob: this.rng() * Math.PI * 2,
          dead: false,
          passed: false,
        });
      }

      if (this.rng() < 0.68 && kind !== 'gull') {
        const count = 3 + Math.floor(this.rng() * 4);
        const base = at + width + 4 + this.rng() * 4;
        const peak = 2.2 + this.rng() * 1.6;
        for (let i = 0; i < count; i += 1) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          this.fishes.push({
            wx: base + i * 2.1,
            alt: 1.1 + Math.sin(t * Math.PI) * peak,
            golden: this.rng() < 0.07,
            phase: this.rng() * Math.PI * 2,
            dead: false,
          });
        }
      }

      const pressure = Math.min(8, this.meters * 0.006);
      const jumpDistance = this.speed * 0.85;
      this.spawnCursor =
        at + Math.max(34, jumpDistance * (1.45 + this.rng() * 0.5) - pressure);
    }
  }

  private moveHazards(step: number): void {
    for (const hazard of this.hazards) {
      if (hazard.drift !== 0) hazard.wx += hazard.drift * step;
    }
    this.hazards = this.hazards.filter(
      (hazard) => !hazard.dead && hazard.wx + hazard.w > this.scroll - 14,
    );
    this.fishes = this.fishes.filter((fish) => !fish.dead && fish.wx > this.scroll - 16);
  }

  private collectFish(): void {
    const centerX = PLAYER_X + Math.floor(HERO_W / 2);
    const centerY = this.y - 2.2;
    const reachX = 1.7 + this.magnet * 3.4;
    const reachY = 2.1 + this.magnet * 1.3;

    for (const fish of this.fishes) {
      if (fish.dead) continue;
      const ground = groundHeight(fish.wx) ?? GROUND_BASE;
      const fishY = ground - fish.alt;
      const fishX = fish.wx - this.scroll + 1.5;
      if (Math.abs(fishX - centerX) > reachX || Math.abs(fishY - centerY) > reachY) continue;

      fish.dead = true;
      this.fish += fish.golden ? 3 : 1;
      this.combo += fish.golden ? 2 : 1 + this.feast;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboTimer = 4.2;
      this.stamina = Math.min(100, this.stamina + 6);
      this.score += (16 + this.combo * 2) * (fish.golden ? 2 : 1) * this.scoreMult;
      this.tideX = Math.max(-40, this.tideX - (fish.golden ? 0.15 : 0.05));
      this.puff(fishX, fishY, fish.golden ? 8 : 4, ['*', '+', "'"], fish.golden ? UI.golden : UI.fish, 2.4);
      if (this.combo > 0 && this.combo % 10 === 0) {
        this.toast(`FISH FRENZY / COMBO x${this.combo}`, UI.gold, 1.8);
      } else if (fish.golden) {
        this.toast('GOLDEN FISH / +3 FISH +2 COMBO', UI.gold, 1.8);
      }
    }
  }

  private checkHazards(): void {
    const left = PLAYER_X + 2;
    const right = PLAYER_X + 8;
    const top = this.y - 3.9;
    const bottom = this.y - 0.2;

    for (const hazard of this.hazards) {
      if (hazard.dead) continue;
      const hx0 = hazard.wx - this.scroll;
      const hx1 = hx0 + hazard.w;
      if (!hazard.passed && hx1 < left) {
        hazard.passed = true;
        this.score += 3 * this.scoreMult;
      }
      if (hx1 <= left + 0.2 || hx0 >= right - 0.2) continue;

      const ground = groundHeight(hazard.wx + hazard.w / 2) ?? GROUND_BASE;
      const bob = hazard.kind === 'gull' ? Math.sin(this.time * 3 + hazard.bob) * 0.6 : 0;
      const hBottom = ground - hazard.alt + bob;
      const hTop = hBottom - hazard.h;
      if (hBottom <= top + 0.15 || hTop >= bottom - 0.1) continue;

      if (this.invuln > 0) continue;
      if (this.shields > 0) {
        this.shields -= 1;
        hazard.dead = true;
        this.invuln = 2.4;
        this.combo = 0;
        this.tideX += 3.5;
        this.puff(hx0, hTop, 12, ['*', 'x', '+'], UI.gold, 3.2);
        this.toast('SPARE SHELL / SAVED', UI.good, 2);
        continue;
      }
      this.crash(HAZARD_NAMES[hazard.kind]);
      return;
    }
  }

  private openRelics(): void {
    const pool = BLESSINGS.filter((blessing) => (this.owned.get(blessing.id) ?? 0) < blessing.max);
    if (pool.length === 0) {
      this.nextRelic = this.scroll + RELIC_SPAN;
      return;
    }
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = shuffled[i]!;
      shuffled[i] = shuffled[j]!;
      shuffled[j] = tmp;
    }
    this.offers = shuffled.slice(0, 3);
    this.phase = 'blessing';
    this.boostPad = 0;
    this.toastState = null;
  }

  private choose(index: number): void {
    if (this.phase !== 'blessing') return;
    const blessing = this.offers[index];
    if (!blessing) return;

    this.owned.set(blessing.id, (this.owned.get(blessing.id) ?? 0) + 1);
    this.applyBlessing(blessing.id);
    this.offers = [];
    this.phase = 'running';
    this.invuln = 1.4;
    this.nextRelic = this.scroll + RELIC_SPAN;
    this.toast(`${blessing.name} / ${blessing.blurb}`, blessing.style, 2.4);
    this.confetti(PLAYER_X + 4, this.y - 4, blessing.style, 16);
  }

  private applyBlessing(id: BlessingId): void {
    switch (id) {
      case 'updraft':
        this.maxJumps = Math.min(3, this.maxJumps + 1);
        this.jumpsLeft = this.maxJumps;
        break;
      case 'tailwind':
        this.speedMult += 0.1;
        break;
      case 'shell':
        this.shields += 1;
        break;
      case 'magnet':
        this.magnet += 1;
        break;
      case 'springs':
        this.jumpPower += 0.12;
        break;
      case 'glide':
        this.glide += 1;
        break;
      case 'feast':
        this.feast += 1;
        break;
      case 'undertow':
        this.undertow += 1;
        break;
      case 'adrenaline':
        this.boostCost = Math.max(10, Math.round(this.boostCost * 0.8));
        this.regen += 4;
        break;
      case 'pelicanomics':
        this.scoreMult += 0.25;
        break;
    }
  }

  private crash(cause: string): void {
    if (this.phase !== 'running') return;
    this.phase = 'over';
    this.cause = cause;
    this.overAt = this.time;
    this.combo = 0;
    this.boostPad = 0;
    highScore = Math.max(highScore, Math.floor(this.score));
    bestDistance = Math.max(bestDistance, this.meters);
    this.puff(PLAYER_X + 4, this.y - 3, 18, ['*', 'x', '+', "'"], UI.feather, 4.2);
  }

  private puff(
    x: number,
    y: number,
    count: number,
    chars: readonly string[],
    style: string,
    spread: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x: x + (this.fxRng() - 0.5) * spread,
        y: y + (this.fxRng() - 0.5) * spread * 0.6,
        vx: (this.fxRng() - 0.5) * spread * 3 - 1.5,
        vy: -this.fxRng() * spread - 0.5,
        life: 0.4 + this.fxRng() * 0.5,
        max: 0.9,
        char: chars[Math.floor(this.fxRng() * chars.length)]!,
        style,
        gravity: 7,
      });
    }
    if (this.particles.length > 180) this.particles.splice(0, this.particles.length - 180);
  }

  private confetti(x: number, y: number, style: string, count: number): void {
    const chars = ['*', '+', 'o', "'", '-'];
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x: x + (this.fxRng() - 0.5) * 10,
        y: y + (this.fxRng() - 0.5) * 4,
        vx: (this.fxRng() - 0.5) * 18,
        vy: -3 - this.fxRng() * 8,
        life: 0.9 + this.fxRng() * 0.8,
        max: 1.7,
        char: chars[Math.floor(this.fxRng() * chars.length)]!,
        style,
        gravity: 11,
      });
    }
    if (this.particles.length > 180) this.particles.splice(0, this.particles.length - 180);
  }

  private updateParticles(step: number): void {
    for (const particle of this.particles) {
      particle.life -= step;
      particle.x += particle.vx * step;
      particle.y += particle.vy * step;
      particle.vy += particle.gravity * step;
      particle.vx *= 0.985;
    }
    this.particles = this.particles.filter(
      (particle) => particle.life > 0 && particle.y < ROWS && particle.x > -2 && particle.x < COLS + 2,
    );
  }

  private toast(text: string, style: string, ttl: number): void {
    this.toastState = { text, style, ttl };
  }

  private biomeAt(wx: number): Biome {
    const index = Math.floor(Math.max(0, wx) / BIOME_SPAN) % BIOMES.length;
    return BIOMES[index]!;
  }

  // ------------------------------------------------------------------ render

  private buildCanvas(): Canvas {
    const canvas = new Canvas(COLS, ROWS);
    const biome = this.biomeAt(this.scroll + PLAYER_CENTER);
    canvas.clear(biome.sky[0]);
    this.drawSky(canvas, biome);
    this.drawBackdrop(canvas, biome);
    this.drawGround(canvas, biome);
    this.drawTide(canvas);
    this.drawFish(canvas, biome);
    this.drawHazards(canvas);
    this.drawParticles(canvas);
    this.drawPlayer(canvas, biome);
    this.drawHud(canvas, biome);
    if (this.phase === 'ready') this.drawReady(canvas);
    else if (this.phase === 'blessing') this.drawBlessing(canvas);
    else if (this.phase === 'over') this.drawOver(canvas);
    this.drawToast(canvas);
    return canvas;
  }

  private drawSky(canvas: Canvas, biome: Biome): void {
    canvas.fillRect(0, VIEW_TOP, COLS, 6, ' ', undefined, biome.sky[0]);
    canvas.fillRect(0, 9, COLS, 6, ' ', undefined, biome.sky[1]);
    canvas.fillRect(0, 15, COLS, ROWS - 15, ' ', undefined, biome.sky[2]);

    if (biome.night) {
      for (let i = 0; i < 54; i += 1) {
        const x = Math.floor(hash(i, 3) * COLS);
        const y = VIEW_TOP + Math.floor(hash(i, 5) * 8);
        const twinkle = (this.time * 1.7 + i * 0.37) % 3;
        if (twinkle > 2.4) continue;
        canvas.put(x, y, twinkle < 0.5 ? '+' : '.', biome.star);
      }
    }

    const sunX = 66;
    const sunY = 4;
    if (biome.night) {
      canvas.text(sunX, sunY, ' _ ', biome.sun);
      canvas.text(sunX, sunY + 1, '(@)', biome.sun);
      canvas.text(sunX, sunY + 2, ' ` ', biome.sun);
    } else {
      canvas.text(sunX, sunY, '\\ /', biome.sun);
      canvas.text(sunX, sunY + 1, '-@-', biome.sun);
      canvas.text(sunX, sunY + 2, '/ \\', biome.sun);
    }

    const cloudShapes = [' .--. ', '  ~~  ', ' ~--~ ', '  .-. '];
    for (let i = 0; i < 6; i += 1) {
      const drift = ((i * 113 + this.time * 2.2 - this.scroll * 0.04) % 150 + 150) % 150 - 22;
      const y = 4 + ((i * 5) % 5);
      if (drift > 58 && drift < 76 && y < 8) continue;
      const shape = cloudShapes[i % cloudShapes.length]!;
      canvas.text(Math.floor(drift), y, shape, biome.cloud);
    }
  }

  private drawBackdrop(canvas: Canvas, biome: Biome): void {
    // Far silhouettes: very slow parallax, anchored just above the horizon.
    const farShift = this.scroll * 0.2;
    const farChunk = 150;
    const farFirst = Math.floor(farShift / farChunk) * farChunk;
    for (let base = farFirst - farChunk; base <= farShift + COLS + farChunk; base += farChunk) {
      const chunk = Math.floor(base / farChunk);
      const seed = hash(chunk, 17);
      if (seed < 0.28) continue;
      const x = Math.round(base - farShift) + Math.floor(hash(chunk, 19) * 54) - 18;
      const bottom = HORIZON + 2;
      for (let row = 0; row < biome.farArt.length; row += 1) {
        canvas.text(x, bottom - biome.farArt.length + 1 + row, biome.farArt[row]!, biome.far);
      }
    }

    // Mid treeline: faster parallax, still behind the playfield.
    const midShift = this.scroll * 0.5;
    const midChunk = 118;
    const midFirst = Math.floor(midShift / midChunk) * midChunk;
    const decor = DECOR_ART[biome.decorKind];
    for (let base = midFirst - midChunk; base <= midShift + COLS + midChunk; base += midChunk) {
      const chunk = Math.floor(base / midChunk);
      if (hash(chunk, 23) < 0.4) continue;
      const x = Math.round(base - midShift) + Math.floor(hash(chunk, 29) * 70) - 24;
      const bottom = HORIZON + 4;
      for (let row = 0; row < decor.length; row += 1) {
        canvas.text(x, bottom - decor.length + 1 + row, decor[row]!, biome.decor);
      }
    }
  }

  private drawGround(canvas: Canvas, biome: Biome): void {
    const surface =
      biome.id === 'coast'
        ? '_'
        : biome.id === 'mangrove'
          ? '_'
          : biome.id === 'tundra'
            ? '-'
            : '=';
    for (let col = 0; col < COLS; col += 1) {
      const wx = this.scroll + col;
      const height = groundHeight(wx);
      if (height === null) {
        canvas.fillRect(col, 14, 1, ROWS - 14, ' ', undefined, UI.abyss);
        const speck = hash(Math.floor(wx), 31);
        if (speck < 0.42) {
          const y = 15 + Math.floor(hash(Math.floor(wx), 33) * 6);
          canvas.put(col, y, speck < 0.12 ? ':' : '.', UI.abyssSpeck);
        }
        continue;
      }

      const row = Math.max(VIEW_TOP + 2, Math.min(ROWS - 2, Math.round(height)));
      canvas.put(col, row, surface, biome.groundTop);
      if (row + 1 < FOOTER) {
        canvas.fillRect(col, row + 1, 1, FOOTER - row - 1, ' ', undefined, biome.soil);
        canvas.put(col, row + 1, '-', biome.groundLine);
      }
      for (let y = row + 2; y < FOOTER; y += 1) {
        const spot = hash(Math.floor(wx) * 7 + y * 131, 41);
        if (spot < 0.17) canvas.put(col, y, spot < 0.05 ? '"' : ':', biome.speck);
      }
      if (hash(Math.floor(wx), 43) < 0.05) canvas.put(col, row - 1, "'", biome.groundTop);
    }
  }

  private drawTide(canvas: Canvas): void {
    if (this.tideX < 0) return;
    const edge = Math.min(COLS - 1, Math.floor(this.tideX));
    const tick = Math.floor(this.time * 7);
    for (let x = 0; x <= edge; x += 1) {
      for (let y = VIEW_TOP; y < FOOTER; y += 1) {
        const wave = (x * 3 + y * 5 + tick) % 13;
        if (wave === 0 && y > VIEW_TOP) {
          canvas.put(x, y, '~', UI.waterFoam, UI.water);
        } else if (x === edge && (y + tick) % 3 === 0) {
          canvas.put(x, y, 'o', UI.waterFoam, UI.water);
        } else {
          canvas.put(x, y, ' ', undefined, UI.water);
        }
      }
    }
  }

  private drawHazards(canvas: Canvas): void {
    for (const hazard of this.hazards) {
      if (hazard.dead) continue;
      const ground = groundHeight(hazard.wx + hazard.w / 2) ?? GROUND_BASE;
      const bob = hazard.kind === 'gull' ? Math.sin(this.time * 3 + hazard.bob) * 0.6 : 0;
      const bottom = ground - hazard.alt + bob;
      const x = Math.round(hazard.wx - this.scroll);
      const top = Math.round(bottom) - hazard.h + 1;
      const style = hazard.kind === 'driftwood' ? '1;38;5;137' : '1;38;5;203';
      for (let row = 0; row < hazard.art.length; row += 1) {
        const line = hazard.art[row]!;
        for (let col = 0; col < line.length; col += 1) {
          const char = line[col]!;
          if (char !== ' ') canvas.put(x + col, top + row, char, style);
        }
      }
    }
  }

  private drawFish(canvas: Canvas, biome: Biome): void {
    for (const fish of this.fishes) {
      if (fish.dead) continue;
      const ground = groundHeight(fish.wx) ?? GROUND_BASE;
      const bob = Math.sin(this.time * 4 + fish.phase) * 0.35;
      const x = Math.round(fish.wx - this.scroll);
      const y = Math.round(ground - fish.alt + bob);
      const art = Math.floor(this.time * 6 + fish.phase) % 2 === 0 ? '><>' : '<><';
      canvas.text(x, y, art, fish.golden ? UI.golden : UI.fish);
      if (hash(Math.floor(fish.wx), 47) < 0.25) {
        canvas.put(x + 3, y - 1, '.', biome.cloud);
      }
    }
  }

  private drawParticles(canvas: Canvas): void {
    for (const particle of this.particles) {
      canvas.put(Math.round(particle.x), Math.round(particle.y), particle.char, particle.style);
    }
  }

  private drawPlayer(canvas: Canvas, biome: Biome): void {
    if (this.invuln > 0 && Math.floor(this.time * 14) % 2 === 0) return;
    const wipeout = this.phase === 'over' && this.time - this.overAt < 0.55;
    const frame = wipeout
      ? PELICAN_WIPEOUT
      : this.airborne
        ? PELICAN_AIR
        : Math.floor(this.time * 8) % 2 === 0
          ? PELICAN_RIDE
          : PELICAN_PEDAL;
    const body: string = biome.light ? UI.heroLight : UI.heroDark;
    const x = this.phase === 'ready' ? 4 : PLAYER_X;
    const top = Math.round(this.y) - frame.length + 1;
    for (let row = 0; row < frame.length; row += 1) {
      const line = frame[row]!;
      for (let col = 0; col < line.length; col += 1) {
        const char = line[col]!;
        if (char === ' ') continue;
        let style = body;
        if (char === '>') style = UI.beak;
        else if (char === '=' || char === '|') style = UI.bike;
        else if (char === 'o') style = UI.wheel;
        else if (char === 'x') style = UI.warn;
        canvas.put(x + col, top + row, char, style);
      }
    }
  }

  private drawHud(canvas: Canvas, biome: Biome): void {
    canvas.fillRect(0, 0, COLS, 3, ' ', undefined, UI.bg);
    canvas.text(1, 0, 'SCORE', UI.dim, UI.bg);
    canvas.text(7, 0, scoreText(Math.floor(this.score)), UI.label, UI.bg);
    canvas.text(19, 0, 'BEST', UI.dim, UI.bg);
    canvas.text(24, 0, scoreText(Math.max(highScore, Math.floor(this.score))), UI.label, UI.bg);
    canvas.text(36, 0, 'DIST', UI.dim, UI.bg);
    canvas.text(41, 0, distanceText(this.meters), UI.label, UI.bg);

    const multiplier = Math.max(0, this.combo);
    canvas.text(51, 0, 'COMBO', UI.dim, UI.bg);
    canvas.text(57, 0, `x${multiplier}`, this.combo >= 5 ? UI.gold : UI.text, UI.bg);
    canvas.text(COLS - biome.name.length - 1, 0, biome.name, biome.accent, UI.bg);

    const tideGap = this.tideX - (PLAYER_X - 1);
    const danger = Math.max(0, Math.min(1, 1 + tideGap / 30));
    const tideBehind = Math.max(0, Math.round((PLAYER_X - 1) - this.tideX));
    canvas.text(1, 1, 'TIDE', UI.dim, UI.bg);
    this.drawBar(canvas, 6, 1, 10, danger, tideGap > -8 ? UI.warn : UI.waterFoam);
    canvas.text(18, 1, ` ${pad(tideBehind, 2)}m`, tideGap > -8 ? UI.warn : UI.text, UI.bg);

    canvas.text(24, 1, 'STAMINA', UI.dim, UI.bg);
    this.drawBar(canvas, 32, 1, 8, this.stamina / 100, UI.boost);
    canvas.text(43, 1, 'SHELL', UI.dim, UI.bg);
    canvas.text(49, 1, this.shields > 0 ? '#'.repeat(this.shields) : '--', this.shields > 0 ? UI.good : UI.dim, UI.bg);

    const tags = relicSummary(this.owned);
    canvas.text(53, 1, tags.slice(0, COLS - 54), tags === '' ? UI.dim : UI.text, UI.bg);

    canvas.text(1, 2, biome.name, biome.accent, UI.bg);
    canvas.text(2 + biome.name.length, 2, `/ ${biome.tagline}`, UI.dim, UI.bg);

    const relicDistance = Math.max(0, Math.ceil((this.nextRelic - this.scroll) * METERS_PER_UNIT));
    const relicText = this.phase === 'blessing' ? 'RELIC READY' : `NEXT RELIC ${pad(relicDistance, 3)}m`;
    canvas.text(COLS - relicText.length - 1, 2, relicText, UI.gold, UI.bg);

    if (this.phase === 'running' && tideGap > -8 && Math.floor(this.time * 6) % 2 === 0) {
      canvas.center(3, '! THE TIDE IS AT YOUR WHEEL !', UI.warn, UI.bg);
    }

    const footer =
      this.phase === 'ready'
        ? 'SPACE START / C COLOR / Q QUIT'
        : this.phase === 'blessing'
          ? '1 2 3 PICK ONE / THE TIDE HOLDS ITS BREATH'
          : this.phase === 'over'
            ? 'SPACE OR R RIDE AGAIN / Q QUIT'
            : 'SPACE JUMP / D BOOST / S TUCK / C COLOR / Q QUIT';
    canvas.center(FOOTER, footer, UI.dim, UI.panelDeep);
  }

  private drawBar(
    canvas: Canvas,
    x: number,
    y: number,
    width: number,
    ratio: number,
    fillStyle: string,
  ): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    const filled = Math.round(clamped * width);
    canvas.put(x, y, '[', UI.dim, UI.bg);
    for (let i = 0; i < width; i += 1) {
      canvas.put(x + 1 + i, y, i < filled ? '#' : '-', i < filled ? fillStyle : UI.dim, UI.bg);
    }
    canvas.put(x + width + 1, y, ']', UI.dim, UI.bg);
  }

  private panel(
    canvas: Canvas,
    x: number,
    y: number,
    width: number,
    height: number,
    border: string,
    fill: string,
  ): void {
    canvas.fillRect(x, y, width, height, ' ', undefined, fill);
    for (let col = 1; col < width - 1; col += 1) {
      canvas.put(x + col, y, '-', border, fill);
      canvas.put(x + col, y + height - 1, '-', border, fill);
    }
    for (let row = 1; row < height - 1; row += 1) {
      canvas.put(x, y + row, '|', border, fill);
      canvas.put(x + width - 1, y + row, '|', border, fill);
    }
    canvas.put(x, y, '+', border, fill);
    canvas.put(x + width - 1, y, '+', border, fill);
    canvas.put(x, y + height - 1, '+', border, fill);
    canvas.put(x + width - 1, y + height - 1, '+', border, fill);
  }

  private drawReady(canvas: Canvas): void {
    const width = 46;
    const height = 13;
    const x = Math.floor((COLS - width) / 2);
    const y = 6;
    this.panel(canvas, x, y, width, height, UI.border, UI.panel);
    canvas.text(x + 3, y + 2, "PELICAN'T RIDE", UI.accent, UI.panel);
    canvas.text(x + 3, y + 3, 'INFINITE FLOW', UI.gold, UI.panel);
    canvas.text(x + 3, y + 5, 'one bird / one bike / one rude tide', UI.text, UI.panel);
    canvas.text(x + 3, y + 7, 'SINGLE PLAYER', UI.label, UI.panel);
    canvas.text(x + 3, y + 8, 'PRESS SPACE TO START', UI.good, UI.panel);
    canvas.text(x + 3, y + 10, 'SPACE JUMP / D BOOST / S TUCK', UI.dim, UI.panel);
    canvas.text(x + 3, y + 11, 'C COLOR / Q QUIT', UI.dim, UI.panel);
  }

  private drawBlessing(canvas: Canvas): void {
    // A clean curtain, so the choice is readable at any terrain height and the
    // ride literally waits for the player.
    canvas.fillRect(0, VIEW_TOP, COLS, FOOTER - VIEW_TOP, ' ', undefined, UI.bg);
    canvas.center(4, 'A GUST OF LUCK', UI.accent, UI.bg);
    canvas.center(5, 'CHOOSE ONE RELIC / THE TIDE HOLDS ITS BREATH', UI.dim, UI.bg);

    const width = 22;
    const height = 7;
    const y = 8;
    const total = this.offers.length * width + Math.max(0, this.offers.length - 1) * 2;
    const startX = Math.max(2, Math.floor((COLS - total) / 2));
    for (let i = 0; i < this.offers.length; i += 1) {
      const blessing = this.offers[i]!;
      const x = startX + i * (width + 2);
      this.panel(canvas, x, y, width, height, blessing.style, UI.panelDeep);
      canvas.text(x + 2, y + 1, blessing.tag, blessing.style, UI.panelDeep);
      canvas.text(x + width - 5, y + 1, `[${i + 1}]`, UI.gold, UI.panelDeep);
      canvas.text(x + 2, y + 2, blessing.name, blessing.style, UI.panelDeep);
      canvas.text(x + 2, y + 3, blessing.blurb, UI.text, UI.panelDeep);
      const owned = this.owned.get(blessing.id) ?? 0;
      canvas.text(x + 2, y + 5, `owned x${owned} / max ${blessing.max}`, UI.dim, UI.panelDeep);
    }
    canvas.center(16, 'PRESS 1 / 2 / 3', UI.gold, UI.bg);
  }

  private drawOver(canvas: Canvas): void {
    const width = 46;
    const height = 13;
    const x = Math.min(COLS - width - 2, Math.floor((COLS - width) / 2) + 4);
    const y = 6;
    const centerIn = (text: string): number => x + Math.max(1, Math.floor((width - text.length) / 2));
    this.panel(canvas, x, y, width, height, UI.borderHot, UI.panel);
    canvas.text(centerIn('WIPEOUT'), y + 2, 'WIPEOUT', UI.warn, UI.panel);
    const cause = truncate(this.cause, width - 4);
    canvas.text(centerIn(cause), y + 3, cause, UI.text, UI.panel);
    canvas.text(x + 3, y + 5, `DIST ${distanceText(this.meters)} / SCORE ${scoreText(Math.floor(this.score))}`, UI.label, UI.panel);
    canvas.text(x + 3, y + 6, `FISH ${pad(this.fish, 3)} / BEST COMBO x${pad(this.maxCombo, 2)}`, UI.text, UI.panel);
    const relics = relicSummary(this.owned, 99);
    canvas.text(x + 3, y + 8, truncate(`RELICS ${relics === '' ? 'NONE' : relics}`, width - 6), UI.dim, UI.panel);
    canvas.text(x + 3, y + 9, `BEST ${scoreText(Math.max(highScore, Math.floor(this.score)))} / ${distanceText(bestDistance)}`, UI.dim, UI.panel);
    const again = '[SPACE / R] RIDE AGAIN';
    canvas.text(centerIn(again), y + 11, again, UI.good, UI.panel);
  }

  private drawToast(canvas: Canvas): void {
    if (!this.toastState) return;
    const text = truncate(this.toastState.text, COLS - 8);
    const x = Math.max(1, Math.floor((COLS - text.length) / 2));
    canvas.fillRect(x - 2, 4, text.length + 4, 1, ' ', undefined, UI.panelDeep);
    canvas.text(x, 4, text, this.toastState.style, UI.panelDeep);
  }
}

function pad(value: number, width: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(width, '0');
}

function scoreText(value: number): string {
  const score = Math.max(0, Math.floor(value));
  if (score < 1_000_000) return pad(score, 6);
  if (score < 10_000_000) return `${(score / 1_000_000).toFixed(2)}M`;
  return `${Math.floor(score / 1_000_000)}M`;
}

function distanceText(value: number): string {
  const meters = Math.max(0, Math.floor(value));
  return meters < 10_000 ? `${pad(meters, 4)}m` : `${(meters / 1000).toFixed(1)}k`;
}

function relicSummary(owned: Map<BlessingId, number>, limit = 3): string {
  const entries = [...owned.entries()];
  const shown = entries
    .slice(0, limit)
    .map(([id, count]) => `${RELIC_TAGS[id]}${count > 1 ? count : ''}`);
  const extra = entries.length - shown.length;
  return shown.join(' / ') + (extra > 0 ? ` +${extra}` : '');
}

function truncate(value: string, width: number): string {
  return value.length <= width ? value : value.slice(0, Math.max(0, width - 1)) + '~';
}
