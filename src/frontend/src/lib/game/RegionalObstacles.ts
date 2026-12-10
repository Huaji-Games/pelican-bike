import Phaser from 'phaser';
import {
  hazardPhase,
  placeObstacles,
  type GameMap,
  type Obstacle,
  type PlacedObstacle,
} from '@pelicant/shared';

/**
 * Static obstacle art, drawn from the same placement the physics uses.
 *
 * Only `x` is authored in the map. Each obstacle is resolved through
 * `placeObstacles`, which puts its base on the road and rotates it to the slope,
 * so an obstacle dropped on a climb leans with the climb instead of hovering.
 * Every shape below is drawn in a local frame whose origin is the centre of the
 * obstacle's base, with -y pointing up out of the road.
 */
export class RegionalObstacles {
  private dynamic: Phaser.GameObjects.Graphics;
  private traps: PlacedObstacle[] = [];

  constructor(scene: Phaser.Scene, map: GameMap) {
    const g = scene.add.graphics().setDepth(3);
    this.dynamic = scene.add.graphics().setDepth(4);

    for (const placed of placeObstacles(map.terrain, map.obstacles)) {
      const o = placed.obstacle;
      if (o.type === 'tide' || o.type === 'thorns') {
        this.traps.push(placed);
        continue;
      }
      g.save();
      // Origin at the middle of the base, rotated onto the road surface.
      g.translateCanvas(placed.x, placed.y);
      g.rotateCanvas(placed.angle);
      this.draw(g, o, placed.width, placed.height);
      g.restore();
    }

    this.drawSlopeMarkers(g, map);
  }

  /** Downhill ramps get a warning chevron; cliff edges get posts. */
  private drawSlopeMarkers(g: Phaser.GameObjects.Graphics, map: GameMap): void {
    for (const seg of map.terrain) {
      const angle = Math.atan2(seg.to.y - seg.from.y, seg.to.x - seg.from.x);
      if (angle <= Math.atan(.3)) continue;
      g.lineStyle(5, 0xe59b35, .95).lineBetween(seg.from.x, seg.from.y, seg.to.x, seg.to.y);
      const x = seg.from.x - 110;
      g.lineStyle(3, 0x81562d).lineBetween(x, seg.from.y - 3, x, seg.from.y - 43);
      g.fillStyle(0xf4c349).fillTriangle(x - 15, seg.from.y - 43, x, seg.from.y - 66, x + 15, seg.from.y - 43);
    }
    for (let i = 1; i < map.terrain.length; i++) {
      const edge = map.terrain[i - 1]!.to;
      const next = map.terrain[i]!.from;
      if (next.x <= edge.x) continue;
      for (const x of [edge.x - 12, next.x + 12]) {
        g.lineStyle(3, 0x7a4f31).lineBetween(x, edge.y - 5, x, edge.y - 55);
        g.fillStyle(0xf3b54a).fillTriangle(x, edge.y - 55, x + 19, edge.y - 48, x, edge.y - 39);
      }
    }
  }

