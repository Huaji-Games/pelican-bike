// Reproducible coordinated input used by integration tests, not player assistance.
export function jumpTargets(map){
  const gaps=map.terrain.slice(1).flatMap((s,i)=>s.from.x>map.terrain[i].to.x?[map.terrain[i].to.x-110]:[]);
  return [...gaps,...map.obstacles.map(o=>o.x-(o.type==='thorns'?130:o.height>=58?175:155))].sort((a,b)=>a-b);
}

export function shouldPedal(map,bike){
  const nearDescent=map.terrain.some(seg=>(seg.to.y-seg.from.y)/(seg.to.x-seg.from.x)>.28&&bike.x>seg.from.x-260&&bike.x<seg.to.x+80);
  return !nearDescent || bike.speed<275;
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
