import { readFileSync } from 'node:fs';
import { jumpTargets, shouldPedal, balanceInput } from './scripts/course-driver.mjs';
import { Simulation } from './src/backend/src/game/simulation';
import { inflateMap } from './src/shared/src/types';

const COURSES = ['coast-01', 'coast-02', 'coast-03', 'woods-01', 'woods-02', 'woods-03'];
for (const id of COURSES) {
  const map = inflateMap(JSON.parse(readFileSync(new URL(`./src/backend/maps/${id}.json`, import.meta.url), 'utf8')) as any);
  const s: any = new Simulation(map);
  const targets = jumpTargets(map);
  let last = 0;
  const events: string[] = [];
  const speeds: number[] = [];
  for (let i = 0; i < 20000 && !s.getOutcome(); i++) {
    const b = s.snapshot('m', i, 'playing').bike;
    if (i % 60 === 0) speeds.push(b.speed);
    const jump = b.canJump && targets.some((x: number) => b.x > x && b.x < x + 45) && i - last > 35;
    if (jump) last = i;
    const before = s.getCrashCount();
    const hitsBefore = b.hazardHits;
    s.step({ pedal: shouldPedal(map, b), lean: balanceInput(b, s.chassis.angularVelocity * 60), jump }, 1 / 60);
    const after = s.snapshot('m', i, 'playing').bike;
    if (after.hazardHits > hitsBefore) events.push(`hazard@${Math.round(b.x)}`);
    if (s.getCrashCount() > before) events.push(`crash:${after.lastCrashReason}@${Math.round(b.x)}`);
  }
  const out = s.getOutcome();
  const avg = speeds.reduce((a, b) => a + b, 0) / Math.max(1, speeds.length);
  console.log(
    `${id.padEnd(9)} ${(out?.result ?? 'timeout').padEnd(7)} t=${(s.getElapsedMs() / 1000).toFixed(1)}s ` +
    `prog=${(s.progress() * 100).toFixed(0)}% crash=${s.getCrashCount()} ` +
    `chase=${s.chaseBase.toFixed(0)}-${s.chasePeak.toFixed(0)} obst=${map.obstacles.length} ` +
    `bikeAvg=${avg.toFixed(0)}px/s x=${Math.round(s.chassis.position.x)}`,
  );
  if (events.length) console.log('   ' + events.slice(0, 6).join('  '));
  s.dispose();
}