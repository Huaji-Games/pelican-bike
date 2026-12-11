/**
 * Static content for the terminal ride: biome palettes, ASCII props, hazard
 * silhouettes and the relic pool. Keeping it here means game.ts stays about
 * simulation and layout only.
 */

export type HazardKind = 'crab' | 'driftwood' | 'spikes' | 'thorns' | 'buoy' | 'bomb' | 'gull';
export type DecorKind = 'palm' | 'tree' | 'mesa' | 'pine' | 'post';

export interface Biome {
  readonly id: string;
  readonly name: string;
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
export const PELICAN_RIDE: readonly string[] = ['    __    ', '   (o> \\  ', '  /(   )\\ ', 'o=|====|=o', '  o    o  '];
export const PELICAN_PEDAL: readonly string[] = ['    __    ', '   (o> /  ', '  /(   )\\ ', 'o=|====|=o', '  o    o  '];
export const PELICAN_AIR: readonly string[] = ['    __    ', '   (o>>   ', '  /(   )  ', ' o=|==|   ', '   o  o   '];
export const PELICAN_WIPEOUT: readonly string[] = ['    __    ', '   (x> \\  ', '  /(   )\\ ', 'x=|====|=x', '  x    x  '];

export const HERO_W = 10;
export const HERO_H = 5;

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
  readonly tag: string;
  readonly blurb: string;
  readonly max: number;
  readonly style: string;
}

export const BLESSINGS: readonly BlessingDef[] = [
  { id: 'updraft', name: 'UPDRAFT', tag: 'AIR', blurb: '+1 air jump', max: 2, style: '1;38;5;74' },
  { id: 'tailwind', name: 'TAILWIND', tag: 'PACE', blurb: '+10% cruise', max: 3, style: '1;38;5;71' },
  { id: 'shell', name: 'SPARE SHELL', tag: 'SAFE', blurb: 'absorb one hit', max: 3, style: '1;38;5;180' },
  { id: 'magnet', name: 'FISH LURE', tag: 'LURE', blurb: 'fish fly to you', max: 2, style: '1;38;5;132' },
  { id: 'springs', name: 'SPRING LEGS', tag: 'HOP', blurb: '+12% jump', max: 3, style: '1;38;5;73' },
  { id: 'glide', name: 'FEATHER FALL', tag: 'WIND', blurb: 'softer falls', max: 2, style: '1;38;5;110' },
  { id: 'feast', name: 'FEAST MODE', tag: 'FISH', blurb: 'fish feed combo', max: 2, style: '1;38;5;179' },
  { id: 'undertow', name: 'UNDERTOW', tag: 'TIDE', blurb: 'slower surge', max: 2, style: '1;38;5;67' },
  { id: 'adrenaline', name: 'ADRENALINE', tag: 'FIRE', blurb: 'cheaper boosts', max: 2, style: '1;38;5;167' },
  { id: 'pelicanomics', name: 'PELICANOMICS', tag: 'GOLD', blurb: '+25% score', max: 3, style: '1;38;5;143' },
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
} as const;

