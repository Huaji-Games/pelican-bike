export interface PhysicsConfig {
  wheelRadius: number;
  wheelBase: number;
  chassisWidth: number;
  chassisHeight: number;
  wheelOffsetY: number;
  accel: number;
  driveResponseAccel: number;
  groundLeanAccel: number;
  /** How fast the body player can move the centre of gravity, in lean units per
   *  second. Lean is a continuous posture (-1 fully back .. +1 fully forward)
   *  that holds where it is when the keys are released, so this is a slew rate,
   *  not a spring. */
  leanSlewRate: number;
  /** Lean units per second of gravity pull at the reference grade. The actual
   *  pull is scaled by (grade / referenceGrade) ^ leanSlopeCurve, so a gentle
   *  rise barely nudges the posture while a steep one shoves it hard. */
  leanSlopeDrift: number;
  /** Reference grade in radians at which the drift reaches leanSlopeDrift.
   *  Set to the steepest grade the course contains (about 36 degrees). */
  leanSlopeReference: number;
  /** >1 makes the grade response super-linear: small hills stay gentle, steep
   *  hills dominate. 1 is a straight proportional response. */
  leanSlopeCurve: number;
  /** Extra pitch authority per radian of grade, scaled by how far the posture is
   *  leaned. Leaning back on a climb and forward on a descent both add torque in
   *  the direction the grade already wants to tip the bike, so climbs punish a
   *  backward posture with a backflip and descents punish a forward posture with
   *  a front flip. Flat ground multiplies this by zero. */
  leanSlopeTip: number;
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
   *  step. Lean forward to carry momentum forward, lean back to push back. */
  jumpLeanSpeed: number;
  /** How much of the launch height a full lean costs. Upright (lean 0) keeps
   *  the whole hop; leaning either way trades height for reach. This is what
   *  separates a tall obstacle (cleared by standing tall) from a long one
   *  (cleared only by throwing the weight forward). */
  jumpLeanHeightLoss: number;
  maxSpeed: number;
  downhillAccel: number;
  downhillMaxSpeed: number;
  /** How hard the bike coasts down, in px/s². Releasing the pedal lets the
   *  grade take over: a descent keeps rolling, a climb stalls and slides back. */
  coastDrag: number;
  /** Fastest the bike may slide backwards down a hill. Without this cap gravity
   *  feeds its own slide and the bike accelerates off the map backwards. */
  rollbackMaxSpeed: number;
  jumpVelocity: number;
  jumpCooldownMs: number;
  beakReach: number;
  crashAngle: number;
  crashDelayMs: number;
  /** How long the bike may sit with neither wheel on the ground and no forward
   *  motion before it counts as stranded. The chassis is a rigid box, so it can
   *  come to rest on top of a solid obstacle too tall to roll off, with both
   *  wheels hanging in the air; nothing in the controls can free it. */
  /** Blast impulse from a clipped bomb: horizontal kick and upward lift, in
   *  px per physics step. Big enough that the throw reads as a real explosion. */
  bombBlastSpeed: number;
  bombBlastLift: number;
  /** How long the explosion flight lasts before the bike is declared dead and
   *  snaps back. During this window normal crash checks are suspended. */
  bombBlastMs: number;
  /** How long the wreck is frozen on screen before the bike respawns at the
   *  checkpoint. Long enough to read what killed you, short enough not to drag. */
  deathHoldMs: number;
  strandedMs: number;
  strandingSpeed: number;
  killY: number;
  chaseSpeed: number;
  chaseMaxSpeed: number;
  chaseStartGap: number;
  /** How much a course's difficulty (1..6) speeds the pursuer up. A harder
   *  course is longer and steeper, so a fixed chase speed would either be a
   *  free win on the first course or an instant loss on the last. */
  chaseDifficultyBias: number;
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
  leanSlewRate: 2.4,
  leanSlopeDrift: 1.15,
  leanSlopeReference: .628,
  leanSlopeCurve: 1.8,
  leanSlopeTip: 26,
  airLeanAccel: 12,
  airMaxPitchRate: .012,
  maxAngularSpeed: 2.8,
  jumpLever: 14,
  jumpLeanSpeed: 3.5,
  jumpLeanHeightLoss: .28,
  maxSpeed: 420,
  downhillAccel: 220,
  downhillMaxSpeed: 560,
  // Level ground must bleed off a release in a couple of seconds, but gravity on
  // a real descent (220 * sin) still has to beat it or the bike would brake
  // itself to a stop on every downhill.
  coastDrag: 230,
  rollbackMaxSpeed: 150,
  jumpVelocity: 8,
  jumpCooldownMs: 350,
  beakReach: 70,
  crashAngle: 1.25,
  crashDelayMs: 400,
  bombBlastSpeed: 14,
  bombBlastLift: 9,
  bombBlastMs: 700,
  deathHoldMs: 1000,
  strandedMs: 900,
  strandingSpeed: 40,
  killY: 1000,
  /** Pursuit pace. The bike cruises near 410 and can reach 560 downhill, so this
   *  is deliberately slower — it has to lose ground on a clean run — but fast
   *  enough that a stall or a couple of crashes really costs the team. */
  chaseSpeed: 190,
  chaseMaxSpeed: 330,
  chaseStartGap: 1400,
  chaseDifficultyBias: .085,
};
