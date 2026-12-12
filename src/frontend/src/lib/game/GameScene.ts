import Phaser from 'phaser';
import {
  findBikeOutfit,
  findPelicanOutfit,
  normalizeOutfit,
  outfitKey,
  type BikeSnapshot,
  type GameMap,
  type GameSnapshot,
  type PlayerOutfit,
} from '@pelicant/shared';
import { getSocket } from '../net/socket';
import { Scenery } from './Scenery';
import { Chaser } from './Chaser';
import { RegionalObstacles } from './RegionalObstacles';
import { viewZoom } from '../ui/viewport';
import { appearance } from '../state/appearance';
import { get } from 'svelte/store';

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

function hexToInt(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

/** Move a colour toward white (t > 0) or black (t < 0). */
function shade(color: number, t: number): number {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  const target = t >= 0 ? 255 : 0;
  const k = Math.min(1, Math.abs(t));
  const ch = (c: number) => Math.round(c + (target - c) * k);
  return (ch(r) << 16) | (ch(g) << 8) | ch(b);
}

/** Blend `a` into `b`: 0 keeps `a`, 1 gives `b`. */
function mix(a: number, b: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const ch = (shift: number) => {
    const ca = (a >> shift) & 0xff;
    const cb = (b >> shift) & 0xff;
    return Math.round(ca + (cb - ca) * k) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}

/** Perceived brightness, 0 = black, 1 = white. */
function luminance(color: number): number {
  const r = ((color >> 16) & 0xff) / 255;
  const g = ((color >> 8) & 0xff) / 255;
  const b = (color & 0xff) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Per-part colours for the pelican and the bike.
 *
 * Cosmetics are per-viewer: each rider picks one whole set (pelican + bike) on
 * the home page, and this client paints the rig with it. The room never sends a
 * combination to render, so what one player wears cannot change another's view.
 * Dark skins flip the outlines to a pale tint, otherwise a dark bird on a dark
 * tyre would lose its silhouette.
 */
interface OutfitPalette {
  /** Identity of the outfit set, reused as a texture-key suffix. */
  key: string;
  feather: number;
  featherDeep: number;
  wing: number;
  leg: number;
  beak: number;
  beakLight: number;
  beakDeep: number;
  iris: number;
  pupil: number;
  /** 给了虹膜才画同心圆，否则保持原来的小黑点。 */
  ringEye: boolean;
  frame: number;
  frameDeep: number;
  rearHub: number;
  frontHub: number;
}

/** Textures baked per outfit; dropped when the outfit changes. */
const BIKE_TEXTURE_BASES = [
  'pelican-frame',
  'pelican-body',
  'pelican-head',
  'pelican-wheel-rear',
  'pelican-wheel-front',
] as const;

/** Below this brightness an outline switches from ink to a lighter tint. */
const DARK_SKIN = 0.22;

function buildPalette(outfit: PlayerOutfit | undefined): OutfitPalette {
  const set = normalizeOutfit(outfit);
  const bird = findPelicanOutfit(set.pelican);
  const ride = findBikeOutfit(set.bike);

  const feather = hexToInt(bird.body);
  const frame = hexToInt(ride.body);
  const accent = hexToInt(bird.accent);
  const darkFeather = luminance(feather) < DARK_SKIN;
  const darkFrame = luminance(frame) < DARK_SKIN;
  // 涂装可以逐部位覆盖（奶鹕的橙喙、绿眼），没给就沿用原来的混色推导。
  const detail = bird.detail ?? {};
  const pick = (hex: string | undefined, fallback: number): number =>
    hex ? hexToInt(hex) : fallback;

  return {
    key: outfitKey(set),
    feather,
    featherDeep: darkFeather ? shade(feather, 0.75) : C.ink,
    wing: pick(detail.wing, darkFeather ? shade(feather, 0.42) : mix(feather, C.wing, 0.5)),
    // Legs and beak keep a hint of the original amber: without it a white or
    // grey skin stops reading as a pelican.
    leg: pick(detail.leg, mix(accent, C.beakDeep, 0.35)),
    beak: pick(detail.beak, mix(accent, C.beak, 0.45)),
    beakLight: pick(detail.beakLight, mix(shade(accent, 0.25), C.beakLight, 0.45)),
    beakDeep: pick(detail.beakDeep, mix(shade(accent, -0.35), C.beakDeep, 0.45)),
    iris: pick(detail.iris, C.ink),
    pupil: pick(detail.pupil, C.ink),
    ringEye: Boolean(detail.iris),
    frame,
    frameDeep: darkFrame ? shade(frame, 0.7) : C.ink,
    rearHub: mix(hexToInt(ride.accent), C.skyDeep, 0.2),
    frontHub: mix(hexToInt(ride.accent), C.skyDeep, 0.2),
  };
}

const WHEEL_RADIUS = 24;
const WHEEL_BASE = 110;

/* ------------------------------ camera anchor ------------------------------
 *
 * Where the bike sits inside the visible area, as a fraction of it.
 *
 *   X = 0.36 -> bike is 36% of the way across, 64% of the course is ahead
 *   X = 0.50 -> bike is dead centre, an equal amount ahead and behind
 *
 * A phone runs the camera zoomed out (see viewZoom), so the *same* fraction
 * shows far less ground behind the rider than on a desktop. That is why the two
 * values differ: the phone one is further right, i.e. the bike sits closer to
 * the middle of what the player sees.
 *
 * Tweak these two numbers and nothing else. Raise the X value to pull the view
 * backwards (more ground behind the bike, less ahead); lower it to push the view
 * forward (see further ahead). Y works the same way vertically: a larger value
 * puts the bike lower on the screen and shows more sky.
 */
/** Anchor X for a desktop-sized canvas (zoom = 1). */
const ANCHOR_X_DESKTOP = 0.36;
/** Anchor X for a phone (zoom < 1), kept nearer the centre. */
const ANCHOR_X_MOBILE = 0.25;
/** Anchor Y for both. Larger = bike lower on screen = more sky above. */
const ANCHOR_Y = 0.40;
/* -------------------------------------------------------------------------- */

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
const NECK_OUTLINE = 14;
const NECK_WIDTH = 11;

/**
 * Geometry for the baked bike textures.
 *
 * Each part is rendered once into an offscreen texture and then moved as an
 * image, so the frame loop never rebuilds the vector art. The origin is where
 * the part's local (0, 0) sits inside its texture.
 */
const BIKE_VIEW_SIZE = 320;
const BIKE_ORIGIN = { x: 160, y: 190 };
const HEAD_VIEW_SIZE = 200;
const HEAD_ORIGIN = { x: 60, y: 140 };
const WHEEL_VIEW = WHEEL_RADIUS * 2 + 8;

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
  private chaser!: Chaser;
  private obstacles!: RegionalObstacles;
  private prev: GameSnapshot | null = null;
  private curr: GameSnapshot | null = null;
  private receivedAt = 0;
  private beakUntil = 0;
  private deathText: Phaser.GameObjects.Text | null = null;
  /** Last string handed to `deathText`, so we only re-layout when it changes. */
  private deathTextValue = '';
  /** Scratch pose reused by the interpolation, to avoid per-frame allocation. */
  private readonly pose: BikePose = {
    x: 0, y: 0, angle: 0, bodyLean: 0,
    frontX: 0, frontY: 0, frontAngle: 0,
    rearX: 0, rearY: 0, rearAngle: 0,
  };
  /** Baked bike art; created lazily on the first draw and reused after that. */
  private bikeTexturesReady = false;
  /** Outfit combination the textures currently on disk were baked from. */
  private textureSuffix = '';
  /** Colours for the local outfit; rebuilt only when the ids change. */
  private palette: OutfitPalette = buildPalette(undefined);
  private paletteKey = '';
  private bikeFrame: Phaser.GameObjects.Image | null = null;
  private bikeBody: Phaser.GameObjects.Image | null = null;
  private bikeHead: Phaser.GameObjects.Image | null = null;
  private rearWheel: Phaser.GameObjects.Image | null = null;
  private frontWheel: Phaser.GameObjects.Image | null = null;
  /** The neck is stroked live because it stretches with the jab animation. */
  private neckGfx: Phaser.GameObjects.Graphics | null = null;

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
    this.cameras.main.setBounds(0, -400, this.map.finishX + 900, 1600);
    // The canvas is resized whenever the shell changes (rotating a phone, or a
    // window drag), and the field of view has to follow it.
    this.scale.on(Phaser.Scale.Events.RESIZE, this.applyViewScale, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.applyViewScale, this);
    });
    this.applyViewScale();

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

  /**
   * Zoom the camera so a short viewport still shows a useful slice of course.
   *
   * `cam.zoom` scales the world, so dividing the canvas height by the target
   * height gives the fraction to shrink by. Values above 1 are clamped away: a
   * tall window must keep the tight desktop framing rather than zooming in, and
   * an unbounded zoom-out would eventually show the map edges.
   */
  private applyViewScale(): void {
    const cam = this.cameras.main;
    // Height can be 0 during the first resize event, before Phaser has measured
    // the canvas: dividing would give a zero zoom and blank the scene.
    if (cam.height <= 0) return;
    const zoom = viewZoom(cam.height);
    if (Math.abs(cam.zoom - zoom) <= 0.001) return;
    cam.setZoom(zoom);
    // The backdrop is painted in canvas pixels and counter-scales itself from
    // the camera zoom, so it has to be rebuilt whenever the zoom changes.
    this.scenery?.redraw();
  }

  update(time: number, delta: number): void {
    const curr = this.curr;
    if (!curr) return;

    const t = this.prev ? Math.min(1, (performance.now() - this.receivedAt) / 55) : 1;
    const from = this.prev ?? curr;
    const pose = lerpPose(from.bike, curr.bike, t, this.pose);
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

    // Camera framing is expressed in *visible world units*, which are the canvas
    // size divided by the zoom. At zoom 1 on a desktop that is the same as
    // before; on a phone the zoom is below 1, so more course fits.
    const viewW = cam.width / cam.zoom;
    const viewH = cam.height / cam.zoom;
    // Where the bike sits across the screen. See ANCHOR_* at the top of the file:
    // these are the only two numbers to touch when the framing feels wrong.
    const aheadFraction = cam.zoom < 1 ? ANCHOR_X_MOBILE : ANCHOR_X_DESKTOP;
    const targetX = pose.x - viewW * aheadFraction;
    const targetY = pose.y - viewH * ANCHOR_Y;
    const maxX = Math.max(0, this.map.finishX + 900 - viewW);
    cam.scrollX += (Phaser.Math.Clamp(targetX, 0, maxX) - cam.scrollX) * 0.12;
    cam.scrollY += (Phaser.Math.Clamp(targetY, -360, 760) - cam.scrollY) * 0.08;
    this.scenery.update((pose.x - this.map.spawn.x) / (this.map.finishX - this.map.spawn.x), cam.scrollX, delta);
    this.chaser.update(chaseX, time);
  }

  /** Freeze frame text naming the cause of death. */
  private showDeathFrame(reason: string | null): void {
    const label = reason ? DEATH_LABEL[reason] ?? '翻车了' : '翻车了';
    const text = `✕ ${label}`;
    if (!this.deathText) {
      this.deathText = this.add
        .text(0, 0, text, {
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
      this.deathTextValue = text;
    } else if (this.deathTextValue !== text) {
      // setText re-lays out the glyphs and re-uploads a texture to the GPU, so
      // it must only run when the message actually changes. This used to fire
      // on every frame of the one-second death hold.
      this.deathText.setText(text);
      this.deathTextValue = text;
    }
    this.deathText.setVisible(true);
    const cam = this.cameras.main;
    // `setScrollFactor(0)` pins the label to the camera, but the camera zoom
    // still scales it. Undo the zoom so the death message stays a readable size
    // on a phone, where the camera is deliberately zoomed out.
    this.deathText.setScale(1 / cam.zoom);
    this.deathText.setPosition(cam.width / 2, cam.height * 0.2);
  }

  private clearDeathFrame(): void {
    if (!this.deathText?.visible) return;
    this.deathText.setVisible(false);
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

  /**
   * Draw the bike.
   *
   * The shapes never change, only where they are and how they are rotated, so
   * they are baked into three textures once and then moved as sprites. The old
   * version rebuilt ~60 primitives into a Graphics object every single frame,
   * which is the single biggest per-frame cost in the scene. Now each frame is
   * a handful of transform updates plus two wheel rotations.
   *
   * The rig is split along the same joints the animation uses:
   *   - body    : rides at the frame origin, offset and rolled by body lean
   *   - head    : rides at the neck tip, additionally lifted by the jab
   *   - wheels  : independent rotation, drawn straight into the main layer
   */
  private drawBike(pose: BikePose): void {
    const palette = this.refreshPalette();
    this.ensureBikeTextures(palette);
    const suffix = palette.key;

    // Every part is baked with its local (0,0) placed at BIKE_ORIGIN inside the
    // texture, and its origin is set to the same fraction, so an image's
    // position/rotation is exactly that part's local position/rotation.
    const originFrac = { x: BIKE_ORIGIN.x / BIKE_VIEW_SIZE, y: BIKE_ORIGIN.y / BIKE_VIEW_SIZE };

    const rear = this.rearWheel ??= this.add.image(0, 0, `pelican-wheel-rear.${suffix}`).setDepth(10);
    const front = this.frontWheel ??= this.add.image(0, 0, `pelican-wheel-front.${suffix}`).setDepth(10);
    this.applyTexture(rear, `pelican-wheel-rear.${suffix}`);
    this.applyTexture(front, `pelican-wheel-front.${suffix}`);
    rear.setPosition(pose.rearX, pose.rearY).setRotation(pose.rearAngle);
    front.setPosition(pose.frontX, pose.frontY).setRotation(pose.frontAngle);

    const frame = this.bikeFrame ??= this.add.image(0, 0, `pelican-frame.${suffix}`)
      .setDepth(11).setOrigin(originFrac.x, originFrac.y);
    this.applyTexture(frame, `pelican-frame.${suffix}`);
    frame.setPosition(pose.x, pose.y).setRotation(pose.angle);

    // Body rides on the bike, then shifts and rolls with the lean.
    const body = this.bikeBody ??= this.add.image(0, 0, `pelican-body.${suffix}`)
      .setDepth(12).setOrigin(originFrac.x, originFrac.y);
    this.applyTexture(body, `pelican-body.${suffix}`);

    const head = this.bikeHead ??= this.add.image(0, 0, `pelican-head.${suffix}`)
      .setDepth(13).setOrigin(HEAD_ORIGIN.x / HEAD_VIEW_SIZE, HEAD_ORIGIN.y / HEAD_VIEW_SIZE);
    this.applyTexture(head, `pelican-head.${suffix}`);

    const now = performance.now();
    const jab = Math.max(0, (this.beakUntil - now) / 180);
    const stretch = Math.sin(jab * Math.PI / 2);

    const cos = Math.cos(pose.angle);
    const sin = Math.sin(pose.angle);

    // The whole upper body — body, neck and head — lives inside one lean
    // transform: first shift along the bike's local x, then roll. Every part
    // below has to go through it, otherwise the head detaches from the neck as
    // soon as the player leans.
    const lean = pose.bodyLean;
    const leanShift = lean * LEAN_SHIFT;
    const leanRoll = lean * LEAN_ROLL;
    const leanCos = Math.cos(leanRoll);
    const leanSin = Math.sin(leanRoll);

    /** Map a point from leaned-body space into world space. */
    const toWorld = (lx: number, ly: number): { x: number; y: number } => {
      // Lean transform first: rotate, then shift along local x.
      const sx = lx * leanCos - ly * leanSin + leanShift;
      const sy = lx * leanSin + ly * leanCos;
      // Then the bike transform: rotate by the frame angle around the pose.
      return {
        x: pose.x + sx * cos - sy * sin,
        y: pose.y + sx * sin + sy * cos,
      };
    };

    const bodyAt = toWorld(0, 0);
    body.setPosition(bodyAt.x, bodyAt.y);
    body.setRotation(pose.angle + leanRoll);

    // Neck tip in leaned-body space; the jab pulls it down toward the body.
    const tipY = NECK_TIP_Y + stretch * NECK_STRETCH;
    const headAt = toWorld(NECK_TIP_X, tipY);
    head.setPosition(headAt.x, headAt.y);
    head.setRotation(pose.angle + leanRoll + stretch * 1.1);

    // The neck has to follow those two moving points, so it is drawn as two
    // lines every frame rather than baked. Two strokes are cheap; a baked neck
    // could not stretch with the jab. Depth sits between the body and the head
    // so the head still covers the top of the neck.
    const base = toWorld(NECK_BASE_X, NECK_BASE_Y);
    const neck = this.neckGfx ??= this.add.graphics().setDepth(12.5);
    neck.clear();
    neck.lineStyle(NECK_OUTLINE, palette.featherDeep, 1);
    neck.lineBetween(base.x, base.y, headAt.x, headAt.y);
    neck.lineStyle(NECK_WIDTH, palette.feather, 1);
    neck.lineBetween(base.x, base.y, headAt.x, headAt.y);
  }

  /**
   * Colours for the local player's outfit.
   *
   * Read from the local appearance store, not from the snapshot: cosmetics are
   * per-viewer, so each client paints the rig with its own pick and nobody sees
   * another player's skin. Rebuilt only when the ids change, which is at most a
   * couple of times per match.
   */
  private refreshPalette(): OutfitPalette {
    const local = this.registry.get('outfit') as PlayerOutfit | undefined;
    const next = buildPalette(local ?? get(appearance));
    if (next.key === this.paletteKey) return this.palette;

    // Drop the previous bake so a player cycling through skins in the lobby
    // cannot pile up textures: each combination is five 320px textures.
    if (this.paletteKey) {
      for (const base of BIKE_TEXTURE_BASES) this.textures.remove(`${base}.${this.paletteKey}`);
    }
    this.paletteKey = next.key;
    this.palette = next;
    return next;
  }

  /** Point a baked image at another texture, but only when it really changed. */
  private applyTexture(image: Phaser.GameObjects.Image | null, key: string): void {
    if (image && image.texture.key !== key) image.setTexture(key);
  }

  /**
   * Bake the static bike art into textures.
   *
   * The key carries the outfit combination, so new colours bake into fresh
   * textures instead of mutating ones live images still point at.
   */
  private ensureBikeTextures(p: OutfitPalette): void {
    if (this.bikeTexturesReady && this.textureSuffix === p.key) return;
    this.bikeTexturesReady = true;
    this.textureSuffix = p.key;

    const bake = (key: string, draw: (g: Phaser.GameObjects.Graphics) => void, w: number, h: number, ox: number, oy: number) => {
      if (this.textures.exists(key)) return;
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.translateCanvas(ox, oy);
      draw(g);
      g.generateTexture(key, w, h);
      g.destroy();
    };

    const S = BIKE_VIEW_SIZE;
    const O = BIKE_ORIGIN;
    const k = p.key;

    // Frame + handlebar + saddle, drawn around the bike's own origin.
    bake(`pelican-frame.${k}`, (g) => {
      g.lineStyle(9, p.frameDeep, 1); this.traceFrame(g);
      g.lineStyle(4, p.frame, 1); this.traceFrame(g);
      g.lineStyle(5, p.frameDeep, 1);
      g.lineBetween(34, -14, 30, -30);
      g.lineBetween(24, -31, 36, -29);
      g.fillStyle(p.frameDeep, 1).fillRoundedRect(-14, -12, 22, 7, 3);
    }, S, S, O.x, O.y);

    // Pelican body: tail, torso, wing and legs, all relative to the bike. The
    // neck is NOT baked — it has to stretch with the jab, so it is stroked live.
    bake(`pelican-body.${k}`, (g) => {
      g.fillStyle(p.featherDeep, 1).fillTriangle(-30, -32, -62, -46, -44, -16);
      g.fillStyle(p.feather, 1).fillTriangle(-32, -31, -56, -42, -43, -19);
      g.fillStyle(p.featherDeep, 1).fillEllipse(-8, -30, 61, 41);
      g.fillStyle(p.feather, 1).fillEllipse(-8, -30, 56, 36);
      g.fillStyle(p.wing, 1).fillEllipse(-11, -31, 38, 22);
      g.lineStyle(1.8, p.featherDeep, 0.9).strokeEllipse(-11, -31, 38, 22);
      g.lineStyle(4, p.leg, 1);
      g.lineBetween(-4, -12, 0, 10);
      g.lineBetween(6, -12, 2, 10);
    }, S, S, O.x, O.y);

    // Head, beak and eye as one sprite. Its local (0,0) is the neck tip, so the
    // head is drawn at (HEAD_OFFSET_X, HEAD_OFFSET_Y) from that point, matching
    // where the old vector version put it.
    bake(`pelican-head.${k}`, (g) => {
      const hx = HEAD_OFFSET_X;
      const hy = HEAD_OFFSET_Y;
      g.fillStyle(p.featherDeep, 1).fillCircle(hx, hy, 14);
      g.fillStyle(p.feather, 1).fillCircle(hx, hy, 12);
      // Beak: authored around the head, extending to the right.
      g.fillStyle(p.beakDeep, 1).fillTriangle(hx + 8, hy - 8, hx + 72, hy + 4, hx + 10, hy + 10);
      g.fillStyle(p.beak, 1).fillTriangle(hx + 10, hy - 5, hx + 67, hy + 4, hx + 12, hy + 7);
      g.fillStyle(p.beakLight, 1).fillTriangle(hx + 14, hy + 4, hx + 58, hy + 7, hx + 16, hy + 16);
      g.lineStyle(1.5, p.beakDeep, 0.9).lineBetween(hx + 12, hy + 7, hx + 62, hy + 5);
      // Eye: 同心圆（虹膜 + 瞳孔）；没有 detail.iris 的涂装保持原来的小黑点。
      if (p.ringEye) {
        g.fillStyle(p.iris, 1).fillCircle(hx + 5, hy - 4, 5);
        g.lineStyle(1, p.featherDeep, 0.45).strokeCircle(hx + 5, hy - 4, 5);
        g.fillStyle(p.pupil, 1).fillCircle(hx + 5, hy - 4, 2.6);
      } else {
        g.fillStyle(p.featherDeep, 1).fillCircle(hx + 5, hy - 4, 2.6);
      }
    }, HEAD_VIEW_SIZE, HEAD_VIEW_SIZE, HEAD_ORIGIN.x, HEAD_ORIGIN.y);

    // Wheels: tyre and spokes are shared, only the hub follows the outfit.
    bake(`pelican-wheel-rear.${k}`, (g) => this.drawWheel(g, 0, 0, p.rearHub), WHEEL_VIEW, WHEEL_VIEW, WHEEL_VIEW / 2, WHEEL_VIEW / 2);
    bake(`pelican-wheel-front.${k}`, (g) => this.drawWheel(g, 0, 0, p.frontHub), WHEEL_VIEW, WHEEL_VIEW, WHEEL_VIEW / 2, WHEEL_VIEW / 2);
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

  /**
   * Draw one wheel centred on (x, y), baked once and then rotated as a sprite.
   *
   * Spokes are spread evenly, so rotating the whole image reads as the wheel
   * spinning — no need to redraw them per frame.
   */
  private drawWheel(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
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
      const a = (i * Math.PI) / 3;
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

/**
 * Interpolate between two snapshots into a reused pose object.
 *
 * This runs every frame, and allocating a fresh ten-field object each time put
 * avoidable pressure on the garbage collector. The caller owns the scratch
 * object and must consume it before the next call.
 */
function lerpPose(a: BikeSnapshot, b: BikeSnapshot, t: number, out: BikePose): BikePose {
  const da = Phaser.Math.Angle.Wrap(b.angle - a.angle);
  out.x = Phaser.Math.Linear(a.x, b.x, t);
  out.y = Phaser.Math.Linear(a.y, b.y, t);
  out.angle = a.angle + da * t;
  out.bodyLean = Phaser.Math.Linear(a.lean, b.lean, t);
  out.frontX = Phaser.Math.Linear(a.frontWheel.x, b.frontWheel.x, t);
  out.frontY = Phaser.Math.Linear(a.frontWheel.y, b.frontWheel.y, t);
  out.frontAngle = a.frontWheel.angle + Phaser.Math.Angle.Wrap(b.frontWheel.angle - a.frontWheel.angle) * t;
  out.rearX = Phaser.Math.Linear(a.rearWheel.x, b.rearWheel.x, t);
  out.rearY = Phaser.Math.Linear(a.rearWheel.y, b.rearWheel.y, t);
  out.rearAngle = a.rearWheel.angle + Phaser.Math.Angle.Wrap(b.rearWheel.angle - a.rearWheel.angle) * t;
  return out;
}