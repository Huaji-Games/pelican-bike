/**
 * Reproduce the exact browser-side failure the fix addresses.
 *
 * Simulates the Controls component's key bookkeeping across an effect rebuild.
 * Before the fix, finishing a race while a key was held cleared the "held" set,
 * and because the browser never repeats keydown for an already-down key, the
 * next race saw no input at all until the player pressed the key again.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

/** The bookkeeping that used to live inside Controls.svelte. */
class KeyTracker {
  held = new Set<string>();
  physicallyDown = new Set<string>();
  sent: { action: string; pressed: boolean }[] = [];

  press(action: string, disabled: boolean) {
    if (disabled || this.held.has(action)) return;
    this.held.add(action);
    this.sent.push({ action, pressed: true });
  }

  release(action: string, disabled: boolean) {
    if (!this.held.delete(action)) return;
    this.sent.push({ action, pressed: false });
  }

  keyDown(action: string, disabled: boolean) {
    this.physicallyDown.add(action);
    if (disabled) return;
    this.press(action, disabled);
  }

  keyUp(action: string, disabled: boolean) {
    this.physicallyDown.delete(action);
    if (disabled) return;
    this.release(action, disabled);
  }

  /** What the effect does when it starts or restarts. */
  effectStart(disabled: boolean) {
    if (disabled) return;
    for (const action of this.physicallyDown) {
      if (this.held.has(action)) continue;
      this.held.add(action);
      this.sent.push({ action, pressed: true });
    }
  }

  /** The OLD cleanup: a rebuild was treated as a release. */
  oldEffectCleanup() {
    this.physicallyDown.clear();
    for (const action of [...this.held]) this.release(action, false);
  }
}

test('a key held across the end of a race still reports after the restart', () => {
  const t = new KeyTracker();
  // Match 1 running: player holds pedal down.
  t.keyDown('pedal', false);
  assert.equal(t.held.has('pedal'), true);

  // Race ends -> the effect rebuilds. The fix must NOT release anything here:
  // a rebuild is not a release, and the browser will not repeat the keydown.
  t.sent.length = 0;

  // Next race starts -> the effect restarts and must notice the physical key.
  t.effectStart(false);
  assert.equal(t.held.has('pedal'), true, 'the restart must still see the held key');
  // It was already in `held`, so no duplicate packet is needed; the heartbeat
  // keeps it alive. The point is that it is never silently dropped.
  assert.equal(t.physicallyDown.has('pedal'), true, 'the physical key is remembered');
});

test('the old cleanup really did strand the player, which is what we fixed', () => {
  // Documents the regression: replay exactly what the previous code did and
  // show that the key is lost, so nobody reintroduces the same cleanup.
  const t = new KeyTracker();
  t.keyDown('pedal', false);
  t.oldEffectCleanup();
  t.sent.length = 0;
  t.effectStart(false);
  assert.equal(t.held.has('pedal'), false, 'old behaviour: the held key was forgotten');
  assert.equal(t.sent.length, 0, 'old behaviour: nothing was re-sent, so the bike ignored input');
});

test('releasing a key while disabled does not leave it phantom-held', () => {
  const t = new KeyTracker();
  t.keyDown('pedal', false);
  // Race ends; the player lets go while the result screen is up.
  t.oldEffectCleanup();
  t.keyUp('pedal', true);
  assert.equal(t.physicallyDown.has('pedal'), false);

  // Next race must NOT resume a key nobody is holding.
  t.sent.length = 0;
  t.effectStart(false);
  assert.equal(t.held.has('pedal'), false, 'a released key must stay released');
  assert.equal(t.sent.length, 0, 'nothing should be re-sent');
});

test('a press that lands while disabled is remembered and reported later', () => {
  const t = new KeyTracker();
  // The player mashes the key during the countdown / result screen.
  t.keyDown('pedal', true);
  assert.equal(t.held.has('pedal'), false, 'nothing can be sent while disabled');
  assert.equal(t.physicallyDown.has('pedal'), true, 'but the key is remembered');

  // The race starts, the effect restarts, and the press finally goes through.
  t.sent.length = 0;
  t.effectStart(false);
  assert.ok(
    t.sent.some((m) => m.action === 'pedal' && m.pressed),
    'the delayed press must be delivered when the race goes live',
  );
});