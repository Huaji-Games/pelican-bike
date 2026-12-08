export interface PhysicsConfig {
  wheelRadius: number;
  wheelBase: number;
  chassisWidth: number;
  chassisHeight: number;
  wheelOffsetY: number;
  accel: number;
  leanTorque: number;
  selfRightTorque: number;
  maxSpeed: number;
  jumpVelocity: number;
  jumpCooldownMs: number;
  beakReach: number;
  crashAngle: number;
  crashDelayMs: number;
  killY: number;
  chaseSpeed: number;
  chaseStartGap: number;
}

export const PHYSICS: PhysicsConfig = {
  wheelRadius: 24,
  wheelBase: 110,
  chassisWidth: 74,
  chassisHeight: 16,
  wheelOffsetY: 14,
  accel: 260,
  leanTorque: 0.02,
  selfRightTorque: 0.08,
  maxSpeed: 420,
  jumpVelocity: 10,
  jumpCooldownMs: 350,
  beakReach: 70,
  crashAngle: 2.8,
  crashDelayMs: 900,
  killY: 1000,
  chaseSpeed: 200,
  chaseStartGap: 2500,
};
