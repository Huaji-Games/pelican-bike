export interface PhysicsConfig {
  wheelRadius: number;
  wheelBase: number;
  chassisWidth: number;
  chassisHeight: number;
  wheelOffsetY: number;
  accel: number;
  driveResponseAccel: number;
  groundLeanAccel: number;
  /** Pitch authority while airborne, in the same units as groundLeanAccel. */
  airLeanAccel: number;
  /** Hard cap on the chassis pitch rate while airborne, in radians per physics
   *  step. The launch impulse gives a natural nose-up flick that stays far under
   *  this cap, but a lean held for the whole ~0.9 s flight would otherwise spin
   *  up to maxAngularSpeed and roll the bike into a front/back flip. */
  airMaxPitchRate: number;
  maxAngularSpeed: number;
  jumpLever: number;
  /** Extra horizontal launch speed at full body lean, in pixels per physics
   *  step. Lean forward to carry momentum forward, lean back to push back. The
   *  vertical impulse is untouched, so hop height and air time never change. */
  jumpLeanSpeed: number;
  maxSpeed: number;
  downhillAccel: number;
  downhillMaxSpeed: number;
  jumpVelocity: number;
  jumpCooldownMs: number;
  beakReach: number;
  crashAngle: number;
  crashDelayMs: number;
  killY: number;
  chaseSpeed: number;
  chaseMaxSpeed: number;
  chaseStartGap: number;
}

export const PHYSICS: PhysicsConfig = {
  wheelRadius: 24,
  wheelBase: 110,
  chassisWidth: 74,
  chassisHeight: 16,
  wheelOffsetY: 14,
  accel: 260,
  driveResponseAccel: 720,
  groundLeanAccel: 18,
  airLeanAccel: 12,
  airMaxPitchRate: .012,
  maxAngularSpeed: 2.8,
  jumpLever: 14,
  jumpLeanSpeed: 3.5,
  maxSpeed: 420,
  downhillAccel: 220,
  downhillMaxSpeed: 560,
  jumpVelocity: 8,
  jumpCooldownMs: 350,
  beakReach: 70,
  crashAngle: 1.25,
  crashDelayMs: 400,
  killY: 1000,
  chaseSpeed: 275,
  chaseMaxSpeed: 375,
  chaseStartGap: 1000,
};
