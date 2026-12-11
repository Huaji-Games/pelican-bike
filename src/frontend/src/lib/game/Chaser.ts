import Phaser from 'phaser';
import type { GameMap } from '@pelicant/shared';

/** The art follows the authoritative chase front; it does not change collision. */
export class Chaser {
  private readonly wave: Phaser.GameObjects.Sprite;
  private readonly wolf: Phaser.GameObjects.Sprite;
  private readonly water: Phaser.GameObjects.Graphics;
  private readonly map: GameMap;
  /** The only pursuer this course uses; the other sprite is hidden outright. */
  private readonly isForest: boolean;
  /**
   * Terrain segments in x order. `groundAt` is called every frame, and scanning
   * all ~300 segments each time was pure waste; segments are contiguous and
   * sorted, so a binary search is enough.
   */
  private readonly spans: { fromX: number; toX: number; fromY: number; toY: number; slope: number }[];

  constructor(scene: Phaser.Scene, map: GameMap) {
    this.map = map;
    this.isForest = map.biome === 'forest';
    this.water = scene.add.graphics().setDepth(4);
    this.wave = scene.add.sprite(0, 0, 'tsunami', 0).setDepth(5).setOrigin(1, 1).setDisplaySize(390, 390);
    this.wolf = scene.add.sprite(0, 0, 'wolf-run', 0).setDepth(6).setOrigin(1, 1).setDisplaySize(240, 180);

    // Only the pursuer that belongs to this course is ever shown. The other one
    // used to stay in the display list at alpha 0, which still cost a transform
    // and a frame swap every tick.
    this.wave.setVisible(!this.isForest);
    this.wolf.setVisible(this.isForest);

    this.spans = map.terrain
      .map((seg) => {
        const fromX = Math.min(seg.from.x, seg.to.x);
        const toX = Math.max(seg.from.x, seg.to.x);
        return {
          fromX,
          toX,
          fromY: seg.from.x <= seg.to.x ? seg.from.y : seg.to.y,
          toY: seg.from.x <= seg.to.x ? seg.to.y : seg.from.y,
          slope: seg.to.x === seg.from.x ? 0 : (seg.to.y - seg.from.y) / (seg.to.x - seg.from.x),
        };
      })
      .sort((a, b) => a.fromX - b.fromX);
  }

  update(x: number, time: number): void {
    const y = this.groundAt(x);
    if (this.isForest) {
      this.wolf.setPosition(x, y + 27).setFrame(Math.floor(time / 80) % 8);
    } else {
      this.wave.setPosition(x, y + 10).setFrame(Math.floor(time / 110) % 8);
      // The water wall only exists on the coast.
      this.water.clear();
      this.water.fillStyle(0x0e92b5, .36);
      this.water.fillRect(x - 2400, y - 120, 2110, 1400);
    }
  }

  private groundAt(x: number): number {
    const spans = this.spans;
    // Binary search for the last span that starts at or before x.
    let lo = 0;
    let hi = spans.length - 1;
    let found: (typeof spans)[number] | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const span = spans[mid]!;
      if (x < span.fromX) hi = mid - 1;
      else if (x > span.toX) lo = mid + 1;
      else { found = span; break; }
    }
    if (found) {
      return found.fromY + (x - found.fromX) * found.slope;
    }
    // Off the terrain (before the start or in a cliff gap): fall back to the
    // nearest edge so the art still has somewhere sensible to sit.
    if (!spans.length) return this.map.spawn.y;
    let bestY = this.map.spawn.y;
    let bestDistance = Infinity;
    for (const span of spans) {
      for (const [sx, sy] of [[span.fromX, span.fromY], [span.toX, span.toY]] as const) {
        const distance = Math.abs(x - sx);
        if (distance < bestDistance) { bestDistance = distance; bestY = sy; }
      }
    }
    return bestY;
  }
}
