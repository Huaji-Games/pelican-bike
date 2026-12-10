import Phaser from 'phaser';
import type { BikeSnapshot, GameMap, GameSnapshot } from '@pelicant/shared';
import { getSocket } from '../net/socket';
import { Scenery } from './Scenery';
import { Chaser } from './Chaser';
import {RegionalObstacles} from './RegionalObstacles';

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

const WHEEL_RADIUS = 24;
const WHEEL_BASE = 110;

// Pelican rig. The neck is drawn from the shoulder to the head, so NECK_TIP_*
// controls how long it looks; NECK_STRETCH is how far the jab animation pulls
// the head up. LEAN_* scale the body sway driven by the body player's posture,
// which is a held centre-of-gravity offset rather than a three-state key.
const LEAN_SHIFT = 16;
const LEAN_ROLL = 0.2;
const NECK_BASE_X = 8;
const NECK_BASE_Y = -42;
const NECK_TIP_X = 32;
const NECK_TIP_Y = -76;
const NECK_STRETCH = 50;
const HEAD_OFFSET_X = 4;
const HEAD_OFFSET_Y = -4;
const NECK_OUTLINE = 17;
const NECK_WIDTH = 11;
/** Beak-local origin and head centre the beak triangles were authored around. */
const BEAK_PIVOT_X = 42;
const BEAK_PIVOT_Y = -62;
const BEAK_HEAD_X = 34;
const BEAK_HEAD_Y = -66;

/** Big single-line label shown while the wreck is held on screen. */
const DEATH_LABEL: Record<string, string> = {
  head_impact: '车头触地',
  overturn: '姿态失衡翻车',
  fall: '坠入沟壑',
  spikes: '踩到尖刺',
};

interface BikePose {
  x: number;
  y: number;
  angle: number;
  bodyLean: number;
  frontX: number;
  frontY: number;
  frontAngle: number;
  rearX: number;
  rearY: number;
  rearAngle: number;
}

export class GameScene extends Phaser.Scene {
  private map!: GameMap;
  private scenery!: Scenery;
  private bikeGfx!: Phaser.GameObjects.Graphics;
  private chaser!: Chaser;
  private obstacles!: RegionalObstacles;
  private prev: GameSnapshot | null = null;
  private curr: GameSnapshot | null = null;
  private receivedAt = 0;
  private beakUntil = 0;
  private deathText: Phaser.GameObjects.Text | null = null;

  private readonly onState = (snapshot: GameSnapshot): void => {
    const old = this.curr;
    if (old?.matchId === snapshot.matchId && snapshot.tick <= old.tick) return;
    const discontinuity = !old || old.matchId !== snapshot.matchId || old.crashCount !== snapshot.crashCount;
    this.prev = discontinuity ? null : old;
    if (old && !discontinuity && snapshot.bike.jumpCount > old.bike.jumpCount) {
      this.beakUntil = performance.now() + 180;
    }
    this.curr = snapshot;
    this.receivedAt = performance.now();
  };

  constructor() {
    super('game');
  }

  preload(): void {
    this.load.spritesheet('tsunami', '/assets/tsunami.png', {frameWidth: 256, frameHeight: 256});
    this.load.spritesheet('wolf-run', '/assets/wolf-run.png', {frameWidth: 256, frameHeight: 192});
  }

  create(): void {
    this.map = this.registry.get('map') as GameMap;
    this.cameras.main.setBackgroundColor('#8fd8ed');
    this.scenery = new Scenery(this, this.map.biome);
    this.drawWorld();
    this.obstacles=new RegionalObstacles(this,this.map);

    this.chaser = new Chaser(this, this.map);
    this.bikeGfx = this.add.graphics().setDepth(10);
    this.cameras.main.setBounds(0, -400, this.map.finishX + 900, 1600);

    getSocket().on('game:state', this.onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      getSocket().off('game:state', this.onState);
    });

