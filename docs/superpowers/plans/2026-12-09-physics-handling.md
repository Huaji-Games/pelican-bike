# Physics handling implementation plan

> Execute inline using superpowers:executing-plans. User requested improving the physics after reviewing its limitations.

**Goal:** Keep the challenging course while making downhill loss of balance progressive and recoverable.

**Architecture:** Retain server-authoritative Matter.js, the existing three-body bicycle, protocol, map and artwork. Replace forced overspeed resets with progressive torque; use bounded drive correction that preserves collision impulses; judge landing crashes by normal impact and alignment.

**Scope:** No full suspension system, separate bird skeleton, new engine or map reduction. Preserve air controls, support-dependent jumping, input/reconnect safeguards, and the user's chase settings.

- [x] Add tests for preserved collision momentum, sustained controlled descent, and aligned fast landing; demonstrate failures on the original code.
- [x] Update simulation.ts and tune the existing handling parameters. Keep genuinely hard landings, head impacts and overturns dangerous.
- [x] Run targeted tests, the full regression suite, type checks, production build and three-client smoke run. Check full-speed and controlled runs on the actual course.
- [x] Update player-facing warnings and README for the final behavior; package v0.1.12 under Desktop/迭代版本 without changing new/.

Review: abrupt landing/air transitions, collision momentum, near-threshold slopes, rematch state, and risk feedback consistent with physical behavior.
