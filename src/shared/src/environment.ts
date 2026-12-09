import type {Obstacle} from './types';
export type HazardPhase = 'safe' | 'warning' | 'active';
export function hazardPhase(o: Obstacle, elapsedMs: number): HazardPhase {
  if(o.type==='thorns') return 'active';
  if(o.type!=='tide') return 'safe';
  const cycle=o.cycleMs??4800, active=o.activeMs??1600, warning=o.warningMs??900;
  const t=((elapsedMs+(o.offsetMs??0))%cycle+cycle)%cycle;
  if(t>=cycle-active) return 'active';
  return t>=cycle-active-warning?'warning':'safe';
}
export function sceneryFrame(elapsedMs: number): number {return Math.floor(Math.max(0,elapsedMs)/125)%12;}
