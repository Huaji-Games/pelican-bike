export function dangerState(distance: number, active: boolean): {min:number;max:number;period:number}|null {
  if (!active || distance > 300) return null;
  const severity = 1 - Math.max(0, distance) / 300;
  return {min:.2 + severity * .18, max:.55 + severity * .3, period:1.2 - severity * .4};
}
