import Phaser from 'phaser';

/**
 * Ambient scenery drawn every frame instead of swapping between twelve cached
 * textures.
 *
 * The old version pre-rendered twelve frames and swapped them at 8 fps, which
 * reads as a stutter against the 60 Hz game: everything else moves smoothly and
 * only the waves and leaves tick. Redrawing a handful of lines and ellipses per
 * frame costs very little and keeps the whole scene at the display refresh rate.
 */
export class SceneryLoop {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private time = 0;
  /** Accumulated milliseconds since the last repaint. */
  private sincePaint = 0;

  /**
   * Repaint rate. Everything in here moves slowly — clouds drift at 9 px/s and
   * the shimmer is a gentle sine — so repainting at half the display rate is
   * visually identical while halving the per-frame draw calls. The old version
   * rebuilt ~120 primitives every single frame, which showed up as CPU time in
   * the vertex builder.
   */
  private static readonly PAINT_INTERVAL_MS = 1000 / 30;

  constructor(
    private readonly scene: Phaser.Scene,
    parent: Phaser.GameObjects.Container,
    private readonly kind: 'beach' | 'forest',
    private readonly width: number,
    private readonly height: number,
  ) {
    this.gfx = scene.add.graphics();
    parent.add(this.gfx);
    // Paint once immediately so the first frame is not empty.
    this.draw();
  }

  update(delta: number): void {
    // Clamp so a backgrounded tab cannot jump the animation on resume.
    const dt = Math.min(delta, 100);
    this.time += dt / 1000;
    this.sincePaint += dt;
    if (this.sincePaint < SceneryLoop.PAINT_INTERVAL_MS) return;
    this.sincePaint %= SceneryLoop.PAINT_INTERVAL_MS;
    this.draw();
  }

  destroy(): void {
    this.gfx.destroy();
  }

  private draw(): void {
    const g = this.gfx;
    const t = this.time;
    const w = this.width;
    const h = this.height;
    g.clear();
    if (this.kind === 'beach') {
      // Clouds drifting over the sun.
      for (let i = 0; i < 5; i++) {
        const x = ((i * 151 - 60 + t * 9) % (w + 300)) - 150;
        const y = 45 + (i % 3) * 18;
        g.fillStyle(0xffffff, .68).fillEllipse(x, y, 110, 22).fillEllipse(x + 20, y - 9, 65, 27);
        g.fillEllipse(x - 850, y, 110, 22).fillEllipse(x + 850, y, 110, 22);
      }
      // Glitter rows scrolling with the swell.
      for (let row = 0; row < 8; row++) {
        const y = 170 + row * 12 + Math.sin(t * .9 + row * .7) * 3;
        g.lineStyle(1.5, 0xeaffff, .25 + Math.sin(t * 1.3 + row) * .09);
        for (let col = -1; col < 7; col++) {
          const x = col * 125 + Math.sin(t * 1.1 + row * .8) * 18;
          g.lineBetween(x, y, x + 65, y);
        }
      }
      // Rolling foam line.
      g.lineStyle(5, 0xe5fff2, .6).beginPath();
      for (let x = 0; x <= w; x += 12) {
        const y = Math.min(287, h) + Math.sin(x * .022 + t * 2) * 5 + Math.sin(t * 2) * 6;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokePath();
      // Gulls.
      for (let i = 0; i < 3; i++) {
        const x = 100 + i * 170;
        const y = 85 + (i % 2) * 18;
        g.lineStyle(2, 0x356e87, .7);
        g.lineBetween(x - 6, y + Math.sin(t * 3 + i) * 3, x, y);
        g.lineBetween(x, y, x + 6, y + Math.sin(t * 3 + i) * 3);
      }
    } else {
      // God rays breathing slowly.
      g.fillStyle(0xfff7b8, .035 + (Math.sin(t * .7) + 1) * .018);
      for (let i = 0; i < 5; i++) g.fillTriangle(i * 150 + 30, 0, i * 150 + 60, 0, i * 150 - 30 + Math.sin(t * .8) * 12, h);
      // Pollen drifting.
      for (let i = 0; i < 22; i++) {
        const x = (i * 79 + t * 14) % w + Math.sin(t * 1.4 + i * .8) * 22;
        const y = 70 + (i * 43) % 260 + Math.cos(t * 1.2 + i * .7) * 17;
        g.fillStyle(i % 3 ? 0xb8d779 : 0xf8e9a2, .42).fillEllipse(x, y, 7, 3);
      }
      // Grass swaying.
      for (let i = 0; i < 16; i++) {
        const x = i * 45;
        const y = Math.min(h - 10, h);
        const sway = Math.sin(t * 2 + i * .4) * 8;
        g.lineStyle(3, 0x3c864c, .7).lineBetween(x, y, x + sway, y - 40);
        g.fillStyle(0x5c9a52, .55).fillEllipse(x + sway - 5, y - 23, 22, 8).fillEllipse(x + sway + 7, y - 36, 19, 7);
      }
    }
  }
}