import Matter from 'matter-js';
import { hazardPhase, placeObstacle, placeObstacles, type Obstacle } from '@pelicant/shared';
import type { CrashReason, GameMap, GameSnapshot, JumpStatus, RoomPhase } from '@pelicant/shared';
import { PHYSICS, type PhysicsConfig } from './config';

const { Engine, Bodies, Body, Composite, Constraint, Query } = Matter;

export interface SimInput {
  pedal: boolean;
  lean: number;
  jump: boolean;
}

export type MatchOutcome = { result: 'win' | 'lose'; reason: string };

/**
 * How much clear road a respawn needs behind it to accelerate again. At the
 * bike's climb acceleration this is enough to reach jumping speed before the
 * next cliff, which is the whole point of a respawn that is not a death loop.
 */
const RESPAWN_RUNUP = 300;
/** Road kept clear in front of a respawn, so the rider is never parked on a lip. */
const RESPAWN_AHEAD = 90;
/** Margin around obstacle footprints at a respawn point. */
const RESPAWN_OBSTACLE_CLEAR = 40;
/** Clear road a respawn wants ahead of it, so the next barrier can be hopped
 *  rather than bumped into from a standstill. Has to cover a real run-up: a
 *  barrier 300px out is a wall, not a hop, when the bike starts from rest. */
const RESPAWN_SHOT = 420;
/** How far ahead a respawn looks for a cliff it must be able to jump. */
const RESPAWN_SIGHT = 620;
/** How early a rider commits to the hop, i.e. road the lip does not get to count. */
const RESPAWN_JUMP_LEAD = 80;
/** Flat-ground hop distance per px/s of takeoff speed, measured on the sim. */
const HOP_REACH = 1.08;
/** Air the hop must have beyond the far lip, px: enough to clear the wall face. */
const HOP_LANDING_MARGIN = 120;
/** Measured flat-ground acceleration from rest, px/s^2. */
const STANDSTILL_ACCEL = 312;

interface Vec {
  x: number;
  y: number;
}

/**
 * Server-authoritative bike powered by Matter.js.
 *
 * The frame and both wheels are real rigid bodies joined by zero-length axle
 * constraints. Terrain segments become static rectangles. Inputs apply forces;
 * the beak uses a pose-dependent support ray and an off-centre physical impulse.
 */
export class Simulation {
  private readonly engine: Matter.Engine;
  private readonly chassis: Matter.Body;
  private readonly rear: Matter.Body;
  private readonly front: Matter.Body;
  /** Static bodies a wheel can rest on: road segments plus every *solid*
   *  obstacle. Sensors stay out of it, so a spike bed or a wave is never read as
   *  ground. */
  private readonly groundBodies: Matter.Body[] = [];
  private readonly hazards: {body:Matter.Body; obstacle:Obstacle; touching:boolean}[] = [];
  /** Spike beds and bombs: contact is resolved immediately rather than per tick. */
  private readonly killers: {body:Matter.Body; obstacle:Obstacle}[] = [];
  private hazardHits = 0;
  private hazardImpact: 'tide' | 'thorns' | null = null;
  private hazardUntil = 0;
  private readonly map: GameMap;
  private readonly config: PhysicsConfig;

  private elapsed = 0;
  private lastCrashReason: CrashReason | null = null;
  private chaseX: number;
  private furthestProgress = 0;
  private crashCount = 0;
  /** Where the bike was when it died; respawn rolls back a fixed distance. */
  private deathX = 0;
  private jumpCooldownMs = 0;
  private jumpCount = 0;
  private tippedForMs = 0;
  private resetGuardMs = 0;
  /** How long the rider has been going nowhere while asking to pedal. */
  private pinMs = 0;
  /** The x this stall is measured from; set when the bike makes real progress. */
  private pinX = 0;
  /** Lockout after a shove, so a held pedal cannot rattle the bike. */
  private shoveCooldownMs = 0;
  /** Time left of the frozen "you died" beat before the respawn. */
  private holdMs = 0;
  /** Time left of an explosion flight. While this runs the bike is airborne and
   *  the normal death checks are suspended, so the blast is actually visible. */
  private blastMs = 0;
  /** True while a bomb's launch window is running, so the same bomb cannot fire
   *  again on the way through. */
  private detached = false;
  private driveSpeed = 0;
  private bodyLean = 0;
  private outcome: MatchOutcome | null = null;
  /** Pursuer pace for this course, derived once from the map difficulty. */
  private readonly chaseBase: number;
  private readonly chasePeak: number;

  constructor(map: GameMap, config: PhysicsConfig = PHYSICS) {
    this.map = map;
    this.config = config;
    // A harder course is longer and steeper. Scaling the pursuit with difficulty
    // stops the first course from being a free win and the last from being an
    // instant loss with the same fixed chase speed.
    const difficulty = (map as GameMap & { difficulty?: number }).difficulty ?? 1;
    const scale = 1 + (difficulty - 1) * config.chaseDifficultyBias;
    this.chaseBase = config.chaseSpeed * scale;
    this.chasePeak = config.chaseMaxSpeed * scale;
    this.engine = Engine.create();
    this.engine.gravity.y = 1;

    const ground = this.groundAt(map.spawn.x) ?? map.spawn.y;
    const startX = map.spawn.x;
    const startY = ground - config.wheelRadius - config.wheelOffsetY;
    const group = Body.nextGroup(true);
    const filter = { group };

    this.chassis = Bodies.rectangle(startX, startY, config.chassisWidth, config.chassisHeight, {
      collisionFilter: filter,
      density: 0.002,
      friction: 0.4,
      frictionAir: 0.001,
      label: 'chassis',
    });
    this.rear = this.makeWheel(startX - config.wheelBase / 2, startY + config.wheelOffsetY, filter);
    this.front = this.makeWheel(startX + config.wheelBase / 2, startY + config.wheelOffsetY, filter);
    this.pinX = startX;

    const axle = (offsetX: number, wheel: Matter.Body): Matter.Constraint =>
      Constraint.create({
        bodyA: this.chassis,
        pointA: { x: offsetX, y: config.wheelOffsetY },
        bodyB: wheel,
        length: 0,
        stiffness: 1,
        damping: 0.1,
      });

    const world: Matter.Body[] = [this.chassis, this.rear, this.front];
    world.push(...this.buildTerrain());
    Composite.add(this.engine.world, world);
    Composite.add(this.engine.world, [
      axle(-config.wheelBase / 2, this.rear),
      axle(config.wheelBase / 2, this.front),
    ]);

    this.deathX = startX;
    this.chaseX = startX - config.chaseStartGap;
  }

