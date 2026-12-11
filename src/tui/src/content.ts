/**
 * Static content for the terminal ride: biome palettes, ASCII props, hazard
 * silhouettes and the relic pool. Keeping it here means game.ts stays about
 * simulation and layout only.
 */
import type { Lang } from './i18n';

export type HazardKind = 'crab' | 'driftwood' | 'spikes' | 'thorns' | 'buoy' | 'bomb' | 'gull';
export type DecorKind = 'palm' | 'tree' | 'mesa' | 'pine' | 'post';

export interface Biome {
  readonly id: string;
  readonly name: string;
  readonly zhName: string;
  /** Background SGR for three vertical bands, top to horizon. */
  readonly sky: readonly string[];
  readonly cloud: string;
  readonly sun: string;
  readonly star: string;
  readonly far: string;
  readonly decor: string;
  readonly groundTop: string;
  readonly groundLine: string;
  readonly soil: string;
  readonly speck: string;
  readonly accent: string;
  readonly night: boolean;
  readonly hazardWeights: readonly HazardKind[];
  readonly decorKind: DecorKind;
  readonly farArt: readonly string[];
}

export const BIOMES: readonly Biome[] = [
  {
    id: 'coast',
    name: 'COAST',
    zhName: '海岸',
    sky: ['48;5;232', '48;5;233', '48;5;234'],
    cloud: '38;5;240',
    sun: '1;38;5;179',
    star: '38;5;242',
    far: '38;5;238',
    decor: '38;5;241',
    groundTop: '1;38;5;179',
    groundLine: '38;5;137',
    soil: '48;5;235',
    speck: '38;5;238',
    accent: '1;38;5;74',
    night: false,
    hazardWeights: ['crab', 'driftwood', 'spikes', 'gull', 'buoy'],
    decorKind: 'palm',
    farArt: ['  _____  ', ' /~~~~~\\ ', '/_______\\'],
  },
  {
    id: 'mangrove',
    name: 'MANGROVE',
    zhName: '红树林',
    sky: ['48;5;232', '48;5;233', '48;5;234'],
    cloud: '38;5;241',
    sun: '1;38;5;143',
    star: '38;5;240',
    far: '38;5;236',
    decor: '38;5;65',
    groundTop: '1;38;5;65',
    groundLine: '38;5;28',
    soil: '48;5;234',
    speck: '38;5;237',
    accent: '1;38;5;71',
    night: false,
    hazardWeights: ['thorns', 'driftwood', 'spikes', 'bomb', 'gull'],
    decorKind: 'tree',
    farArt: [' .%%%%%. ', '%%%%#%%%%', '   |||   '],
  },
  {
    id: 'canyon',
    name: 'CANYON',
    zhName: '峡谷',
    sky: ['48;5;232', '48;5;233', '48;5;234'],
    cloud: '38;5;240',
    sun: '1;38;5;131',
    star: '38;5;240',
    far: '38;5;237',
    decor: '38;5;95',
    groundTop: '1;38;5;173',
    groundLine: '38;5;94',
    soil: '48;5;235',
    speck: '38;5;238',
    accent: '1;38;5;173',
    night: false,
    hazardWeights: ['spikes', 'bomb', 'driftwood', 'gull', 'crab'],
    decorKind: 'mesa',
    farArt: ['  _____  ', ' /#####\\ ', '/#######\\'],
  },
  {
    id: 'tundra',
    name: 'FROSTLINE',
    zhName: '霜线',
    sky: ['48;5;232', '48;5;233', '48;5;234'],
    cloud: '38;5;245',
    sun: '1;38;5;195',
    star: '38;5;242',
    far: '38;5;238',
    decor: '38;5;60',
    groundTop: '1;38;5;117',
    groundLine: '38;5;67',
    soil: '48;5;234',
    speck: '38;5;238',
    accent: '1;38;5;117',
    night: false,
    hazardWeights: ['spikes', 'buoy', 'driftwood', 'thorns', 'gull'],
    decorKind: 'pine',
    farArt: ['   /\\    ', '  /  \\   ', ' /____\\  '],
  },
  {
    id: 'nightfall',
    name: 'NIGHTFALL',
    zhName: '夜幕',
    sky: ['48;5;16', '48;5;232', '48;5;233'],
    cloud: '38;5;60',
    sun: '1;38;5;252',
    star: '38;5;245',
    far: '38;5;238',
    decor: '38;5;242',
    groundTop: '38;5;244',
    groundLine: '38;5;238',
    soil: '48;5;233',
    speck: '38;5;237',
    accent: '1;38;5;132',
    night: true,
    hazardWeights: ['gull', 'bomb', 'spikes', 'buoy', 'crab'],
    decorKind: 'post',
    farArt: ['|#|#|#|#|', '|#|#|#|#|', '|#|#|#|#|'],
  },
];

