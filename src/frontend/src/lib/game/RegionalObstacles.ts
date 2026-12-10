import Phaser from 'phaser';
import { hazardPhase, type GameMap, type Obstacle } from '@pelicant/shared';
export class RegionalObstacles {
  private dynamic: Phaser.GameObjects.Graphics;
  private traps: { obstacle: Obstacle }[] = [];
  constructor(scene: Phaser.Scene, map: GameMap) {
    const g = scene.add.graphics().setDepth(3); this.dynamic = scene.add.graphics().setDepth(4);
    for (const o of map.obstacles) {
      if (o.type === 'tide' || o.type === 'thorns') {
        this.traps.push({ obstacle: o }); continue; 
      }
      if (o.type === 'reef' || o.type === 'rock') {
        g.fillStyle(0x4b7882).fillRoundedRect(o.x, o.y, o.width, o.height, 6);
        g.fillStyle(0x77a8aa).fillTriangle(o.x + 4, o.y + o.height, o.x + o.width * .36, o.y + 3, o.x + o.width * .7, o.y + o.height);
        g.lineStyle(2, 0x284e58).strokeRoundedRect(o.x, o.y, o.width, o.height, 6);
        for (let i = 0; i < 3; i++) { g.lineStyle(3, 0xead7a0, .8).lineBetween(o.x + 7 + i * 14, o.y + o.height - 3, o.x + 9 + i * 14, o.y + o.height - 10); }
      } else if (o.type === 'root') {
        g.fillStyle(0x655038).fillRoundedRect(o.x, o.y, o.width, o.height, 9);
        for (let i = 0; i < 4; i++) { g.lineStyle(5, 0x9a7950).lineBetween(o.x + i * o.width / 4, o.y + o.height, o.x + (i + .7) * o.width / 4, o.y + 4); }
        g.lineStyle(3, 0x375f32).lineBetween(o.x + 5, o.y + 4, o.x + o.width - 8, o.y + 4);
      } else if (o.type === 'log' || o.type === 'driftwood') {
        const wood = o.type === 'log' ? 0x805735 : 0xbaa176;
        g.fillStyle(wood).fillRoundedRect(o.x, o.y, o.width, o.height, 8);
        g.lineStyle(2, 0x523d2b).strokeRoundedRect(o.x, o.y, o.width, o.height, 8);
        for (let i = 1; i < 4; i++) { g.lineStyle(2, 0x563f2c, .5).lineBetween(o.x + 12, o.y + o.height * i / 4, o.x + o.width - 9, o.y + o.height * i / 4 + 3); }
        g.fillStyle(0xddbf87).fillEllipse(o.x + o.width - 8, o.y + o.height / 2, 14, o.height - 6);
        g.lineStyle(1.5, 0x89643b).strokeEllipse(o.x + o.width - 8, o.y + o.height / 2, 8, o.height - 15);
        if (o.type === 'log') g.lineStyle(5, 0x5a8c41).lineBetween(o.x + 10, o.y + 3, o.x + o.width - 18, o.y + 3);
      } else if (o.type === 'tall') {
        // A sheer pillar: the only way past is straight up, so it is drawn tall
        // and narrow with a hard flat top the rider has to clear.
        g.fillStyle(0x6b5346).fillRect(o.x, o.y, o.width, o.height);
        g.fillStyle(0x8a6b57).fillRect(o.x + 3, o.y, o.width * .42, o.height);
        g.lineStyle(2, 0x3f3029).strokeRect(o.x, o.y, o.width, o.height);
        g.fillStyle(0xb08c6f).fillRect(o.x - 4, o.y - 6, o.width + 8, 8);
        g.lineStyle(2, 0x3f3029).strokeRect(o.x - 4, o.y - 6, o.width + 8, 8);
        for (let i = 1; i < 4; i++) { g.lineStyle(1.5, 0x4d3a30, .45).lineBetween(o.x + 4, o.y + o.height * i / 4, o.x + o.width - 4, o.y + o.height * i / 4); }
      } else if (o.type === 'long') {
        // A wide shallow marsh: tall enough to stop a rolling wheel and far too
        // wide to hop, so only the flat, far arc of a forward-thrown body clears it.
        g.fillStyle(0x2f4d43).fillEllipse(o.x + o.width / 2, o.y + o.height * .62, o.width, o.height * 1.5);
        g.fillStyle(0x456b5c).fillEllipse(o.x + o.width / 2, o.y + o.height * .55, o.width * .92, o.height * 1.15);
        g.fillStyle(0x5f8a72).fillEllipse(o.x + o.width * .3, o.y + o.height * .5, o.width * .3, o.height * .6);
        g.fillStyle(0x6fa285).fillEllipse(o.x + o.width * .72, o.y + o.height * .48, o.width * .24, o.height * .5);
        g.lineStyle(2, 0x233c35, .8).strokeEllipse(o.x + o.width / 2, o.y + o.height * .62, o.width, o.height * 1.5);
        for (let i = 0; i < 3; i++) { g.fillStyle(0x8fbf9c, .5).fillCircle(o.x + o.width * (.2 + i * .24), o.y + o.height * (.5 + (i % 2) * .16), 3); }
      } else { g.fillStyle(0x243549).fillCircle(o.x + o.width / 2, o.y + o.height / 2, o.width / 2); }
    }
    for (const seg of map.terrain) {
      const angle = Math.atan2(seg.to.y - seg.from.y, seg.to.x - seg.from.x);
      if (angle <= Math.atan(.3)) continue;
      g.lineStyle(5, 0xe59b35, .95).lineBetween(seg.from.x, seg.from.y, seg.to.x, seg.to.y);
      const x = seg.from.x - 110;
      g.lineStyle(3, 0x81562d).lineBetween(x, seg.from.y - 3, x, seg.from.y - 43);
      g.fillStyle(0xf4c349).fillTriangle(x - 15, seg.from.y - 43, x, seg.from.y - 66, x + 15, seg.from.y - 43);
    }
    for (let i = 1; i < map.terrain.length; i++) {
      const edge = map.terrain[i - 1]!.to, next = map.terrain[i]!.from; if (next.x <= edge.x) continue;
      for (const x of [edge.x - 12, next.x + 12]) { g.lineStyle(3, 0x7a4f31).lineBetween(x, edge.y - 5, x, edge.y - 55); g.fillStyle(0xf3b54a).fillTriangle(x, edge.y - 55, x + 19, edge.y - 48, x, edge.y - 39); }
    }
  }
  update(elapsedMs: number): void {
    const g = this.dynamic; g.clear();
    for (const { obstacle: o } of this.traps) {
      const phase = hazardPhase(o, elapsedMs), ground = o.y + o.height;
      if (o.type === 'tide') {
        const active = phase === 'active', warning = phase === 'warning';
        const height = active ? o.height : warning ? 12 : 4;
        g.fillStyle(active ? 0x38a8c8 : 0x83d6df, active ? .8 : .55).fillRoundedRect(o.x, ground - height, o.width, height, 6);
        g.lineStyle(3, 0xe8ffff, active ? .95 : .55);
        for (let i = 0; i < 5; i++) { const x = o.x + i * o.width / 5; g.lineBetween(x, ground - height + 3 + Math.sin(elapsedMs / 160 + i) * 3, x + o.width / 7, ground - height + 3 + Math.cos(elapsedMs / 160 + i) * 3); }
        if (warning) { g.lineStyle(2, 0xffbe5d, .5 + .5 * Math.sin(elapsedMs / 110) ** 2).strokeRect(o.x - 3, o.y - 3, o.width + 6, o.height + 6); }
      } else {
        g.lineStyle(6, 0x3b5b30).lineBetween(o.x, ground - 6, o.x + o.width, ground - 6);
        for (let i = 0; i < 6; i++) { const x = o.x + i * o.width / 6; g.fillStyle(i % 2 ? 0x456c35 : 0x6b863f).fillTriangle(x, ground, x + o.width / 12, o.y, x + o.width / 6, ground); g.lineStyle(2, 0xd5bb75).lineBetween(x + o.width / 12, o.y + 6, x + o.width / 12 + 5, o.y + 14); }
      }
    }
  }
}