  step(input: SimInput, dt: number): void {
    if (this.outcome) return;
    const ms = dt * 1000;
    this.elapsed += dt;
    this.jumpCooldownMs = Math.max(0, this.jumpCooldownMs - ms);
    this.resetGuardMs = Math.max(0, this.resetGuardMs - ms);
    // The wreck is held still on screen for a moment, then the bike snaps back
    // to the checkpoint. Doing the teleport instantly made every death look like
    // the bike simply vanished, so the players never saw what killed them.
    if (this.holdMs > 0) {
      this.holdMs = Math.max(0, this.holdMs - ms);
      if (this.holdMs === 0) this.respawn();
    }

    const grounded = this.isGrounded();
    const angle = normalizeAngle(this.chassis.angle);

    // An explosion flight: the bike is thrown through the air. This is NOT a
    // death — a bomb only costs distance and control, not a respawn. The normal
    // driving and crash checks are suspended for the flight, then everything
    // returns to normal wherever the bike lands.
    if (this.blastMs > 0) {
      this.blastMs = Math.max(0, this.blastMs - ms);
      this.updateBodyLean(input.lean, false, dt);
      Engine.update(this.engine, ms);
      // The blast only hands the rig a spin once, in detonate(). From then on
      // the wheel axles and air drag bleed it off naturally, so the tumble slows
      // down the way a real thrown object would. Nothing is re-applied here: the
      // flight simply runs until the timer expires.
      if (this.blastMs === 0) this.detached = false;
      return;
    }

    this.updateBodyLean(input.lean, grounded, dt);
    if (this.resetGuardMs === 0) {
      this.applyDrive(input.pedal, dt);
      // Apply a bounded torque, never a horizontal midair velocity correction.
      const inertia = this.assemblyInertia();
      // Forward speed adds no artificial pitch or reset penalty. Only player
      // controls and the rigid-body contacts determine the bike's posture.
      const angularAccel = this.bodyLean * (grounded ? this.config.groundLeanAccel : this.config.airLeanAccel);
      // The posture is the centre of gravity, so on a grade a displaced COG tips
      // the bike the way it is displaced: lean forward on a descent and it rolls
      // over the front wheel, lean back on a climb and it goes over backwards.
      // The grade magnitude scales the effect, so flat ground (zero grade) keeps
      // the same posture perfectly safe and the same input punishes you exactly
      // when the slope is already working against you.
      const gradeTip = grounded
        ? this.bodyLean * Math.abs(this.supportAngle()) * this.config.leanSlopeTip
        : 0;
      const recovery = grounded ? -normalizeAngle(angle - this.supportAngle()) * 3 : 0;
      this.chassis.torque += inertia * (angularAccel + gradeTip + recovery - this.chassis.angularVelocity * 60 * (grounded ? 2.5 : 1.1)) / 1e6;
      if (input.jump && this.jumpStatus() === 'ready') this.tryBeakJump(dt);
    }

    Engine.update(this.engine, ms);
    this.holdSpeedCap();
    this.updatePinRecovery(input, ms);
    this.updateHazards();
    // A blast that started this tick already set its own spin, so leave it
    // alone: the airborne cap exists to stop a held lean from flipping the
    // bike, and would otherwise erase the explosion on its very first frame.
    if (this.blastMs === 0) {
      // The airborne cap only bites when a lean is held through the whole flight.
      // It keeps the arc readable instead of letting the pitch run into a flip,
      // while a normal lean-and-release still trims the landing angle.
      const pitchCap = this.isGrounded() ? this.config.maxAngularSpeed / 60 : this.config.airMaxPitchRate;
      Body.setAngularVelocity(
        this.chassis,
        clamp(this.chassis.angularVelocity, -pitchCap, pitchCap),
      );
    }

    this.furthestProgress = Math.max(this.furthestProgress, this.progress());

    if (grounded && Math.abs(normalizeAngle(this.chassis.angle-this.supportAngle())) > this.config.crashAngle) {
      this.tippedForMs += ms;
    } else {
      this.tippedForMs = 0;
    }
    if (
      this.resetGuardMs === 0 &&
      (this.tippedForMs > this.config.crashDelayMs || this.chassis.position.y > this.config.killY)
    ) {
      this.crash(this.chassis.position.y > this.config.killY ? 'fall' : 'overturn');
    }

    const headX=this.chassis.position.x+Math.cos(this.chassis.angle)*34+Math.sin(this.chassis.angle)*66;
    const headY=this.chassis.position.y+Math.sin(this.chassis.angle)*34-Math.cos(this.chassis.angle)*66;
    const headGround=this.groundAt(headX);
    if(this.resetGuardMs===0 && headGround!==null && headY+12>headGround && Math.abs(normalizeAngle(this.chassis.angle-this.supportAngle()))>.7) this.crash('head_impact');

    const chaseSpeed = this.chaseBase + (this.chasePeak - this.chaseBase) * this.furthestProgress;
    this.chaseX += chaseSpeed * dt;
    if (this.chassis.position.x >= this.map.finishX) {
      this.outcome = { result: 'win', reason: 'finish' };
    } else if (this.chaseX >= this.chassis.position.x) {
      this.outcome = { result: 'lose', reason: 'chase' };
    }
  }