export const HAZARD_ART: Record<HazardKind, readonly string[]> = {
  crab: ['_w_', '(^)'],
  driftwood: ['=~~~~=', ' =--= '],
  spikes: ['/\\/\\/\\', '^^^^^^'],
  thorns: ['/\\/\\/\\', '\\/\\/\\/', '  ||  '],
  buoy: [' _ ', '(o)', ' | ', '_|_'],
  bomb: [' . ', '(@)', '/|\\'],
  gull: ['\\v/', ' ~ '],
};

export const WIDE_HAZARD_ART: Partial<Record<HazardKind, readonly string[]>> = {
  spikes: ['/\\/\\/\\/\\', '^^^^^^^^'],
  thorns: ['/\\/\\/\\/\\', '\\/\\/\\/\\/', '   ||   '],
};

export const DECOR_ART: Record<DecorKind, readonly string[]> = {
  palm: [' \\|/ ', '  |  ', '  |  '],
  tree: [' .%%%. ', '%%###%%', '   |   '],
  mesa: [' ____ ', '|####|', '|####|'],
  pine: ['  /\\  ', ' /||\\ ', '/_||_\\'],
  post: [' | | ', ' | | '],
};

/** Pelican on a bicycle, five rows tall and ten columns wide. */
export const PELICAN_RIDE: readonly string[] = [
  '   .--.   ',
  '  (o>~~)  ',
  ' /(____)\\ ',
  '+=|====|=+',
  ' o      o ',
];
export const PELICAN_PEDAL: readonly string[] = [
  '   .--.   ',
  '  (o>~~)  ',
  ' /(____)\\ ',
  '+=|====|=+',
  ' O      O ',
];
export const PELICAN_AIR: readonly string[] = [
  '  .--.    ',
  ' (o>~~)   ',
  '/(____)\\  ',
  ' +=|==|+  ',
  '   o  o   ',
];
export const PELICAN_DIVE: readonly string[] = [
  '          ',
  '   .--.   ',
  '  (o>~~)  ',
  ' /(____)\\ ',
  ' +=|==|+  ',
];
export const PELICAN_DIVE2: readonly string[] = [
  '          ',
  '  .--.    ',
  ' (o>~~)   ',
  '/(____)\\  ',
  '+=|==|+   ',
];
export const PELICAN_WIPEOUT: readonly string[] = [
  '  .--.    ',
  ' (x>~~)   ',
  '/(____)\\  ',
  'x=|====|=x',
  '  x    x  ',
];

export const HERO_W = 10;
export const HERO_H = 5;

export function biomeName(biome: Biome, lang: Lang): string {
  return lang === 'zh' ? biome.zhName : biome.name;
}

export function blessingName(blessing: BlessingDef, lang: Lang): string {
  return lang === 'zh' ? blessing.zhName : blessing.name;
}

export function blessingTag(blessing: BlessingDef, lang: Lang): string {
  return lang === 'zh' ? blessing.zhTag : blessing.tag;
}

export function blessingBlurb(blessing: BlessingDef, lang: Lang): string {
  return lang === 'zh' ? blessing.zhBlurb : blessing.blurb;
}