    const initial = this.registry.get('snapshot') as GameSnapshot | null;
    if (initial) {
      this.curr = initial;
      this.receivedAt = performance.now();
    }
  }

  update(time: number, delta: number): void {
    const curr = this.curr;
    if (!curr) return;

    const t = this.prev ? Math.min(1, (performance.now() - this.receivedAt) / 55) : 1;
    const from = this.prev ?? curr;
    const pose = lerpPose(from.bike, curr.bike, t);
    const chaseX = Phaser.Math.Linear(from.chaseX, curr.chaseX, t);

    this.drawBike(pose);
    this.obstacles.update(Phaser.Math.Linear(from.elapsedMs,curr.elapsedMs,t));

    const cam = this.cameras.main;
    // While the wreck is being shown the camera holds still: the point of the
    // pause is to let the team read what killed them, and a drifting camera
    // pulls attention away from it.
    if (curr.bike.deathHoldMs > 0) {
      this.showDeathFrame(curr.bike.lastCrashReason);
      this.scenery.update((pose.x - this.map.spawn.x) / (this.map.finishX - this.map.spawn.x), cam.scrollX, delta);
      this.chaser.update(chaseX, time);
      return;
    }
    this.clearDeathFrame();

    const targetX = pose.x - cam.width * 0.36;
    const targetY = pose.y - cam.height * 0.56;
    const maxX = Math.max(0, this.map.finishX + 900 - cam.width);
    cam.scrollX += (Phaser.Math.Clamp(targetX, 0, maxX) - cam.scrollX) * 0.12;
    cam.scrollY += (Phaser.Math.Clamp(targetY, -360, 760) - cam.scrollY) * 0.08;
    this.scenery.update((pose.x - this.map.spawn.x) / (this.map.finishX - this.map.spawn.x), cam.scrollX, delta);
    this.chaser.update(chaseX, time);
  }

  /** Freeze frame text naming the cause of death. */
  private showDeathFrame(reason: string | null): void {
    if (!this.deathText) {
      this.deathText = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '28px',
          color: '#fff4e0',
          stroke: '#5a1f10',
          strokeThickness: 5,
          align: 'center',
        })
        .setScrollFactor(0)
        .setDepth(40)
        .setOrigin(0.5);
    }
    const label = reason ? DEATH_LABEL[reason] ?? '翻车了' : '翻车了';
    this.deathText.setText(`✕ ${label}`);
    this.deathText.setVisible(true);
    const cam = this.cameras.main;
    this.deathText.setPosition(cam.width / 2, cam.height * 0.2);
  }

  private clearDeathFrame(): void {
    this.deathText?.setVisible(false);
  }

  private drawWorld(): void {
    const g = this.add.graphics().setDepth(0);

    // One palette per course. The road used to blend sand into soil along the
    // track, which matched the old halfway backdrop swap; a single-theme course
    // keeps one ground colour from start to finish.
    const beach = this.map.biome === 'beach';
    const road = beach ? 0xc9a869 : 0x36583a;
    const edge = beach ? 0xffe7a3 : 0xa9c574;
    for (const seg of this.map.terrain) {
      g.fillStyle(road);
      g.beginPath(); g.moveTo(seg.from.x, seg.from.y); g.lineTo(seg.to.x, seg.to.y);
      g.lineTo(seg.to.x, 1200); g.lineTo(seg.from.x, 1200); g.closePath(); g.fillPath();
      g.lineStyle(3, edge, .9);
      g.lineBetween(seg.from.x, seg.from.y, seg.to.x, seg.to.y);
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

    g.save();
    g.translateCanvas(pose.bodyLean * LEAN_SHIFT, 0);
    g.rotateCanvas(pose.bodyLean * LEAN_ROLL);
    const jab = Math.max(0, (this.beakUntil - performance.now()) / 180);
    const stretch = Math.sin(jab * Math.PI / 2);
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

    // Neck tip carries the head, beak and eye so lengthening it stays attached.
    const tipX = NECK_TIP_X;
    const tipY = NECK_TIP_Y + stretch * NECK_STRETCH;
    const headX = tipX + HEAD_OFFSET_X;
    const headY = tipY + HEAD_OFFSET_Y;

    // Neck: outline then white.
    g.lineStyle(NECK_OUTLINE, C.ink, 1);
    g.lineBetween(NECK_BASE_X, NECK_BASE_Y, tipX, tipY);
    g.lineStyle(NECK_WIDTH, C.snow, 1);
    g.lineBetween(NECK_BASE_X, NECK_BASE_Y, tipX, tipY);

    // Head.
    g.fillStyle(C.ink, 1);
    g.fillCircle(headX, headY, 16);
    g.fillStyle(C.snow, 1);
    g.fillCircle(headX, headY, 12);

    g.save();
    // Follow the head, then pivot the jab around the head centre as before.
    g.translateCanvas(headX - BEAK_HEAD_X, headY - BEAK_HEAD_Y);
    g.translateCanvas(BEAK_PIVOT_X, BEAK_PIVOT_Y);
    g.rotateCanvas(stretch * 1.1);
    g.translateCanvas(-BEAK_PIVOT_X, -BEAK_PIVOT_Y);
    // Beak with pouch.
    g.fillStyle(C.beakDeep, 1);
    g.fillTriangle(42, -74, 106, -62, 44, -56);
    g.fillStyle(C.beak, 1);
    g.fillTriangle(44, -71, 101, -62, 46, -59);
    g.fillStyle(C.beakLight, 1);
    g.fillTriangle(48, -62, 92, -59, 50, -50);
    g.lineStyle(2, C.beakDeep, 0.9);
    g.lineBetween(46, -59, 96, -61);

    g.restore();
    // Eye, offset from the head centre like the original rig.
    g.fillStyle(C.ink, 1);
    g.fillCircle(headX + 5, headY - 4, 2.6);

    // Legs to the pedals.
    g.lineStyle(4, C.beakDeep, 1);
    g.lineBetween(-4, -12, 0, 10);
    g.lineBetween(6, -12, 2, 10);

    // Saddle.
    g.fillStyle(C.ink, 1);
    g.fillRoundedRect(-14, -12, 22, 7, 3);

    g.restore();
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


}

function lerpPose(a: BikeSnapshot, b: BikeSnapshot, t: number): BikePose {
  const da = Phaser.Math.Angle.Wrap(b.angle - a.angle);
  return {
    x: Phaser.Math.Linear(a.x, b.x, t),
    y: Phaser.Math.Linear(a.y, b.y, t),
    angle: a.angle + da * t,
    bodyLean: Phaser.Math.Linear(a.lean, b.lean, t),
    frontX: Phaser.Math.Linear(a.frontWheel.x, b.frontWheel.x, t),
    frontY: Phaser.Math.Linear(a.frontWheel.y, b.frontWheel.y, t),
    frontAngle: a.frontWheel.angle + Phaser.Math.Angle.Wrap(b.frontWheel.angle - a.frontWheel.angle) * t,
    rearX: Phaser.Math.Linear(a.rearWheel.x, b.rearWheel.x, t),
    rearY: Phaser.Math.Linear(a.rearWheel.y, b.rearWheel.y, t),
    rearAngle: a.rearWheel.angle + Phaser.Math.Angle.Wrap(b.rearWheel.angle - a.rearWheel.angle) * t,
  };
}