  snapshot(matchId: string, tick: number, phase: RoomPhase): GameSnapshot {
    const angle = normalizeAngle(this.chassis.angle);
    const jumpStatus = this.jumpStatus();
    return {
      matchId,
      tick,
      serverTime: Date.now(),
      bike: {
        x: this.chassis.position.x,
        y: this.chassis.position.y,
        angle,
        frontWheel: {
          x: this.front.position.x,
          y: this.front.position.y,
          angle: this.front.angle,
        },
        rearWheel: {
          x: this.rear.position.x,
          y: this.rear.position.y,
          angle: this.rear.angle,
        },
        lean: this.bodyLean,
        grounded: this.isGrounded(),
        jumpEfficiency: jumpStatus === 'ready' ? this.jumpEfficiency() : 0,
        speed: this.speed(),
        canJump: jumpStatus === 'ready',
        jumpStatus,
        jumpCooldownMs: Math.ceil(this.jumpCooldownMs),
        jumpCount: this.jumpCount,
        slope: this.supportAngle(),
        descentRisk: this.supportAngle() > .28 ? 'caution' : 'safe',
        lastCrashReason: this.lastCrashReason,
        deathHoldMs: Math.ceil(this.holdMs),
        blasted: this.blastMs > 0,
        hazardHits: this.hazardHits,
        hazardImpact: this.elapsed*1000 < this.hazardUntil ? this.hazardImpact : null,
      },
      chaseX: this.chaseX,
      progress: this.progress(),
      crashCount: this.crashCount,
      elapsedMs: Math.round(this.elapsed * 1000),
      phase,
    };
  }

  getOutcome(): MatchOutcome | null {
    return this.outcome;
  }

  getElapsedMs(): number {
    return Math.round(this.elapsed * 1000);
  }

  getCrashCount(): number {
    return this.crashCount;
  }

  getFurthestProgress(): number { return this.furthestProgress; }

  progress(): number {
    const span = this.map.finishX - this.map.spawn.x;
    if (span <= 0) return 1;
    return clamp((this.chassis.position.x - this.map.spawn.x) / span, 0, 1);
  }

  dispose(): void {
    Composite.clear(this.engine.world, false);
    Engine.clear(this.engine);
  }

  private makeWheel(x: number, y: number, filter: { group: number }): Matter.Body {
    return Bodies.circle(x, y, this.config.wheelRadius, {
      collisionFilter: filter,
      density: 0.001,
      friction: 1,
      frictionStatic: 2,
      frictionAir: 0.001,
      label: 'wheel',
    });
  }

  private buildTerrain(): Matter.Body[] {
    const bodies: Matter.Body[] = [];
    for (const seg of this.map.terrain) {
      const dx = seg.to.x - seg.from.x;
      const dy = seg.to.y - seg.from.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const angle = Math.atan2(dy, dx);
      const nx = -dy / len;
      const ny = dx / len;
      const thickness = 40;
      bodies.push(
        Bodies.rectangle(
          (seg.from.x + seg.to.x) / 2 + (nx * thickness) / 2,
          (seg.from.y + seg.to.y) / 2 + (ny * thickness) / 2,
          len,
          thickness,
          { isStatic: true, angle, friction: 1, frictionStatic: 2, label: 'ground' },
        ),
      );
      this.groundBodies.push(bodies[bodies.length - 1]!);
    }
    for (const placed of placeObstacles(this.map.terrain, this.map.obstacles)) {
      // `placed` gives the base of the obstacle sitting on the road, plus the
      // road's angle. The body has to rise `height` above that base and then
      // sink 80px below it, so a crest can never undercut the obstacle.
      //
      // Getting this sign wrong was what made every obstacle intangible: the box
      // started at the road and extended *downwards*, so it sat entirely under
      // the surface and the bike drove straight over the top of it.
      const { obstacle: o, x, y, angle, width, height } = placed;
      const rise = height; // above the road
      const sink = 80;     // below the road, so a crest cannot undercut it
      const depth = rise + sink;
      // Unit vector pointing up out of the road surface.
      const upX = -Math.sin(angle);
      const upY = -Math.cos(angle);
      // Body centre is halfway between the top of the obstacle and the buried
      // base: the box spans from `height` above the road to `sink` below it, so
      // its centre sits (rise - sink) / 2 above the road level.
      const centreOffset = (rise - sink) / 2;
      const cx = x + upX * centreOffset;
      const cy = y + upY * centreOffset;
      const body = Bodies.rectangle(cx, cy, width, depth, {
        isStatic: true,
        angle,
        friction: 0.8,
        label: o.type,
        // Spikes and bombs kill on contact, so they are sensors: a solid body
        // would let the wheels ride up over them and survive instead of dying.
        isSensor: o.type === 'spikes' || o.type === 'bomb' || o.type === 'tide' || o.type === 'thorns',
      });
      bodies.push(body);
      // A solid obstacle counts as ground. Landing on top of one used to leave
      // the bike permanently stuck: the drive only engages when a wheel is on
      // "the ground", and the ground probe ignored obstacles, so a bike resting
      // on a reef could hop in place forever but never drive off it.
      if (!body.isSensor) this.groundBodies.push(body);
      if (o.type === 'tide' || o.type === 'thorns') this.hazards.push({ body, obstacle: o, touching: false });
      if (o.type === 'spikes' || o.type === 'bomb') this.killers.push({ body, obstacle: o });
    }
    return bodies;
  }