export type BlessingId =
  | 'updraft'
  | 'tailwind'
  | 'shell'
  | 'magnet'
  | 'springs'
  | 'glide'
  | 'feast'
  | 'undertow'
  | 'adrenaline'
  | 'pelicanomics';

export interface BlessingDef {
  readonly id: BlessingId;
  readonly name: string;
  readonly zhName: string;
  readonly tag: string;
  readonly zhTag: string;
  readonly blurb: string;
  readonly zhBlurb: string;
  readonly max: number;
  readonly style: string;
}

export const BLESSINGS: readonly BlessingDef[] = [
  { id: 'updraft', name: 'UPDRAFT', zhName: '上升气流', tag: 'AIR', zhTag: '空', blurb: '+1 air jump', zhBlurb: '多一次空中跳', max: 2, style: '1;38;5;74' },
  { id: 'tailwind', name: 'TAILWIND', zhName: '顺风', tag: 'PACE', zhTag: '速', blurb: '+10% cruise', zhBlurb: '巡航速度 +10%', max: 3, style: '1;38;5;71' },
  { id: 'shell', name: 'SPARE SHELL', zhName: '备用贝壳', tag: 'SAFE', zhTag: '护', blurb: 'absorb one hit', zhBlurb: '挡下一次碰撞', max: 3, style: '1;38;5;180' },
  { id: 'magnet', name: 'FISH LURE', zhName: '鱼群诱饵', tag: 'LURE', zhTag: '诱', blurb: 'fish fly to you', zhBlurb: '鱼群自动靠近', max: 2, style: '1;38;5;132' },
  { id: 'springs', name: 'SPRING LEGS', zhName: '弹簧腿', tag: 'HOP', zhTag: '跳', blurb: '+12% jump', zhBlurb: '跳跃高度 +12%', max: 3, style: '1;38;5;73' },
  { id: 'glide', name: 'FEATHER FALL', zhName: '羽毛缓降', tag: 'WIND', zhTag: '羽', blurb: 'softer falls', zhBlurb: '下落更慢', max: 2, style: '1;38;5;110' },
  { id: 'feast', name: 'FEAST MODE', zhName: '饱餐模式', tag: 'FISH', zhTag: '鱼', blurb: 'fish feed combo', zhBlurb: '吃鱼增加连击', max: 2, style: '1;38;5;179' },
  { id: 'undertow', name: 'UNDERTOW', zhName: '退潮', tag: 'TIDE', zhTag: '潮', blurb: 'slower surge', zhBlurb: '浪头追得更慢', max: 2, style: '1;38;5;67' },
  { id: 'adrenaline', name: 'ADRENALINE', zhName: '肾上腺素', tag: 'FIRE', zhTag: '火', blurb: 'cheaper boosts', zhBlurb: '加速更省体力', max: 2, style: '1;38;5;167' },
  { id: 'pelicanomics', name: 'PELICANOMICS', zhName: '鹈鹕经济学', tag: 'GOLD', zhTag: '金', blurb: '+25% score', zhBlurb: '分数 +25%', max: 3, style: '1;38;5;143' },
];

export const UI = {
  bg: '48;5;232',
  panel: '48;5;234',
  panelDeep: '48;5;233',
  text: '38;5;250',
  dim: '38;5;242',
  label: '1;38;5;252',
  accent: '1;38;5;180',
  good: '1;38;5;108',
  gold: '1;38;5;179',
  warn: '1;38;5;167',
  border: '38;5;238',
  borderHot: '1;38;5;167',
  water: '48;5;17',
  waterFoam: '1;38;5;110',
  abyss: '48;5;232',
  abyssSpeck: '38;5;236',
  hero: '1;38;5;252',
  beak: '1;38;5;173',
  bike: '1;38;5;131',
  wheel: '38;5;248',
  fish: '1;38;5;179',
  golden: '1;38;5;221',
  spark: '1;38;5;116',
  dust: '38;5;241',
  feather: '38;5;250',
  boost: '1;38;5;74',
  ghost: '38;5;244',
  ghostFade: '38;5;238',
} as const;

