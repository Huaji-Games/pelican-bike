import type { FinishResult, GameSnapshot } from '@pelicant/shared';

/**
 * Per-match numbers the server does not send: they are cheap to derive from the
 * snapshot stream on the client and only exist to flavour the result card.
 */
export interface MatchStats {
  maxSpeedKmh: number;
  jumps: number;
  minChaseGap: number;
  crashes: number;
}

export function createMatchStats(): MatchStats {
  return { maxSpeedKmh: 0, jumps: 0, minChaseGap: Number.POSITIVE_INFINITY, crashes: 0 };
}

export function resetMatchStats(stats: MatchStats): void {
  stats.maxSpeedKmh = 0;
  stats.jumps = 0;
  stats.minChaseGap = Number.POSITIVE_INFINITY;
  stats.crashes = 0;
}

export interface Highlight {
  tag: string;
  text: string;
}

/**
 * Exactly one line, picked for flavour — the most unusual thing that happened.
 * Falls back to `null` so the card can simply skip the row.
 */
export function pickHighlight(stats: MatchStats, finish: FinishResult): Highlight | null {
  const kmh = Math.round(stats.maxSpeedKmh);
  const gap = Math.max(0, Math.round(stats.minChaseGap));
  const progress = Math.round(finish.progress * 100);

  if (finish.result === 'win' && stats.jumps === 0) {
    return { tag: '铁嘴', text: '全程一次都没张嘴，硬是把车骑到了终点' };
  }
  if (finish.result === 'win' && stats.crashes === 0) {
    return { tag: '零失误', text: '一次没翻，追赶者连你们的尾灯都没看见' };
  }
  if (finish.result === 'win' && stats.minChaseGap < 260) {
    return { tag: '擦肩', text: `追赶者最近只差 ${gap} px，再多停半秒就是另一个结局` };
  }
  if (stats.jumps >= 12) {
    return { tag: '啄木鸟', text: `这一局戳了 ${stats.jumps} 次地，嘴比脚还忙` };
  }
  if (kmh >= 40) {
    return { tag: '起飞', text: `峰值 ${kmh} km/h，车架都在替你们祈祷` };
  }
  if (stats.crashes >= 3 && finish.result === 'win') {
    return { tag: '不倒翁', text: `翻了 ${stats.crashes} 次还是爬起来到了终点` };
  }
  if (finish.result === 'lose' && progress >= 75) {
    return { tag: '差一点', text: `都跑到 ${progress}% 了，追赶者偏偏在最后一段不客气` };
  }
  if (finish.result === 'lose' && progress <= 15) {
    return { tag: '出门即终', text: `才 ${progress}%，这局大概是给追赶者热身的` };
  }
  if (finish.result === 'abort') {
    return { tag: '散伙', text: '有人先下了车，追赶者替他把这局收了尾' };
  }
  return null;
}

export function recordMatchStats(stats: MatchStats, snapshot: GameSnapshot): void {
  stats.maxSpeedKmh = Math.max(stats.maxSpeedKmh, snapshot.bike.speed * .09);
  stats.minChaseGap = Math.min(stats.minChaseGap, snapshot.bike.x - snapshot.chaseX);
  stats.crashes = Math.max(stats.crashes, snapshot.crashCount);
  stats.jumps = Math.max(stats.jumps, snapshot.bike.jumpCount);
}