  /**
   * Being pinned is judged by distance made good, not by contact.
   *
   * A bike leaning on a rock has no speed, and a bike hopping in place at the
   * foot of one has speed but still gets nowhere — the drive only engages on the
   * ground, and every hop spends its whole flight in the air. Both cases are the
   * same dead end for the rider: no run-up, so the only arc left is a hop on the
   * spot, which a 90 px barrier shrugs off. So the rule watches the meter that
   * matters, "did I get anywhere since the last check", and answers a stall with
   * a shove back down the road. The check spans a whole window rather than a
   * single frame: a hop on the spot drifts forward in the air and back again on
   * landing, and that wobble is bigger than the distance that counts as progress,
   * so a per-frame test keeps seeing movement in something that is going nowhere.
   * Standing still still gets you nowhere: the pursuer keeps closing while the
   * bike rolls back into place.
   */
  private updatePinRecovery(input: SimInput, ms: number): void {
    this.shoveCooldownMs = Math.max(0, this.shoveCooldownMs - ms);
    const reset = this.resetGuardMs > 0 || this.shoveCooldownMs > 0 || this.blastMs > 0 || this.holdMs > 0;
    if (reset || !input.pedal) {
      this.pinMs = 0;
      this.pinX = this.chassis.position.x;
      return;
    }
    this.pinMs += ms;
    if (this.pinMs < this.config.pinHoldMs) return;
    const gained = this.chassis.position.x - this.pinX;
    this.pinMs = 0;
    this.pinX = this.chassis.position.x;
    if (gained > this.config.pinTravel) return;
    this.shoveCooldownMs = this.config.pinCooldownMs;
    this.rollBack(this.config.pinBackoff);
  }

  /**
   * Set the bike back down on the road, `distance` behind where it is now.
   *
   * Used only for a blocked rider: a bike leaning on a rock has no run-up, and
   * without one the only arc left is a hop on the spot, which a 90 px barrier
   * shrugs off. Rolling back a bike length or two gives the jump somewhere to
   * start from. Dead bodies use respawn(), which also clears the hazards.
   */
  private rollBack(distance: number): void {
    const targetX = Math.max(this.map.spawn.x, this.chassis.position.x - distance);
    const x = this.nearestRoadX(targetX);
    const ground = this.groundAt(x);
    if (ground === null) return;
    const y = ground - this.config.wheelRadius - this.config.wheelOffsetY;
    const angle = this.supportAngleAt(x);
    const half = this.config.wheelBase / 2;
    this.driveSpeed = 0;
    this.bodyLean = 0;
    this.tippedForMs = 0;
    this.jumpCooldownMs = 0;
    this.pinMs = 0;
    this.pinX = x;

    Body.setPosition(this.chassis, { x, y });
    Body.setAngle(this.chassis, angle);
    Body.setVelocity(this.chassis, { x: 0, y: 0 });
    Body.setAngularVelocity(this.chassis, 0);
    this.chassis.force.x = this.chassis.force.y = this.chassis.torque = 0;

    for (const [wheel, offset] of [
      [this.rear, -half],
      [this.front, half],
    ] as const) {
      Body.setPosition(wheel, {
        x: x + Math.cos(angle) * offset,
        y: y + Math.sin(angle) * offset + this.config.wheelOffsetY,
      });
      Body.setAngle(wheel, 0);
      Body.setVelocity(wheel, { x: 0, y: 0 });
      Body.setAngularVelocity(wheel, 0);
      wheel.force.x = wheel.force.y = wheel.torque = 0;
    }
  }

  private updateHazards(): void {
    for(const hazard of this.hazards){
      const active=hazardPhase(hazard.obstacle,this.elapsed*1000)==='active';
      const touching=active && Query.collides(hazard.body,[this.chassis,this.rear,this.front]).length>0;
      if(touching && !hazard.touching && this.resetGuardMs===0){
        this.hazardHits++;
        this.hazardImpact=hazard.obstacle.type as 'tide'|'thorns';
        this.hazardUntil=this.elapsed*1000+1100;
        this.driveSpeed*=hazard.obstacle.type==='tide'?.55:.45;
        for(const body of [this.chassis,this.rear,this.front]) Body.setVelocity(body,{x:body.velocity.x*.55,y:body.velocity.y});
        Body.setAngularVelocity(this.chassis,this.chassis.angularVelocity+(hazard.obstacle.type==='tide'?-.018:.022));
      }
      hazard.touching=touching;
    }
    // Spikes and bombs are lethal, but only on actual contact. The check uses
    // the wheel bottom against the obstacle's top edge: the wheel has to be at
    // or below the crest before it counts. The old test allowed a 6px margin
    // *above* the crest, which killed the bike while it was still in the air
    // over the spikes — it looked like dying before touching anything.
    if (this.resetGuardMs > 0) return;
    const wheelBottom = (w: Matter.Body) => w.position.y + this.config.wheelRadius;
    for (const killer of this.killers) {
      // A bomb that already went off must not fire again on the way through.
      if (killer.obstacle.type === 'bomb' && this.detached) continue;
      const bounds = killer.body.bounds;
      // Horizontal reach is the footprint only; no extra wheel radius, which
      // used to trigger while the bike was still approaching.
      const inX = (x: number) => x > bounds.min.x && x < bounds.max.x;
      const low = Math.min(wheelBottom(this.rear), wheelBottom(this.front));
      const touching = low >= bounds.min.y;
      if (!(inX(this.rear.position.x) || inX(this.front.position.x)) || !touching) continue;
      if (killer.obstacle.type === 'bomb') this.detonate(killer.obstacle);
      else this.crash('spikes');
      return;
    }
  }

