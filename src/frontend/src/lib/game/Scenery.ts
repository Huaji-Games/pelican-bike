import Phaser from 'phaser';
import { forestBlend } from './biome';
import {SceneryLoop} from './SceneryLoop';

/** Cached scenery with parallax and independent twelve-frame ambient loops. */
export class Scenery {
  private beach!: Phaser.GameObjects.Container;
  private forest!: Phaser.GameObjects.Container;
  private movers: { object: Phaser.GameObjects.Graphics; rate: number }[] = [];
  private width = 0;
  private loops:SceneryLoop[]=[];
  private mix = 0;
  private readonly resize = () => this.draw();

  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.draw();
    scene.scale.on('resize', this.resize);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.scale.off('resize', this.resize);
      for(const loop of this.loops)loop.destroy();
      this.loops=[];
    });
  }

  get forestMix(): number { return this.mix; }

  update(progress: number, cameraX: number, dt: number): void {
    this.mix += (forestBlend(progress) - this.mix) * (1 - Math.exp(-dt / 220));
    this.forest.setAlpha(this.mix);
    for(const loop of this.loops)loop.update(dt);
    for (const layer of this.movers) {
      layer.object.x = -((Math.max(0, cameraX) * layer.rate) % this.width);
    }
  }

  private draw(): void {
    for(const loop of this.loops)loop.destroy();
    this.loops=[];
    this.beach?.destroy(true);
    this.forest?.destroy(true);
    this.movers = [];
    const w = this.width = Math.max(320, this.scene.scale.width);
    const h = Math.max(240, this.scene.scale.height);
    this.beach = this.scene.add.container(0, 0).setDepth(-30).setScrollFactor(0);
    this.forest = this.scene.add.container(0, 0).setDepth(-29).setScrollFactor(0).setAlpha(this.mix);
    const beach = this.graphic(this.beach);
    this.sky(beach, w, h, 0x59bce9, 0xe4f8f3);
    for (let r = 90; r > 30; r -= 10) {
      beach.fillStyle(0xffedb0, 0.035).fillCircle(w * .77, h * .18, r);
    }
    beach.fillStyle(0xfff2b6).fillCircle(w * .77, h * .18, 30);
    beach.fillStyle(0x3daebd).fillRect(0, h * .4, w, h * .6);
    beach.fillStyle(0x69d6ce).fillRect(0, h * .5, w, h * .5);
    beach.fillStyle(0xd7f5dc).fillEllipse(w * .55, h * .77, w * 1.8, h * .44);
    beach.fillStyle(0xf2d997).fillEllipse(w * .5, h * .91, w * 2, h * .55);
    this.loops.push(new SceneryLoop(this.scene,this.beach,'beach',w,h));
    const palms = this.graphic(this.beach);
    for (let tile = -1; tile < 3; tile++) {
      for (let i = 0; i < 4; i++) this.palm(palms, tile * w + w * (i + .3) / 4, h * .85, h * (.3 + (i % 2) * .09));
    }
    this.movers.push({object: palms, rate: .18});

    const woods = this.graphic(this.forest);
    this.sky(woods, w, h, 0x75ad92, 0xd3e6b1);
    woods.fillStyle(0x88b88b).fillEllipse(w * .5, h, w * 2, h);
    for (const [count, rate, tint, size] of [[18,.08,0x4e8d78,.6],[12,.17,0x276951,.84],[8,.28,0x164735,1]] as const) {
      const trees = this.graphic(this.forest);
      for (let tile = -1; tile < 3; tile++) {
        for (let i = 0; i < count; i++) {
          const x = tile * w + (i + .25) / count * w;
          this.tree(trees, x, h * .95, h * size * (.72 + (i % 3) * .075), tint);
        }
      }
      this.movers.push({object: trees, rate});
    }
    const light = this.graphic(this.forest);
    light.fillStyle(0xfff7b8, .085);
    for (let i = 0; i < 4; i++) light.fillTriangle(w * (i * .3 + .08), 0, w * (i * .3 + .1), 0, w * (i * .3 - .12), h);
    light.fillStyle(0x174633, .7).fillRect(0, h * .88, w, h * .12);
    for (let i = 0; i < Math.ceil(w / 55); i++) {
      light.fillStyle(i % 2 ? 0x33794a : 0x235e3a).fillEllipse(i * 55, h * .9, 100, 55 + (i % 3) * 15);
    }
    this.loops.push(new SceneryLoop(this.scene,this.forest,'forest',w,h));
  }

  private graphic(parent: Phaser.GameObjects.Container): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics(); parent.add(g); return g;
  }

  private sky(g: Phaser.GameObjects.Graphics, w: number, h: number, top: number, bottom: number): void {
    const a = Phaser.Display.Color.IntegerToColor(top), b = Phaser.Display.Color.IntegerToColor(bottom);
    for (let i = 0; i < 64; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 63, i);
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).fillRect(0, i * h / 64, w, h / 64 + 1);
    }
  }

  private palm(g: Phaser.GameObjects.Graphics, x: number, y: number, height: number): void {
    const crownX = x + height * .13, crownY = y - height;
    g.lineStyle(11, 0x987243).lineBetween(x, y, crownX, crownY);
    g.lineStyle(4, 0xd3ad69).lineBetween(x - 3, y, crownX - 3, crownY);
    for (let i = 0; i < 7; i++) {
      const angle = -Math.PI + i * Math.PI / 6;
      const reach = height * .48;
      const endX = crownX + Math.cos(angle) * reach;
      const endY = crownY + Math.sin(angle) * reach * .5 + 25;
      g.fillStyle(i % 2 ? 0x37864e : 0x226e45);
      g.fillTriangle(crownX, crownY, (crownX + endX) / 2, Math.min(crownY, endY) - 18, endX, endY);
    }
    g.fillStyle(0x685031).fillCircle(crownX + 5, crownY + 7, 5);
  }

  private tree(g: Phaser.GameObjects.Graphics, x: number, y: number, height: number, tint: number): void {
    const crown = y - height * .78;
    g.fillStyle(0x3a5140).fillRect(x - height * .025, crown, height * .05, height * .8);
    g.lineStyle(5, 0x3a5140).lineBetween(x, y - height * .4, x - height * .13, crown);
    g.fillStyle(tint);
    g.fillEllipse(x, crown, height * .48, height * .45);
    g.fillEllipse(x - height * .17, crown + height * .08, height * .37, height * .3);
    g.fillEllipse(x + height * .18, crown + height * .1, height * .4, height * .3);
    g.fillStyle(0xa1c26a, .1).fillEllipse(x - height * .06, crown - height * .08, height * .3, height * .18);
  }
}
