/**
 * Course polish pass: make sure every obstacle can actually be jumped.
 *
 * The generator picks an `x` for each obstacle and only checks that it stands on
 * solid ground — but a barrier on a climb needs far more hop than the same
 * barrier on the flat, and a handful of them landed on the steepest stretches
 * where no leap in the game can reach them. Those are the walls that stop a
 * rider dead and made the woods courses feel broken.
 *
 * This pass leaves the layout alone except where that happens. A barrier that
 * cannot be cleared with room to spare slides along the same course to the
 * nearest spot where it can, and if the course has nowhere fair for it, it comes
 * down a little instead. Types, widths, gaps and checkpoints are untouched.
 *
 * Run with `--dry` to print what it would change.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateMap } from '../src/shared/src/types.ts';
import { bestLaunch, groundYAt, isClearable, nearCliff } from './map-fairness.mjs';

/**
 * Nearest x±offset to the obstacle's own position where it becomes clearable.
 *
 * `x` is the obstacle's left edge, the way the maps store it; the barrier's base
 * sits at the centre, so the clearability question is asked about `x + width/2`.
 */
function relocate(map, obstacle, others) {
  const start = obstacle.x;
  for (let step = 0; step <= 70; step += 1) {
    for (const dir of [-1, 1]) {
      const x = Math.round(start + dir * step * 10);
      if (groundYAt(map, x) === null || groundYAt(map, x + obstacle.width) === null) continue;
      // A barrier hugging a cliff edge is its own kind of unfair: the launch point
      // ends up over the hole. Same clearance the course tests demand.
      if (nearCliff(map, obstacle, x)) continue;
      if (others.some((o) => o !== obstacle && Math.abs(o.x - x) < 260)) continue;
      if (isClearable(map, obstacle, x + obstacle.width / 2)) return x;
    }
  }
  return null;
}

const files = readdirSync(new URL('../src/backend/maps/', import.meta.url)).filter((f) => f.endsWith('.json'));
const dry = process.argv.includes('--dry');
let changes = 0;

for (const file of files) {
  const url = new URL(`../src/backend/maps/${file}`, import.meta.url);
  const raw = JSON.parse(readFileSync(url, 'utf8'));
  const map = inflateMap(raw);
  // `inflateMap` keeps the obstacle objects by reference, so moving one moves the
  // value that gets written back.
  const obstacles = [...map.obstacles];
  const report = [];

  for (const obstacle of obstacles) {
    const cliff = nearCliff(map, obstacle);
    if (isClearable(map, obstacle) && !cliff) continue;
    const before = obstacle.x;
    const needed = Math.round(bestLaunch(map, obstacle));
    const why = cliff ? 'too close to a cliff' : `needed ${needed}px of hop`;
    const moved = relocate(map, obstacle, obstacles);
    if (moved === null) {
      // Shrink whichever dimension is actually driving the hop. A wide, low trap
      // (a bed of spikes on a climb) is made impossible by its width, not its
      // height, and shaving its height would not help anybody.
      if (obstacle.width >= obstacle.height * 2) {
        const width = Math.max(60, Math.round(obstacle.width * 0.8));
        report.push(`${file}: ${obstacle.type}@${before} w${obstacle.width} -> w${width} (nowhere fair, ${why})`);
        obstacle.width = width;
      } else {
        const height = Math.max(40, Math.round(obstacle.height * 0.8));
        report.push(`${file}: ${obstacle.type}@${before} h${obstacle.height} -> h${height} (nowhere fair, ${why})`);
        obstacle.height = height;
      }
      changes += 1;
      continue;
    }
    report.push(`${file}: ${obstacle.type}@${before} -> ${moved} (${why})`);
    obstacle.x = moved;
    changes += 1;
  }

  if (report.length === 0) continue;
  for (const line of report) console.log(line);
  if (!dry) {
    // The map files keep one obstacle per line so a diff is readable; rewrite
    // just that block instead of re-serialising the whole course.
    const text = readFileSync(url, 'utf8');
    const lines = obstacles.map((o) => `    ${JSON.stringify(o)}`);
    const block = /("obstacles": \[\n)([\s\S]*?)(\n  \])/;
    if (!block.test(text)) throw new Error(`${file}: obstacle block not found`);
    writeFileSync(url, text.replace(block, (_, head, _old, tail) => `${head}${lines.join(',\n')}${tail}`));
  }
}

console.log(`${dry ? 'would fix' : 'fixed'} ${changes} obstacle(s) across ${files.length} maps`);