  /** Blast the whole assembly away from the bomb. A bomb is a setback, not a
   *  death: it costs the team distance and control but never sends them back to
   *  the checkpoint. */
  private detonate(obstacle: Obstacle): void {
    // Use the placed position so the blast centre follows the road on a slope.
    const placed = placeObstacle(this.map.terrain, obstacle);
    const centre = {
      x: placed.x,
      y: placed.y - placed.height / 2,
    };
    const dx = this.chassis.position.x - centre.x;
    const dy = this.chassis.position.y - centre.y;
    const len = Math.hypot(dx, dy) || 1;
    const blast = this.config.bombBlastSpeed;
    // Throw the bike directly away from the blast centre: clipping the near side
    // shoves it forward, clipping the far side knocks it back. Small blasts like
    // this should push along the contact normal, not along the rider's heading.
    // A bike caught exactly on the centre has no direction, so fall back to the
    // way it was travelling rather than leaving it with a straight-up pop.
    const awayX = Math.abs(dx) > 1 ? dx / len : Math.sign(this.chassis.velocity.x) || 1;
    for (const body of [this.chassis, this.rear, this.front]) {
      Body.setVelocity(body, {
        x: body.velocity.x + awayX * blast,
        y: body.velocity.y - this.config.bombBlastLift,
      });
    }
    // Send the rig cartwheeling. The spin follows the throw direction so a bike
    // hit from behind tumbles forwards (nose over the bars) and one caught on the
    // far side tumbles backwards, which reads as a real blast rather than a
    // teleport with a puff of smoke. This is a single impulse: the axles and air
    // drag bleed it off over the flight, so the tumble slows down naturally.
    const spin = this.config.bombBlastSpin * (awayX >= 0 ? 1 : -1);
    Body.setAngularVelocity(this.chassis, this.chassis.angularVelocity + spin);
    for (const wheel of [this.rear, this.front]) {
      Body.setAngularVelocity(wheel, wheel.angularVelocity + spin);
    }
    this.detached = true;
    this.blastMs = this.config.bombBlastMs;
    // A bomb is explicitly not a death. Keep the crash checks off for a moment
    // after the flight so landing upside down from the tumble is not read as an
    // overturned bike - the team has already paid with distance and control.
    this.tippedForMs = 0;
    this.resetGuardMs = this.config.bombBlastMs + this.config.crashDelayMs;
  }

  /**
   * The two ways a bike can be supported, which are not interchangeable.
   *
   * A wheel on something is traction: the drive can push along the road. A frame
   * resting on something is not — the wheels are in the air and pedalling only
   * makes it wriggle. Treating the second as the first would let a rider crawl up
   * and over a solid obstacle by holding the throttle, which turns every wall into
   * a ramp; the way out of a beached bike is the recovery in updatePinRecovery,
   * which sets it back down with a run-up.
   */
  private wheelGrounded(wheel: Matter.Body): boolean {
    const slope=this.supportAngleAt(wheel.position.x);
    const down={x:-Math.sin(slope),y:Math.cos(slope)};
    if(wheel.velocity.x*down.x+wheel.velocity.y*down.y < -1.5) return false;
    const reach=this.config.wheelRadius+5;
    return Query.ray(this.groundBodies,wheel.position,{x:wheel.position.x+down.x*reach,y:wheel.position.y+down.y*reach},2).length>0;
  }
  /**
   * The frame itself is resting on something, which is how a bike straddling a
   * rock ends up: the body sits on the crest with both wheels hanging over the
   * sides. Nothing here drives, but it does mean the bike is not falling, and a
   * rider in that state has to be got out rather than left balanced forever.
   */
  private bodyGrounded(): boolean {
    const slope=this.supportAngle();
    const down={x:-Math.sin(slope),y:Math.cos(slope)};
    if(this.chassis.velocity.x*down.x+this.chassis.velocity.y*down.y < -1.5) return false;
    const reach=this.config.chassisHeight/2+10;
    return Query.ray(this.groundBodies,this.chassis.position,{x:this.chassis.position.x+down.x*reach,y:this.chassis.position.y+down.y*reach},2).length>0;
  }
  private hasTraction(): boolean {return this.wheelGrounded(this.rear)||this.wheelGrounded(this.front);}
  private isGrounded(): boolean {return this.hasTraction()||this.bodyGrounded();}
  private supportAngleAt(x:number):number {
    const seg=this.map.terrain.find(s=>x>=Math.min(s.from.x,s.to.x)&&x<=Math.max(s.from.x,s.to.x));
    return seg?Math.atan2(seg.to.y-seg.from.y,seg.to.x-seg.from.x):0;
  }
  private supportAngle():number {return this.supportAngleAt(this.chassis.position.x);}
  private assemblyVelocity():Vec {
    const mass=this.assemblyMass();
    return [this.chassis,this.rear,this.front].reduce((v,b)=>({x:v.x+b.velocity.x*b.mass/mass,y:v.y+b.velocity.y*b.mass/mass}),{x:0,y:0});
  }

  private assemblyMass(): number { return this.chassis.mass + this.rear.mass + this.front.mass; }

  private assemblyInertia(): number {
    return this.chassis.inertia + [this.rear,this.front].reduce((sum,w) =>
      sum + w.mass * ((w.position.x-this.chassis.position.x)**2 + (w.position.y-this.chassis.position.y)**2), 0);
  }

