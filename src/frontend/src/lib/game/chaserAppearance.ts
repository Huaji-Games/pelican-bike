import { forestBlend } from './biome';
export function chaserAppearance(progress: number) {
  const wolf = forestBlend(progress);
  return { wave: 1 - wolf, wolf, label: progress < .5 ? '海啸' : '凶狼' };
}
