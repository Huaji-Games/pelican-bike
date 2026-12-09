// Reproducible coordinated input used by integration tests, not player assistance.
export function jumpTargets(map){
  const gaps=map.terrain.slice(1).flatMap((s,i)=>s.from.x>map.terrain[i].to.x?[map.terrain[i].to.x-110]:[]);
  return [...gaps,...map.obstacles.map(o=>o.x-(o.type==='thorns'?130:o.height>=58?175:155))].sort((a,b)=>a-b);
}

export function shouldPedal(map,bike){
  const nearDescent=map.terrain.some(seg=>(seg.to.y-seg.from.y)/(seg.to.x-seg.from.x)>.28&&bike.x>seg.from.x-260&&bike.x<seg.to.x+80);
  return !nearDescent || bike.speed<275;
}
export function balanceInput(bike,angularSpeed){
  const target=bike.grounded?bike.slope:0;
  const correction=-(bike.angle-target)*5-angularSpeed*1.5;
  return Math.abs(correction)>.2?Math.sign(correction):0;
}