  /**
   * A hard ceiling on how fast the rig may travel *along the road*.
   *
   * `maxSpeed` and `downhillMaxSpeed` are what the drive aims for, but they only
   * steer `driveSpeed`: gravity is applied to the bodies by the engine every step
   * regardless, so a long descent collects speed nobody asked for. On the woods a
   * bike reached ~1170px/s against a promised 860 and arrived at the next landing
   * faster than any posture could absorb — the crash was baked in several seconds
   * earlier, which is exactly how "I cannot get through this" feels.
   *
   * Only the tangential part is trimmed. The speed of a hop is vertical, and
   * scaling that would shorten jumps that the courses were checked against.
   */
  private holdSpeedCap(): void {
    const slope = this.supportAngle();
    const tangent = { x: Math.cos(slope), y: Math.sin(slope) };
    const v = this.assemblyVelocity();
    const along = v.x * tangent.x + v.y * tangent.y;
    const cap = this.config.downhillMaxSpeed / 60;
    const floor = -this.config.rollbackMaxSpeed / 60;
    const over = clamp(along, floor, cap) - along;
    if (Math.abs(over) < 1e-6) return;
    const shared = over / 3;
    for (const body of [this.chassis, this.rear, this.front]) {
      Body.setVelocity(body, {
        x: body.velocity.x + shared * tangent.x,
        y: body.velocity.y + shared * tangent.y,
      });
    }
    this.driveSpeed = clamp(this.driveSpeed, -this.config.rollbackMaxSpeed, this.config.downhillMaxSpeed);
  }

  private applyDrive(pedal: boolean, dt: number): void {
    // Only a wheel on the ground can push. A frame resting on a rock has nothing
    // to drive with; the recovery below is what gets that bike out.
    const grounded = this.hasTraction();
    const slope=this.supportAngle();
    // Gravity along the road. Positive slope is a descent, so this pulls the
    // bike forward downhill and holds it back uphill.
    const gravity=grounded?this.config.downhillAccel*Math.sin(slope):0;
    if(grounded){
      const cap=slope>.12?this.config.downhillMaxSpeed:this.config.maxSpeed;
      // Coasting is not a fixed brake: release the pedal and the grade decides.
      // A descent keeps rolling (gravity beats the light drag) and a climb
      // stalls, then slides back down the hill the player failed to power up.
      const drag = pedal ? this.config.accel : -this.config.coastDrag;
      // Rolling backwards only happens when a climb actually pushes the bike
      // back. On level ground the bike simply coasts to a stop; letting it go
      // negative there would make it drift backwards for no reason. Gravity
      // still points downhill while sliding, so the reverse speed is capped too
      // or the slope would feed its own slide.
      const backDriven = slope < -.02;
      const floor = backDriven ? -this.config.rollbackMaxSpeed : 0;
      this.driveSpeed=clamp(this.driveSpeed+(drag+gravity)*dt,floor,cap);
    }else if(!pedal) this.driveSpeed=Math.max(-this.config.rollbackMaxSpeed,this.driveSpeed-this.config.coastDrag*dt);
    if (!grounded) return;
    // Bounded feedback preserves a collision impulse instead of replacing the
    // chassis velocity with the requested cruising speed in one physics step.
    const velocity = this.assemblyVelocity();
    const tangent = { x: Math.cos(slope), y: Math.sin(slope) };
    const current = velocity.x * tangent.x + velocity.y * tangent.y;
    const limit = this.config.driveResponseAccel * dt / 60;
    const change = clamp((this.driveSpeed / 60 - current) * (1 - Math.exp(-dt * 14)), -limit, limit);
    for (const body of [this.chassis, this.rear, this.front]) {
      Body.setVelocity(body, {
        x: body.velocity.x + change * tangent.x,
        y: body.velocity.y + change * tangent.y,
      });
    }
    const omega=(current + change) / this.config.wheelRadius;
    Body.setAngularVelocity(this.rear,omega);
    Body.setAngularVelocity(this.front,omega);
  }

  /**
   * Body lean is the pelican's centre of gravity, not a three-state key:
   * -1 is fully back, +1 is fully forward, everything in between is a real
   * posture. The body player slews it with A/D and it holds where it is left,
   * so flat ground keeps whatever the player set. Grade drags it around, which
   * is what makes climbs want to tip backwards and descents forwards.
   */
  private updateBodyLean(input: number, grounded: boolean, dt: number): void {
    const steer = Math.abs(input) > .05 ? Math.sign(input) * this.config.leanSlewRate : 0;
    // Climbing (negative slope) drags the weight back, descending drags it
    // forward, flat ground contributes nothing. The pull is normalised against a
    // reference grade and raised to a power, so a gentle rise only nudges the
    // posture while a steep one shoves it hard. The player can always steer
    // against it, so the grade is a pressure rather than a lock.
    const slope = grounded ? this.supportAngle() : 0;
    const drift = slope === 0 ? 0 : gradeDrift(slope, this.config);
    this.bodyLean = clamp(this.bodyLean + (steer + drift) * dt, -1, 1);
  }

  private beakContact(): { point: Vec; normal: Vec } | null {
    const angle = this.chassis.angle + this.bodyLean * .12;
    const origin = {
      x:this.chassis.position.x + Math.cos(this.chassis.angle)*42 - Math.sin(this.chassis.angle)*8,
      y:this.chassis.position.y + Math.sin(this.chassis.angle)*42 + Math.cos(this.chassis.angle)*8,
    };
    const dir = {x:-Math.sin(angle),y:Math.cos(angle)};
    if (dir.y < .25) return null;
    let nearest: {point:Vec;normal:Vec;distance:number} | null = null;
    for (const seg of this.map.terrain) {
      const edge = {x:seg.to.x-seg.from.x,y:seg.to.y-seg.from.y};
      const cross = dir.x*edge.y-dir.y*edge.x;
      if (Math.abs(cross)<1e-6) continue;
      const offset={x:seg.from.x-origin.x,y:seg.from.y-origin.y};
      const distance=(offset.x*edge.y-offset.y*edge.x)/cross;
      const u=(offset.x*dir.y-offset.y*dir.x)/cross;
      if(distance<0 || distance>this.config.beakReach || u<0 || u>1) continue;
      const len=Math.hypot(edge.x,edge.y);
      const normal={x:edge.y/len,y:-edge.x/len};
      if (!nearest || distance<nearest.distance) nearest={point:{x:origin.x+dir.x*distance,y:origin.y+dir.y*distance},normal,distance};
    }
    return nearest;
  }