  /** One obstacle, in local coordinates: base at (0,0), height going negative. */
  private draw(g: Phaser.GameObjects.Graphics, o: Obstacle, w: number, h: number): void {
    const x = -w / 2;
    const y = -h;
    if (o.type === 'reef' || o.type === 'rock') {
      g.fillStyle(0x4b7882).fillRoundedRect(x, y, w, h, 6);
      g.fillStyle(0x77a8aa).fillTriangle(x + 4, y + h, x + w * .36, y + 3, x + w * .7, y + h);
      g.lineStyle(2, 0x284e58).strokeRoundedRect(x, y, w, h, 6);
      for (let i = 0; i < 3; i++) {
        g.lineStyle(3, 0xead7a0, .8).lineBetween(x + 7 + i * 14, y + h - 3, x + 9 + i * 14, y + h - 10);
      }
    } else if (o.type === 'root') {
      g.fillStyle(0x655038).fillRoundedRect(x, y, w, h, 9);
      for (let i = 0; i < 4; i++) {
        g.lineStyle(5, 0x9a7950).lineBetween(x + i * w / 4, y + h, x + (i + .7) * w / 4, y + 4);
      }
      g.lineStyle(3, 0x375f32).lineBetween(x + 5, y + 4, x + w - 8, y + 4);
    } else if (o.type === 'log' || o.type === 'driftwood') {
      const wood = o.type === 'log' ? 0x805735 : 0xbaa176;
      g.fillStyle(wood).fillRoundedRect(x, y, w, h, 8);
      g.lineStyle(2, 0x523d2b).strokeRoundedRect(x, y, w, h, 8);
      for (let i = 1; i < 4; i++) {
        g.lineStyle(2, 0x563f2c, .5).lineBetween(x + 12, y + h * i / 4, x + w - 9, y + h * i / 4 + 3);
      }
      g.fillStyle(0xddbf87).fillEllipse(x + w - 8, y + h / 2, 14, h - 6);
      g.lineStyle(1.5, 0x89643b).strokeEllipse(x + w - 8, y + h / 2, 8, h - 15);
      if (o.type === 'log') g.lineStyle(5, 0x5a8c41).lineBetween(x + 10, y + 3, x + w - 18, y + 3);
    } else if (o.type === 'tall') {
      // A sheer pillar: the only way past is straight up, so it is drawn tall
      // and narrow with a hard flat top the rider has to clear.
      g.fillStyle(0x6b5346).fillRect(x, y, w, h);
      g.fillStyle(0x8a6b57).fillRect(x + 3, y, w * .42, h);
      g.lineStyle(2, 0x3f3029).strokeRect(x, y, w, h);
      g.fillStyle(0xb08c6f).fillRect(x - 4, y - 6, w + 8, 8);
      g.lineStyle(2, 0x3f3029).strokeRect(x - 4, y - 6, w + 8, 8);
      for (let i = 1; i < 4; i++) {
        g.lineStyle(1.5, 0x4d3a30, .45).lineBetween(x + 4, y + h * i / 4, x + w - 4, y + h * i / 4);
      }
    } else if (o.type === 'spikes') {
      // A bed of spikes: touching it kills, so it has to read as immediately
      // dangerous — a dark base with bright metal points.
      g.fillStyle(0x2a2f3a).fillRect(x, -9, w, 9);
      g.lineStyle(2, 0x11151c, .9).strokeRect(x, -9, w, 9);
      const teeth = Math.max(3, Math.round(w / 22));
      for (let i = 0; i < teeth; i++) {
        const cx = x + (i + .5) * (w / teeth);
        const half = (w / teeth) * .42;
        g.fillStyle(0xc9d4e2).fillTriangle(cx - half, -5, cx, -h, cx + half, -5);
        g.lineStyle(1.4, 0x7a8798, .9).lineBetween(cx - half, -5, cx, -h);
        g.fillStyle(0xffffff, .7).fillTriangle(cx - 3, -9, cx, -h + 7, cx + 1, -9);
      }
    } else if (o.type === 'bomb') {
      // Round fused bomb: a clean hop clears it, brushing it explodes.
      const r = w / 2;
      const cy = -h / 2;
      g.fillStyle(0x1a2230).fillCircle(0, cy, r);
      g.fillStyle(0x2c3a4f).fillCircle(-r * .28, cy - r * .3, r * .5);
      g.lineStyle(2, 0x0b1018, 1).strokeCircle(0, cy, r);
      g.lineStyle(3, 0x8a6231).lineBetween(r * .5, cy - r * .7, r * .85, cy - r * 1.25);
      g.fillStyle(0xf6c445).fillCircle(r * .88, cy - r * 1.32, 3.4);
      g.fillStyle(0xff8a3d, .85).fillCircle(r * .88, cy - r * 1.32, 2);
    } else {
      g.fillStyle(0x243549).fillCircle(0, -h / 2, w / 2);
    }
  }

  /** Traps animate every frame, so they are redrawn rather than baked once. */
  update(elapsedMs: number): void {
    const g = this.dynamic;
    g.clear();
    for (const placed of this.traps) {
      const o = placed.obstacle;
      const phase = hazardPhase(o, elapsedMs);
      g.save();
      g.translateCanvas(placed.x, placed.y);
      g.rotateCanvas(placed.angle);
      const w = placed.width;
      const h = placed.height;
      const x = -w / 2;
      if (o.type === 'tide') {
        // Water rises out of the road; drawing it upward from the base keeps the
        // crest of a slope looking right too.
        const active = phase === 'active';
        const warning = phase === 'warning';
        const height = active ? h : warning ? 12 : 4;
        g.fillStyle(active ? 0x38a8c8 : 0x83d6df, active ? .8 : .55)
          .fillRoundedRect(x, -height, w, height, 6);
        g.lineStyle(3, 0xe8ffff, active ? .95 : .55);
        for (let i = 0; i < 5; i++) {
          const px = x + i * w / 5;
          g.lineBetween(px, -height + 3 + Math.sin(elapsedMs / 160 + i) * 3, px + w / 7, -height + 3 + Math.cos(elapsedMs / 160 + i) * 3);
        }
        if (warning) {
          g.lineStyle(2, 0xffbe5d, .5 + .5 * Math.sin(elapsedMs / 110) ** 2)
            .strokeRect(x - 3, -h - 3, w + 6, h + 6);
        }
      } else {
        g.lineStyle(6, 0x3b5b30).lineBetween(x, -6, x + w, -6);
        for (let i = 0; i < 6; i++) {
          const px = x + i * w / 6;
          g.fillStyle(i % 2 ? 0x456c35 : 0x6b863f).fillTriangle(px, 0, px + w / 12, -h, px + w / 6, 0);
          g.lineStyle(2, 0xd5bb75).lineBetween(px + w / 12, -h + 6, px + w / 12 + 5, -h + 14);
        }
      }
      g.restore();
    }
  }
}