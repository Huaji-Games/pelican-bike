/**
 * Tiny two-language dictionary for the terminal ride. Only UI chrome lives
 * here; biome and relic names sit next to their data in content.ts.
 */
export type Lang = 'en' | 'zh';

export interface Copy {
  readonly languageName: string;
  readonly readySub: string;
  readonly readyStart: string;
  readonly readyMode: string;
  readonly readyUnit: string;
  readonly readyControls: string;
  readonly readyDive: string;
  readonly readyKeys: string;
  readonly hudScore: string;
  readonly hudBest: string;
  readonly hudDist: string;
  readonly hudSurge: string;
  readonly hudStamina: string;
  readonly hudRelic: string;
  readonly hudPick: string;
  readonly hudRiders: string;
  readonly pickRelic: string;
  readonly overTitle: string;
  readonly overCause: string;
  readonly finishTitle: string;
  readonly finishCause: string;
  readonly statDist: string;
  readonly statScore: string;
  readonly statFish: string;
  readonly statCombo: string;
  readonly statHits: string;
  readonly statBest: string;
  readonly again: string;
  readonly splash: string;
  readonly tired: string;
  readonly shell: string;
  readonly bombed: string;
  readonly flat: string;
  readonly gulled: string;
  readonly bump: string;
  readonly golden: string;
  readonly draft: string;
  readonly footerReady: string;
  readonly footerRunning: string;
  readonly footerBlessing: string;
  readonly footerOver: string;
  readonly exit: string;
}

export const COPY: Record<Lang, Copy> = {
  en: {
    languageName: 'ENGLISH',
    readySub: 'INFINITE FLOW',
    readyStart: 'PRESS SPACE TO START',
    readyMode: 'MODE',
    readyUnit: 'm',
    readyControls: 'SPACE jump / D boost',
    readyDive: 'S or ↓ dive / A or ← brake',
    readyKeys: 'M mode / L lang / C colour / Q quit',
    hudScore: 'SCORE',
    hudBest: 'BEST',
    hudDist: 'DIST',
    hudSurge: 'SURGE',
    hudStamina: 'STAM',
    hudRelic: 'RELIC',
    hudPick: 'PICK',
    hudRiders: 'RIDERS',
    pickRelic: 'PICK A RELIC',
    overTitle: 'WIPEOUT',
    overCause: 'caught by the surge',
    finishTitle: 'FINISHED',
    finishCause: 'finish line crossed',
    statDist: 'DIST',
    statScore: 'SCORE',
    statFish: 'FISH',
    statCombo: 'COMBO',
    statHits: 'HITS',
    statBest: 'BEST',
    again: '[SPACE] RIDE AGAIN',
    splash: 'SPLASH',
    tired: 'TIRED',
    shell: 'SHELL',
    bombed: 'BOMBED',
    flat: 'FLAT',
    gulled: 'GULLED',
    bump: 'BUMP',
    golden: 'GOLDEN',
    draft: 'DRAFT',
    footerReady: 'SPACE start / M mode / L lang / C colour / Q quit',
    footerRunning: 'SPACE jump / D boost / S/↓ dive / A/← brake / L lang / Q quit',
    footerBlessing: '1 / 2 / 3 choose',
    footerOver: 'SPACE retry / M mode / L lang / Q quit',
    exit: 'Thanks for riding!',
  },
  zh: {
    languageName: '中文',
    readySub: '无限流',
    readyStart: '按空格开始',
    readyMode: '模式',
    readyUnit: '米',
    readyControls: '空格 跳跃 / D 加速',
    readyDive: 'S 或 ↓ 俯冲 / A 或 ← 减速',
    readyKeys: 'M 模式 / L 语言 / C 颜色 / Q 退出',
    hudScore: '分数',
    hudBest: '最佳',
    hudDist: '距离',
    hudSurge: '浪头',
    hudStamina: '体力',
    hudRelic: '遗物',
    hudPick: '选择',
    hudRiders: '同骑',
    pickRelic: '选一个遗物',
    overTitle: '翻车',
    overCause: '被浪头追上',
    finishTitle: '完赛',
    finishCause: '冲过终点线',
    statDist: '距离',
    statScore: '分数',
    statFish: '鱼',
    statCombo: '连击',
    statHits: '碰撞',
    statBest: '最佳',
    again: '[空格] 再来一次',
    splash: '落水',
    tired: '力竭',
    shell: '贝壳',
    bombed: '炸飞',
    flat: '撞扁',
    gulled: '被鸟撞',
    bump: '碰撞',
    golden: '金鱼',
    draft: '跟车',
    footerReady: '空格 开始 / M 模式 / L 语言 / C 颜色 / Q 退出',
    footerRunning: '空格 跳跃 / D 加速 / S/↓ 俯冲 / A/← 减速 / L 语言 / Q 退出',
    footerBlessing: '1 / 2 / 3 选择',
    footerOver: '空格 重来 / M 模式 / L 语言 / Q 退出',
    exit: '感谢骑行！',
  },
};

export function copyFor(lang: Lang): Copy {
  return COPY[lang];
}

export function languageLine(lang: Lang): string {
  return lang === 'zh' ? `[L] 语言: ${COPY.zh.languageName}` : `[L] LANGUAGE: ${COPY.en.languageName}`;
}

export function frenzyLine(lang: Lang, combo: number): string {
  return lang === 'zh' ? `连击 x${combo}` : `FRENZY x${combo}`;
}

/** The READY panel mode row, e.g. `MODE  ∞` or `模式  300 米`. */
export function modeLine(lang: Lang, mode: 'infinite' | 'fixed', target: number): string {
  const copy = COPY[lang];
  const value = mode === 'fixed' ? `${target} ${copy.readyUnit}` : '∞';
  return `${copy.readyMode}  ${value}`;
}