  /** How much of the launch the current posture and support allow. */
  private jumpEfficiency(): number {
    const relative = Math.abs(normalizeAngle(this.chassis.angle - this.supportAngle()));
    if (relative > 1.1) return 0;
    return clamp(1 - Math.max(0, relative - Math.PI / 12) / .95, .25, 1);
  }

  /**
   * Jump readiness is a plain cooldown, not a ground-contact check.
   *
   * The old version required a wheel on the ground and a beak contact with the
   * terrain, which meant a bike wedged on top of an obstacle — body resting on
   * it, both wheels hanging — could never jump and was stuck forever. A beak
   * thrust is also believable in the air: the pelican is kicking off whatever is
   * below it, and the cooldown already stops spamming.
   */
  private jumpStatus(): JumpStatus {
    if (this.resetGuardMs > 0) return 'resetting';
    if (this.jumpCooldownMs > 0) return 'cooldown';
    return 'ready';
  }

  private tryBeakJump(dt: number): void {
    const hit = this.beakContact();
    // Off the ground there is no beak contact to push off, so the jump leans on
    // the bike's own heading instead of failing outright.
    const efficiency = hit ? this.jumpEfficiency() : .55;
    // Launch mostly straight up, tilted along the surface when there is one.
    const tilt = hit ? hit.normal.x * .5 : 0;
    const direction = { x: tilt, y: -Math.sqrt(Math.max(0, 1 - tilt * tilt)) };
    // Posture trades height for reach. Upright keeps the full hop, a leaning
    // body costs lift: that is how a tall barrier (stand tall) and a long one
    // (commit forward, accept the flatter arc) ask for opposite answers.
    const lift = 1 - Math.abs(this.bodyLean) * this.config.jumpLeanHeightLoss;
    const magnitude = this.assemblyMass() * this.config.jumpVelocity * 60 * efficiency * lift / (dt * 1e6);
    // Push through the neck so the nose flicks up, exactly as before.
    const lever = this.config.jumpLever;
    const point = {
      x: this.chassis.position.x + Math.cos(this.chassis.angle) * lever,
      y: this.chassis.position.y + Math.sin(this.chassis.angle) * lever,
    };
    Body.applyForce(this.chassis, point, { x: direction.x * magnitude, y: direction.y * magnitude });
    // The body player steers the launch: forward lean carries the pelican
    // forward as well as up, backward lean pushes it back.
    const lateral = this.bodyLean * this.config.jumpLeanSpeed * efficiency;
    if (Math.abs(lateral) > .01) {
      for (const body of [this.chassis, this.rear, this.front]) {
        Body.setVelocity(body, { x: body.velocity.x + lateral, y: body.velocity.y });
      }
    }
    this.jumpCount++;
    this.jumpCooldownMs = this.config.jumpCooldownMs;
  }

  /**
   * The bike died. This does not move it yet: the scene freezes on the wreck so
   * the team can see what killed them, and only after the hold does it snap back
   * to the checkpoint. Dying is not losing; only the pursuer ends a match.
   */
  private crash(reason: NonNullable<Simulation['lastCrashReason']> = 'overturn'): void {
    this.lastCrashReason = reason;
    this.crashCount += 1;
    this.deathX = this.chassis.position.x;
    this.tippedForMs = 0;
    this.holdMs = this.config.deathHoldMs;
    this.resetGuardMs = this.config.deathHoldMs;
    this.jumpCooldownMs = 0;
    this.bodyLean = 0;
    this.hazardUntil = 0;
    for(const hazard of this.hazards) hazard.touching=false;
    this.driveSpeed = 0;
    // Freeze the wreck in place. The hold is judged by the clock, not by the
    // physics, but stopping the bodies keeps the corpse from sliding away while
    // the camera is supposed to be showing it.
    for (const body of [this.chassis, this.rear, this.front]) {
      Body.setVelocity(body, { x: 0, y: 0 });
      Body.setAngularVelocity(body, 0);
    }
  }

  /**
   * Put the bike back on the road after a death.
   *
   * There are no checkpoints any more: the bike reappears a fixed distance back
   * from where it died, on the nearest piece of road. Checkpoints meant a death
   * could silently skip a long stretch of the course, and a fixed rollback keeps
   * every death costing roughly the same amount of progress.
   *
   * The rollback alone is not enough, though. `nearestRoadX` only asks "is there
   * road at this x", so a death just past a cliff put the bike on the last 3px
   * of road before the gap, from a standstill, with the drop right in front of
   * it: the rider spawned, could not build any speed, fell in, died again, and
   * lost the run to a loop they never got to play. The same thing happened when
   * the rollback landed right in front of a wide hazard bed. So the target is a
   * *launch pad* — road behind to accelerate on and road ahead to see — and the
   * search walks back until it finds one.
   */
  private respawn(): void {
    const diedAt = this.deathX;
    const targetX = Math.max(this.map.spawn.x, diedAt - this.config.respawnBackoff);
    const x = this.launchPadX(targetX);
    const ground = this.groundAt(x) ?? this.map.spawn.y;
    const y = ground - this.config.wheelRadius - this.config.wheelOffsetY;
    const half = this.config.wheelBase / 2;
    // A bomb may have gone off during this life; clear it so the next life can
    // be blown up by the same bomb again.
    this.detached = false;
    this.blastMs = 0;

    Body.setPosition(this.chassis, { x, y });
    Body.setAngle(this.chassis, 0);
    Body.setVelocity(this.chassis, { x: 0, y: 0 });
    Body.setAngularVelocity(this.chassis, 0);
    this.chassis.force.x = this.chassis.force.y = this.chassis.torque = 0;

    for (const [wheel, offset] of [
      [this.rear, -half],
      [this.front, half],
    ] as const) {
      Body.setPosition(wheel, { x: x + offset, y: y + this.config.wheelOffsetY });
      Body.setAngle(wheel, 0);
      Body.setVelocity(wheel, { x: 0, y: 0 });
      Body.setAngularVelocity(wheel, 0);
      wheel.force.x = wheel.force.y = wheel.torque = 0;
    }
  }

