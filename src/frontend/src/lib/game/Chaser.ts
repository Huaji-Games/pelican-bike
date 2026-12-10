import Phaser from 'phaser';
import type { GameMap } from '@pelicant/shared';

/** The art follows the authoritative chase front; it does not change collision. */
export class Chaser {
  private readonly wave: Phaser.GameObjects.Sprite;
  private readonly wolf: Phaser.GameObjects.Sprite;
  private readonly water: Phaser.GameObjects.Graphics;
  private readonly map: GameMap;
  constructor(scene: Phaser.Scene, map: GameMap) {
    this.map = map;
    this.water = scene.add.graphics().setDepth(4);
    this.wave = scene.add.sprite(0, 0, 'tsunami', 0).setDepth(5).setOrigin(1, 1).setDisplaySize(390, 390);
    this.wolf = scene.add.sprite(0, 0, 'wolf-run', 0).setDepth(6).setOrigin(1, 1).setDisplaySize(240, 180);
  }
  update(x: number, time: number): void {
    const y = this.groundAt(x);
    // A course has one theme, so the pursuer is fixed: a tsunami on the coast,
    // a wolf in the woods. No more cross-fading between the two at the midpoint.
    const forest = this.map.biome === 'forest' ? 1 : 0;
    this.wave.setPosition(x, y + 10).setFrame(Math.floor(time / 110) % 8).setAlpha(1 - forest);
    this.wolf.setPosition(x, y + 27).setFrame(Math.floor(time / 80) % 8).setAlpha(forest);
    this.water.clear();
    this.water.fillStyle(0x0e92b5, .36 * (1 - forest));
    this.water.fillRect(x - 2400, y - 120, 2110, 1400);
  }
  private groundAt(x: number): number {
    let nearestY = this.map.spawn.y, nearest = Infinity;
    for (const segment of this.map.terrain) {
      const {from, to} = segment;
      if (x >= from.x && x <= to.x && to.x !== from.x) return from.y + (to.y - from.y) * (x - from.x) / (to.x - from.x);
      for (const p of [from, to]) if (Math.abs(x - p.x) < nearest) { nearest = Math.abs(x - p.x); nearestY = p.y; }
    }
    return nearestY;
  }
}
