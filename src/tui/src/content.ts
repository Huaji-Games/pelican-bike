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
  readonly tagline: string;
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
  readonly light: boolean;
  readonly night: boolean;
  readonly hazardWeights: readonly HazardKind[];
  readonly decorKind: DecorKind;
  readonly farArt: readonly string[];
}

export const BIOMES: readonly Biome[] = [
  {
    id: 'coast',
    name: 'COAST',
    tagline: 'salt / sun / rude crabs',
    sky: ['48;5;117', '48;5;153', '48;5;159'],
    cloud: '1;38;5;255',
    sun: '1;38;5;220',
    star: '38;5;253',
    far: '38;5;30',
    decor: '1;38;5;35',
    groundTop: '1;38;5;222',
    groundLine: '38;5;178',
    soil: '48;5;137',
    speck: '38;5;180',
    accent: '1;38;5;39',
    light: true,
    night: false,
    hazardWeights: ['crab', 'driftwood', 'spikes', 'gull', 'buoy'],
    decorKind: 'palm',
    farArt: ['  _____  ', ' /~~~~~\\ ', '/_______\\'],
  },
  {
    id: 'mangrove',
    name: 'MANGROVE',
    tagline: 'roots / fog / poor choices',
    sky: ['48;5;22', '48;5;29', '48;5;65'],
    cloud: '38;5;151',
    sun: '1;38;5;220',
    star: '38;5;156',
    far: '38;5;22',
    decor: '38;5;70',
    groundTop: '1;38;5;107',
    groundLine: '38;5;64',
    soil: '48;5;58',
    speck: '38;5;143',
    accent: '1;38;5;113',
    light: false,
    night: false,
    hazardWeights: ['thorns', 'driftwood', 'spikes', 'bomb', 'gull'],
    decorKind: 'tree',
    farArt: [' .%%%%%. ', '%%%%#%%%%', '   |||   '],
  },
  {
    id: 'canyon',
    name: 'CANYON',
    tagline: 'red rock / no shade',
    sky: ['48;5;130', '48;5;173', '48;5;216'],
    cloud: '1;38;5;230',
    sun: '1;38;5;196',
    star: '38;5;224',
    far: '38;5;94',
    decor: '38;5;95',
    groundTop: '1;38;5;179',
    groundLine: '38;5;94',
    soil: '48;5;94',
    speck: '38;5;180',
    accent: '1;38;5;202',
    light: true,
    night: false,
    hazardWeights: ['spikes', 'bomb', 'driftwood', 'gull', 'crab'],
    decorKind: 'mesa',
    farArt: ['  _____  ', ' /#####\\ ', '/#######\\'],
  },
  {
    id: 'tundra',
    name: 'FROSTLINE',
    tagline: 'ice / pines / zero grip',
    sky: ['48;5;111', '48;5;153', '48;5;195'],
    cloud: '38;5;255',
    sun: '1;38;5;231',
    star: '38;5;255',
    far: '38;5;110',
    decor: '38;5;23',
    groundTop: '1;38;5;231',
    groundLine: '38;5;110',
    soil: '48;5;67',
    speck: '38;5;153',
    accent: '1;38;5;45',
    light: true,
    night: false,
    hazardWeights: ['spikes', 'buoy', 'driftwood', 'thorns', 'gull'],
    decorKind: 'pine',
    farArt: ['   /\\    ', '  /  \\   ', ' /____\\  '],
  },
  {
    id: 'nightfall',
    name: 'NIGHTFALL',
    tagline: 'moonlight / pier / grudge gulls',
    sky: ['48;5;16', '48;5;17', '48;5;18'],
    cloud: '38;5;61',
    sun: '1;38;5;231',
    star: '38;5;253',
    far: '38;5;60',
    decor: '38;5;244',
    groundTop: '38;5;250',
    groundLine: '38;5;240',
    soil: '48;5;235',
    speck: '38;5;244',
    accent: '1;38;5;213',
    light: false,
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

export const HAZARD_NAMES: Record<HazardKind, string> = {
  crab: 'a crab with opinions',
  driftwood: 'a drifting log',
  spikes: 'the spike bed',
  thorns: 'the thorn wall',
  buoy: 'a buoy out of water',
  bomb: 'a forgotten bomb',
  gull: 'a low-flying gull',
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
  { id: 'updraft', name: 'UPDRAFT', tag: 'AIR', blurb: '+1 air jump', max: 2, style: '1;38;5;117' },
  { id: 'tailwind', name: 'TAILWIND', tag: 'PACE', blurb: '+10% cruise', max: 3, style: '1;38;5;114' },
  { id: 'shell', name: 'SPARE SHELL', tag: 'SAFE', blurb: 'absorb one wipeout', max: 3, style: '1;38;5;222' },
  { id: 'magnet', name: 'FISH LURE', tag: 'LURE', blurb: 'fish fly to you', max: 2, style: '1;38;5;213' },
  { id: 'springs', name: 'SPRING LEGS', tag: 'HOP', blurb: '+12% jump', max: 3, style: '1;38;5;159' },
  { id: 'glide', name: 'FEATHER FALL', tag: 'WIND', blurb: 'softer falls', max: 2, style: '1;38;5;189' },
  { id: 'feast', name: 'FEAST MODE', tag: 'FISH', blurb: 'fish feed combo', max: 2, style: '1;38;5;220' },
  { id: 'undertow', name: 'UNDERTOW', tag: 'TIDE', blurb: 'slower tide', max: 2, style: '1;38;5;45' },
  { id: 'adrenaline', name: 'ADRENALINE', tag: 'FIRE', blurb: 'cheaper boosts', max: 2, style: '1;38;5;203' },
  { id: 'pelicanomics', name: 'PELICANOMICS', tag: 'GOLD', blurb: '+25% score', max: 3, style: '1;38;5;227' },
];

export const RELIC_TAGS: Record<BlessingId, string> = Object.fromEntries(
  BLESSINGS.map((blessing) => [blessing.id, blessing.tag]),
) as Record<BlessingId, string>;

export const UI = {
  bg: '48;5;234',
  panel: '48;5;235',
  panelDeep: '48;5;233',
  text: '38;5;252',
  dim: '38;5;244',
  label: '1;38;5;250',
  accent: '1;38;5;215',
  good: '1;38;5;114',
  gold: '1;38;5;220',
  warn: '1;38;5;203',
  border: '38;5;240',
  borderHot: '1;38;5;203',
  water: '48;5;24',
  waterFoam: '1;38;5;87',
  abyss: '48;5;232',
  abyssSpeck: '38;5;238',
  heroLight: '1;38;5;16',
  heroDark: '1;38;5;255',
  beak: '1;38;5;214',
  bike: '1;38;5;197',
  wheel: '1;38;5;250',
  fish: '1;38;5;220',
  golden: '1;38;5;227',
  spark: '1;38;5;195',
  dust: '38;5;180',
  feather: '38;5;255',
  boost: '1;38;5;45',
} as const;

