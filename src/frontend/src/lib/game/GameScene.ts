import Phaser from 'phaser';
import type { BikeSnapshot, GameMap, GameSnapshot } from '@pelicant/shared';
import { getSocket, type GameSocket } from '#lib/net/socket.ts';

const WHEEL_RADIUS = 24;
const WHEEL_BASE = 110;

/** Same palette as the site, in Phaser's 0xRRGGBB form. */
/**
 * Canvas palette. Phaser takes numeric colours, so this mirrors the CSS tokens
 * in `styles/global.scss` as close as the renderer needs.
 */
const C = {
  ink: 0x0f1e36,
  inkSoft: 0x3a5a7a,
  sky: 0x0284c7,
  skyDeep: 0x0369a1,
  snow: 0xffffff,
  ground: 0xd3e5f4,
  groundDeep: 0xa9c4dc,
  rock: 0x8fa8c0,
  rockDeep: 0x5b708b,
  beak: 0xf59e0b,
  beakLight: 0xfbbf24,
  beakDeep: 0xb45309,
  danger: 0xdc2626,
  pine: 0x6f9b86,
  pineDeep: 0x4f7a68,
  cloudShade: 0xbfe0f5,
  peakFar: 0xc4dff2,
  peakNear: 0x9cc5e4,
  bombBody: 0x21324d,
  wing: 0xe7f1fa,
  wheel: 0x13243a,
  avalanche: 0xeef8ff,
  avalancheShade: 0xdcf0ff,
  avalancheRim: 0xa9d8f3,
  avalancheEdge: 0x7fc6ea,
  drift: 0x9fd0ef,
} as const;
interface BikePose {
  x: number;
  y: number;
  angle: number;
  frontX: number;
  frontY: number;
  frontAngle: number;
  rearX: number;
  rearY: number;
  rearAngle: number;
}

export class GameScene extends Phaser.Scene {
  private map!: GameMap;
  private bikeGfx!: Phaser.GameObjects.Graphics;
  private chaseGfx!: Phaser.GameObjects.Graphics;
  private prev: GameSnapshot | null = null;
  private curr: GameSnapshot | null = null;
  private receivedAt = 0;
  private socket: GameSocket | null = null;

  private readonly onState = (snapshot: GameSnapshot): void => {
    this.prev = this.curr;
    this.curr = snapshot;
    this.receivedAt = performance.now();
  };

  constructor() {
    super('game');
  }

  create(): void {
    this.map = this.registry.get('map') as GameMap;
    // The sky gradient lives in CSS behind a transparent canvas, so it stays
    // crisp at any viewport size without redrawing a texture.
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');

    this.drawSky();
    this.drawPeaks(0.18, -6, 470, 380, 250, C.peakFar, 0.9);
    this.drawPeaks(0.4, -4, 505, 300, 180, C.peakNear, 0.95);
    this.drawTrees();
    this.drawWorld();
    this.drawGates();

    this.chaseGfx = this.add.graphics().setDepth(3);
    this.bikeGfx = this.add.graphics().setDepth(10);
    this.cameras.main.setBounds(0, 0, this.map.finishX + 900, 1200);

    this.socket = getSocket();
    this.socket.on('game:state', this.onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.socket?.off('game:state', this.onState);
    });

