import Phaser from 'phaser';
import type { BikeSnapshot, GameMap, GameSnapshot } from '@pelicant/shared';
import { getSocket, type GameSocket } from '#lib/net/socket.ts';

const WHEEL_RADIUS = 24;
const WHEEL_BASE = 110;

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
    this.cameras.main.setBackgroundColor('#050914');
    this.drawWorld();

    this.chaseGfx = this.add.graphics().setDepth(4);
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

  private drawWorld(): void {
    const g = this.add.graphics().setDepth(0);

    // Distant mountain silhouettes.
    g.fillStyle(0x0b1a33, 0.7);
    for (let x = -200; x < this.map.finishX + 800; x += 520) {
      const h = 170 + ((x * 7) % 120);
      g.fillTriangle(x, 520, x + 260, 520 - h, x + 520, 520);
    }
    g.fillStyle(0x0e2340, 0.55);
    for (let x = -80; x < this.map.finishX + 800; x += 430) {
      const h = 120 + ((x * 11) % 90);
      g.fillTriangle(x, 560, x + 215, 560 - h, x + 430, 560);
    }

    // Ground: thick body plus a bright riding surface.
    for (const seg of this.map.terrain) {
      g.lineStyle(46, 0x1b2a4a, 1);
      g.lineBetween(seg.from.x, seg.from.y + 22, seg.to.x, seg.to.y + 22);
      g.lineStyle(3, 0x7dd3fc, 0.75);
      g.lineBetween(seg.from.x, seg.from.y, seg.to.x, seg.to.y);
    }

    // Obstacles.
    for (const o of this.map.obstacles) {
      if (o.type === 'bomb') {
        g.fillStyle(0x111827, 1);
        g.fillCircle(o.x + o.width / 2, o.y + o.height / 2, o.width / 2);
        g.lineStyle(2, 0xfb7185, 0.9);
        g.strokeCircle(o.x + o.width / 2, o.y + o.height / 2, o.width / 2);
        g.fillStyle(0xfbbf24, 1);
        g.fillCircle(o.x + o.width / 2 + 7, o.y - 4, 3);
      } else {
        g.fillStyle(0x334155, 1);
        g.fillRoundedRect(o.x, o.y, o.width, o.height, 5);
        g.lineStyle(2, 0x64748b, 1);
        g.strokeRoundedRect(o.x, o.y, o.width, o.height, 5);
      }
    }

    // Start and finish gates.
    g.lineStyle(4, 0x34d399, 0.8);
    g.lineBetween(this.map.spawn.x, 240, this.map.spawn.x, 520);
    for (let i = 0; i < 8; i += 1) {
      g.fillStyle(i % 2 === 0 ? 0xe2e8f0 : 0x1e293b, 1);
      g.fillRect(this.map.finishX - 8, 230 + i * 24, 16, 12);
    }
    g.lineStyle(4, 0xf8fafc, 0.9);
    g.lineBetween(this.map.finishX, 220, this.map.finishX, 520);
  }

  private drawBike(pose: BikePose): void {
    const g = this.bikeGfx;
    g.clear();

    this.drawWheel(g, pose.rearX, pose.rearY, pose.rearAngle, 0x94a3b8);
    this.drawWheel(g, pose.frontX, pose.frontY, pose.frontAngle, 0xcbd5e1);

    g.save();
    g.translateCanvas(pose.x, pose.y);
    g.rotateCanvas(pose.angle);

    // Frame.
    g.lineStyle(6, 0xe2e8f0, 1);
    g.lineBetween(-WHEEL_BASE / 2, 12, 0, 0);
    g.lineBetween(0, 0, WHEEL_BASE / 2, 12);
    g.lineBetween(-WHEEL_BASE / 2, 12, WHEEL_BASE / 2, 12);
    g.lineStyle(4, 0x38bdf8, 0.9);
    g.lineBetween(0, 0, -8, -20);

    // Pelican body.
    g.fillStyle(0xf8fafc, 1);
    g.fillEllipse(-4, -14, 48, 30);
    g.fillStyle(0x7dd3fc, 0.35);
    g.fillEllipse(-10, -12, 30, 18);

    // Neck and head.
    g.lineStyle(9, 0xf8fafc, 1);
    g.lineBetween(14, -20, 26, -38);
    g.fillStyle(0xf8fafc, 1);
    g.fillCircle(28, -42, 11);
    g.fillStyle(0x0f172a, 1);
    g.fillCircle(32, -44, 2);

    // Beak.
    g.fillStyle(0xfbbf24, 1);
    g.fillTriangle(35, -44, 70, -36, 36, -34);
    g.fillStyle(0xf59e0b, 1);
    g.fillTriangle(36, -38, 66, -36, 37, -32);

    // Tail feathers.
    g.fillStyle(0xe2e8f0, 1);
    g.fillTriangle(-24, -18, -42, -30, -30, -8);

    g.restore();
  }

  private drawWheel(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    angle: number,
    color: number,
  ): void {
    g.lineStyle(4, color, 1);
    g.strokeCircle(x, y, WHEEL_RADIUS);
    g.lineStyle(1.5, 0x64748b, 0.9);
    for (let i = 0; i < 4; i += 1) {
      const a = angle + (i * Math.PI) / 4;
      g.lineBetween(
        x - Math.cos(a) * (WHEEL_RADIUS - 4),
        y - Math.sin(a) * (WHEEL_RADIUS - 4),
        x + Math.cos(a) * (WHEEL_RADIUS - 4),
        y + Math.sin(a) * (WHEEL_RADIUS - 4),
      );
    }
    g.fillStyle(0x0f172a, 1);
    g.fillCircle(x, y, 4);
  }

  private drawChase(chaseX: number, time: number): void {
    const g = this.chaseGfx;
    g.clear();
    g.fillStyle(0x93c5fd, 0.07);
    g.fillRect(chaseX - 2400, -800, 2400, 2600);

    g.beginPath();
    g.moveTo(chaseX, -800);
    for (let y = -800; y <= 1400; y += 50) {
      const wobble = Math.sin(y * 0.018 + time * 0.004) * 18;
      g.lineTo(chaseX + wobble, y);
    }
    g.lineStyle(8, 0xe0f2fe, 0.45);
    g.strokePath();
    g.lineStyle(22, 0x7dd3fc, 0.12);
    g.strokePath();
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