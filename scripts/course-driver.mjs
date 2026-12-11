// Reproducible coordinated input used by integration tests, not player assistance.
export function jumpTargets(map){
  const gaps=map.terrain.slice(1).flatMap((s,i)=>s.from.x>map.terrain[i].to.x?[map.terrain[i].to.x-110]:[]);
  // Aim early enough that the jump window is wide: at 400px/s the bike covers
  // ~7px per frame, so a 45px window is only about six frames and a single
  // missed frame left the bike driving into the obstacle and stalling against it.
  //
  // `obstacle.x` is the near (left) edge, so the lead must NOT subtract the
  // obstacle width: doing that made wide spike beds trigger a jump far too
  // early, and the bike landed inside the bed instead of past it. Take off a
  // fixed distance before the near edge instead. At cruise the hop covers
  // ~360-420px and the bike is ~80px long, so 120px clears the front wheel at
  // launch while the rear wheel still clears beds up to ~190px wide.
  const obstacleLead = 120;
  return [...gaps,...map.obstacles.map(o=>o.x-obstacleLead)].sort((a,b)=>a-b);
}

export function shouldPedal(map,bike){
  // Only ease off into a genuine descent (positive slope). The old test used
  // `> .28` on the raw slope, which also matched nothing on a climb, but the
  // window was so wide that a slow bike on a steep uphill stopped pedalling and
  // stalled; keep the pedal down unless the bike is already fast downhill.
  const slopeAt = map.terrain.find((seg) => bike.x >= seg.from.x && bike.x <= seg.to.x);
  const slope = slopeAt ? (slopeAt.to.y - slopeAt.from.y) / (slopeAt.to.x - slopeAt.from.x) : 0;
  if (slope > .2) return bike.speed < 320; // fast descent: coast, slow descent: keep driving
  return true; // flat or climbing: always pedal
}
// Body lean is the pelican's centre of gravity and it holds where it is left,
// so the driver steers it like a posture: work out the posture that would put
// the frame back on the support angle, then push toward it.
export function balanceInput(bike,angularSpeed){
  const target=bike.grounded?bike.slope:0;
  const error=Math.atan2(Math.sin(bike.angle-target),Math.cos(bike.angle-target));
  // Positive lean pitches the nose down, so a nose-high frame wants a negative
  // posture. Grade drift is a pressure, not a lock, so this can always win.
  const desired=Math.max(-1,Math.min(1,-error*3-angularSpeed*1.2));
  const diff=desired-(bike.lean??0);
  return Math.abs(diff)>.12?Math.sign(diff):0;
}
