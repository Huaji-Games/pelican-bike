export interface PhysicsConfig {
  wheelRadius: number;
  wheelBase: number;
  chassisWidth: number;
  chassisHeight: number;
  wheelOffsetY: number;
  accel: number;
  driveResponseAccel: number;
  groundLeanAccel: number;
  maxAngularSpeed: number;
  jumpLever: number;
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
  maxAngularSpeed: 2.8,
  jumpLever: 14,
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