    const initial = this.registry.get('snapshot') as GameSnapshot | null;
    if (initial) {
      this.curr = initial;
      this.receivedAt = performance.now();
    }
  }

  update(time: number): void {
    const curr = this.curr;
    if (!curr) return;

    const t = this.prev ? Math.min(1, (performance.now() - this.receivedAt) / 55) : 1;
    const from = this.prev ?? curr;
    const pose = lerpPose(from.bike, curr.bike, t);
    const chaseX = Phaser.Math.Linear(from.chaseX, curr.chaseX, t);

    this.drawBike(pose);
    this.drawChase(chaseX, time);

    const cam = this.cameras.main;
    const targetX = pose.x - cam.width * 0.36;
    const targetY = pose.y - cam.height * 0.56;
    const maxX = Math.max(0, this.map.finishX + 900 - cam.width);
    cam.scrollX += (Phaser.Math.Clamp(targetX, 0, maxX) - cam.scrollX) * 0.12;
    cam.scrollY += (Phaser.Math.Clamp(targetY, 0, 760) - cam.scrollY) * 0.08;
  }

  /** Clouds sit just behind the peaks and drift a touch slower than the world. */
  private drawSky(): void {
    const g = this.add.graphics().setDepth(-7).setScrollFactor(0.08, 0.35);
    const clouds: Array<[number, number, number]> = [
      [240, 150, 1],
      [900, 105, 0.78],
      [1620, 172, 1.12],
      [2340, 128, 0.92],
    ];
    for (const [x, y, scale] of clouds) {
      g.fillStyle(C.snow, 0.86);
      g.fillEllipse(x, y, 154 * scale, 44 * scale);
      g.fillCircle(x - 44 * scale, y + 3 * scale, 27 * scale);
      g.fillCircle(x + 42 * scale, y + 1 * scale, 23 * scale);
      g.fillCircle(x - 4 * scale, y - 18 * scale, 29 * scale);
      g.fillStyle(C.cloudShade, 0.45);
      g.fillEllipse(x, y + 14 * scale, 128 * scale, 16 * scale);
    }
  }

  /** Layered snow peaks, echoed by the SVG backdrop on the light pages. */
  private drawPeaks(
    factor: number,
    depth: number,
    baseY: number,
    spacing: number,
    height: number,
    color: number,
    capAlpha: number,
  ): void {
    const g = this.add.graphics().setDepth(depth).setScrollFactor(factor, 1);
    const span = this.map.finishX * factor + 2800;

    for (let x = -spacing; x < span; x += spacing) {
      const peakX = x + spacing / 2;
      const h =
        height *
        (0.7 + 0.24 * Math.sin(x * 0.004217) + 0.12 * Math.sin(x * 0.0113 + 1.7));

      g.fillStyle(color, 1);
      g.fillTriangle(x, baseY, peakX, baseY - h, x + spacing, baseY);

      const capH = h * 0.3;
      const capW = spacing * 0.15;
      g.fillStyle(C.snow, capAlpha);
      g.fillTriangle(
        peakX - capW,
        baseY - h + capH,
        peakX,
        baseY - h,
        peakX + capW,
        baseY - h + capH,
      );
    }
  }

  /** Frosted pines rooted behind the riding surface. */
  private drawTrees(): void {
    const g = this.add.graphics().setDepth(-1).setScrollFactor(1);

    let index = 0;
    for (let x = 220; x < this.map.finishX - 120; x += 250, index += 1) {
      const ground = this.groundYAt(x);
      if (ground === null) continue;
      const h = 66 + Math.sin(x * 0.021) * 16 + Math.sin(x * 0.007 + 2) * 12;
      this.drawPine(g, x, ground + 10, h);

      if (index % 3 === 1) {
        this.drawPine(g, x + 44, ground + 16, h * 0.74);
      }
    }
  }

  private drawPine(
    g: Phaser.GameObjects.Graphics,
    x: number,
    baseY: number,
    h: number,
  ): void {
    const tiers = [
      { apex: 1, base: 0.58, half: 0.2 },
      { apex: 0.78, base: 0.3, half: 0.29 },
      { apex: 0.56, base: 0.02, half: 0.37 },
    ];

    g.fillStyle(C.pineDeep, 1);
    g.fillRect(x - 3, baseY - h * 0.18, 6, h * 0.18);

    for (const tier of tiers) {
      const apexY = baseY - h * tier.apex;
      const baseLine = baseY - h * tier.base;
      const half = h * tier.half;

      g.fillStyle(C.pine, 1);
      g.fillTriangle(x, apexY, x - half, baseLine, x + half, baseLine);

      g.fillStyle(C.snow, 0.9);
      g.fillTriangle(x, apexY, x - half * 0.42, apexY + (baseLine - apexY) * 0.34, x + half * 0.42, apexY + (baseLine - apexY) * 0.34);
    }
  }

  private drawWorld(): void {
    const g = this.add.graphics().setDepth(0);

    // Snow ground with a crisp blue edge, mirroring the SVG backdrop. The
    // terrain is filled all the way down so the course never looks like a
    // floating stripe over the sky.
    for (const seg of this.map.terrain) {
      g.fillStyle(C.ground, 1);
      g.beginPath();
      g.moveTo(seg.from.x, seg.from.y);
      g.lineTo(seg.to.x, seg.to.y);
      g.lineTo(seg.to.x, 2400);
      g.lineTo(seg.from.x, 2400);
      g.closePath();
      g.fillPath();

      g.lineStyle(14, C.groundDeep, 1);
      g.lineBetween(seg.from.x, seg.from.y + 12, seg.to.x, seg.to.y + 12);
      g.lineStyle(9, C.snow, 1);
      g.lineBetween(seg.from.x, seg.from.y + 1, seg.to.x, seg.to.y + 1);
      g.lineStyle(3, C.sky, 0.85);
      g.lineBetween(seg.from.x, seg.from.y - 1, seg.to.x, seg.to.y - 1);
    }

    // A few softer drifts so the surface is not a single hard stripe.
    for (let x = 120; x < this.map.finishX; x += 340) {
      const ground = this.groundYAt(x);
      if (ground === null) continue;
      g.fillStyle(C.snow, 0.72);
      g.fillEllipse(x, ground + 4, 150, 22);
    }

    for (const o of this.map.obstacles) {
      if (o.type === 'bomb') {
        this.drawBomb(g, o.x, o.y, o.width);
      } else {
        this.drawRock(g, o.x, o.y, o.width, o.height);
      }
    }
  }

  private drawRock(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    g.fillStyle(C.rockDeep, 1);
    g.fillRoundedRect(x - 2, y - 2, width + 4, height + 4, 10);
    g.fillStyle(C.rock, 1);
    g.fillRoundedRect(x, y, width, height, 8);

    g.fillStyle(C.snow, 0.92);
    g.fillRoundedRect(x + 3, y + 2, width - 6, height * 0.34, 5);

    g.lineStyle(2, C.snow, 0.55);
    g.lineBetween(x + width * 0.22, y + height * 0.66, x + width * 0.58, y + height * 0.44);
  }

  private drawBomb(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    size: number,
  ): void {
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size / 2;

    g.fillStyle(C.bombBody, 1);
    g.fillCircle(cx, cy, r);
    g.lineStyle(3, C.danger, 1);
    g.strokeCircle(cx, cy, r);

    g.fillStyle(C.snow, 0.45);
    g.fillCircle(cx - r * 0.32, cy - r * 0.34, r * 0.22);

    g.lineStyle(3, C.ink, 1);
    g.lineBetween(cx + r * 0.42, cy - r * 0.78, cx + r * 0.92, cy - r * 1.34);
    g.fillStyle(C.beak, 1);
    g.fillCircle(cx + r, cy - r * 1.42, 4);
  }

  private drawGates(): void {
    const g = this.add.graphics().setDepth(1);
    const startY = this.groundYAt(this.map.spawn.x) ?? this.map.spawn.y;
    const finishY = this.groundYAt(this.map.finishX) ?? this.map.spawn.y;

    this.drawCheckeredFlag(g, this.map.spawn.x, startY);
    this.drawFinishGate(g, this.map.finishX, finishY);

    for (const cp of this.map.checkpoints) {
      if (cp <= this.map.spawn.x + 200) continue;
      const ground = this.groundYAt(cp);
      if (ground === null) continue;
      const isFinish = cp === this.map.checkpoints[this.map.checkpoints.length - 1];
      this.drawPennant(g, cp, ground, isFinish ? C.beak : C.sky);
    }
  }

  private drawCheckeredFlag(g: Phaser.GameObjects.Graphics, x: number, groundY: number): void {
    g.lineStyle(5, C.ink, 1);
    g.lineBetween(x, groundY - 2, x, groundY - 118);

    const top = groundY - 118;
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        g.fillStyle((row + col) % 2 === 0 ? C.ink : C.snow, 1);
        g.fillRect(x + 2 + col * 12, top + row * 12, 12, 12);
      }
    }
    g.lineStyle(2, C.ink, 0.85);
    g.strokeRect(x + 2, top, 48, 36);
  }

  private drawFinishGate(
    g: Phaser.GameObjects.Graphics,
    x: number,
    groundY: number,
  ): void {
    const top = groundY - 168;
    const width = 150;

    g.lineStyle(7, C.ink, 1);
    g.lineBetween(x - width / 2, groundY, x - width / 2, top);
    g.lineBetween(x + width / 2, groundY, x + width / 2, top);

    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 12; col += 1) {
        g.fillStyle((row + col) % 2 === 0 ? C.ink : C.snow, 1);
        g.fillRect(x - width / 2 + col * 12.5, top + row * 12, 12.5, 12);
      }
    }
    g.lineStyle(2, C.ink, 0.85);
    g.strokeRect(x - width / 2, top, width, 24);

    g.fillStyle(C.sky, 1);
    g.fillTriangle(x + width / 2 + 2, top - 4, x + width / 2 + 2, top - 40, x + width / 2 + 52, top - 22);
    g.lineStyle(2, C.ink, 0.6);
    g.strokeTriangle(x + width / 2 + 2, top - 4, x + width / 2 + 2, top - 40, x + width / 2 + 52, top - 22);
  }

  private drawPennant(
    g: Phaser.GameObjects.Graphics,
    x: number,
    groundY: number,
    color: number,
  ): void {
    g.lineStyle(4, C.ink, 0.85);
    g.lineBetween(x, groundY, x, groundY - 74);
    g.fillStyle(color, 1);
    g.fillTriangle(x + 2, groundY - 74, x + 2, groundY - 46, x + 44, groundY - 60);
    g.lineStyle(2, C.ink, 0.5);
    g.strokeTriangle(x + 2, groundY - 74, x + 2, groundY - 46, x + 44, groundY - 60);
  }

  private drawBike(pose: BikePose): void {
    const g = this.bikeGfx;
    g.clear();

    // Contact shadow keeps the bike planted on the snow.
    g.fillStyle(C.inkSoft, 0.14);
    g.fillEllipse(pose.x, pose.y + 40, 152, 16);

    this.drawWheel(g, pose.rearX, pose.rearY, pose.rearAngle, C.skyDeep);
    this.drawWheel(g, pose.frontX, pose.frontY, pose.frontAngle, C.sky);

    g.save();
    g.translateCanvas(pose.x, pose.y);
    g.rotateCanvas(pose.angle);

    // Frame: ink outline with a sky-blue tube on top.
    g.lineStyle(9, C.ink, 1);
    this.traceFrame(g);
    g.lineStyle(4, C.skyDeep, 1);
    this.traceFrame(g);

    // Handlebar.
    g.lineStyle(5, C.ink, 1);
    g.lineBetween(34, -14, 30, -30);
    g.lineBetween(24, -31, 36, -29);

    // Tail feathers.
    g.fillStyle(C.ink, 1);
    g.fillTriangle(-30, -32, -62, -46, -44, -16);
    g.fillStyle(C.snow, 1);
    g.fillTriangle(-32, -31, -56, -42, -43, -19);

    // Body outline + fill.
    g.fillStyle(C.ink, 1);
    g.fillEllipse(-8, -30, 64, 44);
    g.fillStyle(C.snow, 1);
    g.fillEllipse(-8, -30, 56, 36);

    // Wing.
    g.fillStyle(C.wing, 1);
    g.fillEllipse(-11, -31, 38, 22);
    g.lineStyle(2.5, C.ink, 0.9);
    g.strokeEllipse(-11, -31, 38, 22);

    // Neck: outline then white.
    g.lineStyle(17, C.ink, 1);
    g.lineBetween(8, -42, 30, -62);
    g.lineStyle(11, C.snow, 1);
    g.lineBetween(8, -42, 30, -62);

    // Head.
    g.fillStyle(C.ink, 1);
    g.fillCircle(34, -66, 16);
    g.fillStyle(C.snow, 1);
    g.fillCircle(34, -66, 12);

    // Beak with pouch.
    g.fillStyle(C.beakDeep, 1);
    g.fillTriangle(42, -74, 106, -62, 44, -56);
    g.fillStyle(C.beak, 1);
    g.fillTriangle(44, -71, 101, -62, 46, -59);
    g.fillStyle(C.beakLight, 1);
    g.fillTriangle(48, -62, 92, -59, 50, -50);
    g.lineStyle(2, C.beakDeep, 0.9);
    g.lineBetween(46, -59, 96, -61);

    // Eye.
    g.fillStyle(C.ink, 1);
    g.fillCircle(39, -70, 2.6);

    // Legs to the pedals.
    g.lineStyle(4, C.beakDeep, 1);
    g.lineBetween(-4, -12, 0, 10);
    g.lineBetween(6, -12, 2, 10);

    // Saddle.
    g.fillStyle(C.ink, 1);
    g.fillRoundedRect(-14, -12, 22, 7, 3);

    g.restore();
  }

  private traceFrame(g: Phaser.GameObjects.Graphics): void {
    const rearX = -WHEEL_BASE / 2;
    const frontX = WHEEL_BASE / 2;
    g.lineBetween(rearX, 14, -6, -8); // seat stay
    g.lineBetween(-6, -8, 34, -14); // top tube
    g.lineBetween(-6, -8, 0, 14); // seat tube
    g.lineBetween(0, 14, rearX, 14); // chainstay
    g.lineBetween(34, -14, frontX, 14); // fork
  }

  private drawWheel(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    angle: number,
    accent: number,
  ): void {
    g.fillStyle(C.wheel, 1);
    g.fillCircle(x, y, WHEEL_RADIUS);
    g.fillStyle(C.snow, 1);
    g.fillCircle(x, y, WHEEL_RADIUS - 4);
    g.lineStyle(2.5, C.ink, 1);
    g.strokeCircle(x, y, WHEEL_RADIUS);

    g.lineStyle(2, C.inkSoft, 0.55);
    for (let i = 0; i < 6; i += 1) {
      const a = angle + (i * Math.PI) / 3;
      g.lineBetween(
        x + Math.cos(a) * 6,
        y + Math.sin(a) * 6,
        x + Math.cos(a) * (WHEEL_RADIUS - 6),
        y + Math.sin(a) * (WHEEL_RADIUS - 6),
      );
    }

    g.fillStyle(accent, 1);
    g.fillCircle(x, y, 5);
  }

  private drawChase(chaseX: number, time: number): void {
    const g = this.chaseGfx;
    g.clear();

    const top = -900;
    const bottom = 1600;
    const edge = (y: number): number =>
      chaseX +
      Math.sin(y * 0.017 + time * 0.0025) * 26 +
      Math.sin(y * 0.052 - time * 0.005) * 11;

    // Snow front: a soft white mass hiding everything it has swallowed.
    g.beginPath();
    g.moveTo(chaseX + 40, top);
    for (let y = top; y <= bottom; y += 40) g.lineTo(edge(y), y);
    g.lineTo(chaseX - 3200, bottom);
    g.lineTo(chaseX - 3200, top);
    g.closePath();
    g.fillStyle(C.avalanche, 0.97);
    g.fillPath();

    // Soft rolls inside the mass so it reads as churning snow, not a flat wall.
    g.fillStyle(C.avalancheShade, 0.8);
    for (let y = top; y <= bottom; y += 84) {
      const r = 26 + Math.sin(y * 0.03) * 10;
      const x = edge(y) - 56 - 34 * Math.sin(y * 0.013 + time * 0.0015);
      g.fillCircle(x, y + 26, r);
    }

    // Icy rim: a wide soft band, a mid tone, then a crisp sky line.
    g.beginPath();
    g.moveTo(edge(top), top);
    for (let y = top; y <= bottom; y += 40) g.lineTo(edge(y), y);
    g.lineStyle(30, C.avalancheRim, 0.5);
    g.strokePath();
    g.lineStyle(10, C.avalancheEdge, 0.65);
    g.strokePath();
    g.lineStyle(3, C.sky, 0.5);
    g.strokePath();

    // Foam puffs along the crest.
    g.fillStyle(C.snow, 1);
    for (let y = top; y <= bottom; y += 64) {
      const r = 15 + Math.sin(y * 0.028 + time * 0.004) * 8;
      g.fillCircle(edge(y) - 6, y, r);
    }

    // Blown snow ahead of the front.
    g.fillStyle(C.drift, 0.8);
    for (let i = 0; i < 22; i += 1) {
      const y = ((i * 173 + time * 0.06) % (bottom - top)) + top;
      const x = chaseX + 20 + ((i * 97 + time * 0.11) % 380);
      g.fillCircle(x, y, 1.5 + (i % 3));
    }
  }

  private groundYAt(x: number): number | null {
    for (const s of this.map.terrain) {
      const lo = Math.min(s.from.x, s.to.x);
      const hi = Math.max(s.from.x, s.to.x);
      if (x < lo || x > hi || s.to.x === s.from.x) continue;
      const t = (x - s.from.x) / (s.to.x - s.from.x);
      return s.from.y + t * (s.to.y - s.from.y);
    }
    return null;
  }
}

function lerpPose(a: BikeSnapshot, b: BikeSnapshot, t: number): BikePose {
  const da = Phaser.Math.Angle.Wrap(b.angle - a.angle);
  return {
    x: Phaser.Math.Linear(a.x, b.x, t),
    y: Phaser.Math.Linear(a.y, b.y, t),
    angle: a.angle + da * t,
    frontX: Phaser.Math.Linear(a.frontWheel.x, b.frontWheel.x, t),
    frontY: Phaser.Math.Linear(a.frontWheel.y, b.frontWheel.y, t),
    frontAngle: a.frontWheel.angle + Phaser.Math.Angle.Wrap(b.frontWheel.angle - a.frontWheel.angle) * t,
    rearX: Phaser.Math.Linear(a.rearWheel.x, b.rearWheel.x, t),
    rearY: Phaser.Math.Linear(a.rearWheel.y, b.rearWheel.y, t),
    rearAngle: a.rearWheel.angle + Phaser.Math.Angle.Wrap(b.rearWheel.angle - a.rearWheel.angle) * t,
  };
}
