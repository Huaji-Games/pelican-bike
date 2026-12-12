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
  /** Upward speed at take-off. Matter.js measures velocity per physics step, not
   *  per second, so this is not a px/s figure and must be retuned by measuring a
   *  real hop rather than by arithmetic. At 9.2 the upright hop clears ~140 px
   *  and hangs for about a second — measured, not guessed (scripts/tmp-jump is the
   *  harness). The tallest barrier is 90 px, so on the flat a hop clears it with
   *  room to spare; on a climb the road itself lifts the rider, which is why
   *  launch room is checked per obstacle in scripts/map-fairness.mjs. */
  jumpVelocity: number;
  jumpCooldownMs: number;
  /** How far the bike must travel to count as "getting somewhere". A stall is
   *  judged by this distance, not by wheel contact: hopping in place at the foot
   *  of a rock still gets nowhere, and it must count too. */
  pinTravel: number;
  /** How long a rider may stall while pedalling before being shoved back. */
  pinHoldMs: number;
  /** Lockout after that bump, so a held pedal cannot rattle the bike. */
  pinCooldownMs: number;
  /** How far back the bike is set down after being pinned, in pixels. Enough to
   *  build real speed again, small enough to read as a shove off the rock. */
  pinBackoff: number;
  beakReach: number;
  crashAngle: number;
  crashDelayMs: number;
  /** Blast impulse from a clipped bomb: horizontal kick and upward lift, in
   *  px per physics step. Big enough that the throw reads as a real explosion. */
  bombBlastSpeed: number;
  bombBlastLift: number;
  /** Angular velocity given to the whole rig by a blast, in radians per physics
   *  step. A bomb should send the pelican cartwheeling, not just shove it.
   *  Positive tumbles nose-down, the direction of travel. */
  bombBlastSpin: number;
  /** How long the explosion flight lasts before the bike is declared dead and
   *  snaps back. During this window normal crash checks are suspended. */
  bombBlastMs: number;
  /** How long the wreck is frozen on screen before the bike respawns. Long
   *  enough to read what killed you, short enough not to drag. */
  deathHoldMs: number;
  /** How far back up the course the bike reappears after a death. Every death
   *  costs the same slice of progress, which is fairer than sparse checkpoints
   *  that could skip whole sections of a course. */
  respawnBackoff: number;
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
  accel: 320,
  driveResponseAccel: 900,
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
  // The feet player is purely an accelerator now: the cap exists only to keep
  // the physics stable, not to throttle the fun. Downhill can go faster still.
  maxSpeed: 640,
  downhillAccel: 320,
  downhillMaxSpeed: 860,
  // Level ground must bleed off a release quickly now that the top speed is
  // high, so the drag is much stronger than the grade. Downhill the drag fades
  // out as the slope steepens (see applyDrive), otherwise a coasting bike would
  // brake itself to a stop on every descent instead of picking up speed.
  coastDrag: 380,
  rollbackMaxSpeed: 150,
  jumpVelocity: 9.2,
  jumpCooldownMs: 350,
  pinTravel: 14,
  pinHoldMs: 700,
  pinCooldownMs: 500,
  pinBackoff: 190,
  beakReach: 70,
  crashAngle: 1.25,
  crashDelayMs: 400,
  bombBlastSpeed: 30,
  bombBlastLift: 14,
  bombBlastSpin: .5,
  bombBlastMs: 850,
  deathHoldMs: 1000,
  respawnBackoff: 600,
  killY: 1000,
  /** Pursuit pace. The bike cruises near 410 and can reach 560 downhill, so this
   *  is deliberately slower — it has to lose ground on a clean run — but fast
   *  enough that a stall or a couple of crashes really costs the team. */
  chaseSpeed: 190,
  chaseMaxSpeed: 330,
  chaseStartGap: 1400,
  /** Difficulty scaling, kept gentle on purpose. At .085 the last two courses
   *  were lost by a rider who crashed twice, and even a clean line had only a
   *  few seconds to spare: the wolf covered the run faster than a competent
   *  player could. The course is the challenge — the wolf is the clock that
   *  stops you standing still, not a second opponent. At .02 the wolf needs
   *  98.6s on the first course and 89.6s on the last. */
  chaseDifficultyBias: .02,
};
