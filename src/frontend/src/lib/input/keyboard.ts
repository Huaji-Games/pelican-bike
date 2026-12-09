import type { InputAction, Role } from '@pelicant/shared';

export function resolveRoleKey(role: Role | '', code: string, key: string): InputAction | undefined {
  if (role === 'feet' || role === 'beak') {
    return code === 'Space' || key === ' ' ? (role === 'feet' ? 'pedal' : 'jump') : undefined;
  }
  if (role !== 'body') return undefined;
  const codes: Record<string, InputAction> = {
    KeyA: 'leanLeft', KeyD: 'leanRight', ArrowLeft: 'leanLeft', ArrowRight: 'leanRight',
  };
  const keys: Record<string, InputAction> = {
    a: 'leanLeft', d: 'leanRight', arrowleft: 'leanLeft', arrowright: 'leanRight',
  };
  return codes[code] ?? keys[key.toLowerCase()];
}