  private groundAt(x: number): number | null {
    for (const s of this.map.terrain) {
      const lo = Math.min(s.from.x, s.to.x);
      const hi = Math.max(s.from.x, s.to.x);
      if (x < lo || x > hi || s.to.x === s.from.x) continue;
      const t = (x - s.from.x) / (s.to.x - s.from.x);
      return s.from.y + t * (s.to.y - s.from.y);
    }
    return null;
  }

  /**
   * Find a spot behind the rollback target where the bike can start riding
   * again: continuous road under the wheels, room behind to build speed, and
   * nothing parked immediately in front.
   *
   * Walks back in small steps and takes the first spot that qualifies, so the
   * extra distance is the minimum the terrain demands. Falls back to the old
   * behaviour if no such spot exists (a course that is wall to wall hazards), so
   * a respawn never fails.
   */
  private launchPadX(targetX: number): number {
    for (let x = targetX; x >= this.map.spawn.x; x -= 20) {
      if (this.groundAt(x) === null) continue;
      if (!this.hasRoadSpan(x - RESPAWN_RUNUP, x + RESPAWN_AHEAD)) continue;
      if (this.obstacleIn(x - RESPAWN_OBSTACLE_CLEAR, x + RESPAWN_SHOT)) continue;
      if (!this.canReachGapSpeed(x)) continue;
      return x;
    }
    return this.nearestRoadX(targetX);
  }

  /**
   * A wide gap needs speed, and speed needs room. Standing on the respawn point,
   * can the rider still clear the cliff ahead?
   *
   * `RESPAWN_AHEAD` of clear road is enough for a small gap, but a course with a
   * 300px cliff would still hand the rider a lip they cannot clear from a
   * standstill, which is the same death loop in a different disguise: the
   * respawn has to leave enough road to build the jump, not just to stand on.
   */
  private canReachGapSpeed(x: number): boolean {
    const gap = this.gaps().find((g) => g.start >= x && g.start < x + RESPAWN_SIGHT);
    if (!gap) return true;
    // The hop has to be committed a bike length before the lip, so the run-up
    // that counts is the road up to that launch point, not up to the cliff.
    const room = gap.start - x - RESPAWN_JUMP_LEAD;
    if (room <= 0) return false;
    // Speed from rest over that room (v^2 = 2as) has to fly the gap, the lead
    // the rider gives up before the lip, and a fair margin past the far edge.
    const reach = Math.sqrt(2 * STANDSTILL_ACCEL * room) * HOP_REACH;
    const span = gap.end - gap.start + RESPAWN_JUMP_LEAD + HOP_LANDING_MARGIN;
    return reach >= span;
  }

  /** Every stretch of missing road, in course order. */
  private gaps(): Array<{ start: number; end: number }> {
    const segs = this.map.terrain
      .map((s) => ({ lo: Math.min(s.from.x, s.to.x), hi: Math.max(s.from.x, s.to.x) }))
      .sort((a, b) => a.lo - b.lo);
    const gaps: Array<{ start: number; end: number }> = [];
    let cursor = segs.length > 0 ? segs[0].lo : 0;
    for (const seg of segs) {
      if (seg.lo > cursor) gaps.push({ start: cursor, end: seg.lo });
      cursor = Math.max(cursor, seg.hi);
    }
    return gaps;
  }

  /** True when every sample between `from` and `to` lands on solid road. */
  private hasRoadSpan(from: number, to: number): boolean {
    for (let x = from; x <= to; x += 10) {
      if (this.groundAt(x) === null) return false;
    }
    return true;
  }

  /** True when any obstacle footprint comes within `from`..`to`. */
  private obstacleIn(from: number, to: number): boolean {
    return this.map.obstacles.some(
      (o) =>
        o.x - RESPAWN_OBSTACLE_CLEAR < to && o.x + o.width + RESPAWN_OBSTACLE_CLEAR > from,
    );
  }

  /**
   * Nudge x onto the nearest piece of solid road.
   *
   * Respawning rolls back a fixed distance, which can land inside a cliff gap.
   * Walking outward from the target until terrain is found keeps the respawn on
   * something rideable instead of dropping the bike into a hole.
   */
  private nearestRoadX(x: number): number {
    if (this.groundAt(x) !== null) return x;
    for (let step = 10; step <= 400; step += 10) {
      if (this.groundAt(x - step) !== null) return x - step;
      if (this.groundAt(x + step) !== null) return x + step;
    }
    return this.map.spawn.x;
  }

  private speed(): number {
    return Math.hypot(this.chassis.velocity.x, this.chassis.velocity.y) * 60;
  }
}

function normalizeAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Pull on the body posture from a grade, in lean units per second.
 *
 * The magnitude is normalised against a reference grade and raised to a power,
 * so the response is super-linear: gentle rises barely register while the steep
 * descents on the course dominate. Climbing is negative (weight back), so the
 * sign carries the direction and the player steers against it.
 */
export function gradeDrift(slope: number, config: PhysicsConfig): number {
  const ratio = Math.min(1.5, Math.abs(slope) / config.leanSlopeReference);
  return Math.sign(slope) * config.leanSlopeDrift * Math.pow(ratio, config.leanSlopeCurve);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
