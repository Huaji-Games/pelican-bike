import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import type { InputAction, Role } from '@pelicant/shared';

interface ControlsProps {
  role: Role | '';
  canJump: boolean;
  onAction: (action: InputAction, pressed: boolean) => void;
}

export default function Controls({ role, canJump, onAction }: ControlsProps) {
  const held = useRef<Set<InputAction>>(new Set());
  const [heldView, setHeldView] = useState<ReadonlySet<InputAction>>(new Set());

  const sync = useCallback(() => {
    setHeldView(new Set(held.current));
  }, []);

  const press = useCallback(
    (action: InputAction) => {
      if (held.current.has(action)) return;
      held.current.add(action);
      onAction(action, true);
      sync();
    },
    [onAction, sync],
  );

  const release = useCallback(
    (action: InputAction) => {
      if (!held.current.delete(action)) return;
      onAction(action, false);
      sync();
    },
    [onAction, sync],
  );

  const releaseAll = useCallback(() => {
    for (const action of Array.from(held.current)) release(action);
  }, [release]);

  useEffect(() => {
    const map: Record<string, InputAction> = {};
    if (role === 'feet') map['Space'] = 'pedal';
    if (role === 'beak') map['Space'] = 'jump';
    if (role === 'body') {
      map['KeyA'] = 'leanLeft';
      map['KeyD'] = 'leanRight';
      map['ArrowLeft'] = 'leanLeft';
      map['ArrowRight'] = 'leanRight';
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const action = map[event.code];
      if (!action) return;
      event.preventDefault();
      if (event.repeat) return;
      press(action);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const action = map[event.code];
      if (!action) return;
      event.preventDefault();
      release(action);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', releaseAll);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', releaseAll);
      releaseAll();
    };
  }, [role, press, release, releaseAll]);

  // Re-send held state so the server's stale-input timeout never fires while a
  // key is genuinely held down.
  useEffect(() => {
    const id = window.setInterval(() => {
      for (const action of held.current) {
        if (action === 'pedal' || action === 'leanLeft' || action === 'leanRight') {
          onAction(action, true);
        }
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [onAction]);

  const bind = (action: InputAction) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      press(action);
    },
    onPointerUp: () => release(action),
    onPointerCancel: () => release(action),
    onLostPointerCapture: () => release(action),
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  });

  return (
    <div className="controls">
      {role === 'feet' && (
        <button
          className={`control-btn${heldView.has('pedal') ? ' held' : ''}`}
          {...bind('pedal')}
        >
          踩踏
          <small>按住加速</small>
        </button>
      )}

      {role === 'body' && (
        <>
          <button
            className={`control-btn${heldView.has('leanLeft') ? ' held' : ''}`}
            {...bind('leanLeft')}
          >
            后仰
            <small>A / ←</small>
          </button>
          <button
            className={`control-btn${heldView.has('leanRight') ? ' held' : ''}`}
            {...bind('leanRight')}
          >
            前倾
            <small>D / →</small>
          </button>
        </>
      )}

      {role === 'beak' && (
        <button
          className={`control-btn${heldView.has('jump') ? ' held' : ''}`}
          disabled={!canJump}
          {...bind('jump')}
        >
          戳地跳
          <small>{canJump ? 'Space' : '冷却中'}</small>
        </button>
      )}

      {!role && <span className="subtle">未分配角色</span>}
    </div>
  );
}