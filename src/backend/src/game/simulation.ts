import Matter from 'matter-js';
import type { GameMap, GameSnapshot, RoomPhase } from '@pelicant/shared';
import { PHYSICS, type PhysicsConfig } from './config';

const { Engine, Bodies, Body, Composite, Constraint, Query } = Matter;

export interface SimInput {
  pedal: boolean;
  lean: number;
  jump: boolean;
}

export type MatchOutcome = { result: 'win' | 'lose'; reason: string };

interface Vec {
  x: number;
  y: number;
}

/**
 * Server-authoritative bike powered by Matter.js.
 *
 * The frame and both wheels are real rigid bodies joined by zero-length axle
 * constraints. Terrain segments become static rectangles. Inputs apply forces;
 * the beak jump is a short downward ray plus an equivalent impulse, as
 * described in the product doc.
 */
export class Simulation {
  private readonly engine: Matter.Engine;
  private readonly chassis: Matter.Body;
  private readonly rear: Matter.Body;
  private readonly front: Matter.Body;
  private readonly terrain: Matter.Body[] = [];
  private readonly map: GameMap;
  private readonly config: PhysicsConfig;

  private elapsed = 0;
  private chaseX: number;
  private crashCount = 0;
  private checkpointX: number;
  private jumpCooldownMs = 0;
  private tippedForMs = 0;
  private resetGuardMs = 0;
  private driveSpeed = 0;
  private outcome: MatchOutcome | null = null;

  constructor(map: GameMap, config: PhysicsConfig = PHYSICS) {
    this.map = map;
    this.config = config;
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

    this.checkpointX = startX;
    this.chaseX = startX - config.chaseStartGap;
  }

  step(input: SimInput, dt: number): void {
    if (this.outcome) return;
    const ms = dt * 1000;
    this.elapsed += dt;
    this.jumpCooldownMs = Math.max(0, this.jumpCooldownMs - ms);
    this.resetGuardMs = Math.max(0, this.resetGuardMs - ms);

    const grounded = this.isGrounded();
    const angle = normalizeAngle(this.chassis.angle);

    if (this.resetGuardMs === 0) {
      if (input.pedal && grounded) {
        this.driveSpeed = Math.min(
          this.config.maxSpeed,
          this.driveSpeed + this.config.accel * dt,
        );
      } else {
        this.driveSpeed = Math.max(0, this.driveSpeed - 260 * dt);
      }

      if (grounded) {
        const v = this.chassis.velocity;
        Body.setVelocity(this.chassis, { x: this.driveSpeed / 60, y: v.y });
        const omega = this.driveSpeed / 60 / this.config.wheelRadius;
        Body.setAngularVelocity(this.rear, omega);
        Body.setAngularVelocity(this.front, omega);
      }
    }

    // Lean input plus a gentle self-righting torque so the bike is not a
    // balancing act with zero margin.
    this.chassis.torque +=
      input.lean * this.config.leanTorque - angle * this.config.selfRightTorque;
    Body.setAngularVelocity(this.chassis, this.chassis.angularVelocity * 0.9);

    if (input.jump && grounded && this.jumpCooldownMs === 0 && this.resetGuardMs === 0) {
      this.tryBeakJump(grounded);
    }

    Engine.update(this.engine, ms);
    Body.setAngularVelocity(
      this.chassis,
      clamp(this.chassis.angularVelocity, -0.2, 0.2),
    );

    if (Math.abs(normalizeAngle(this.chassis.angle)) > this.config.crashAngle) {
      this.tippedForMs += ms;
    } else {
      this.tippedForMs = 0;
    }
    if (
      this.resetGuardMs === 0 &&
      (this.tippedForMs > this.config.crashDelayMs || this.chassis.position.y > this.config.killY)
    ) {
      this.crash();
    }

    for (const cp of this.map.checkpoints) {
      if (this.chassis.position.x >= cp) this.checkpointX = Math.max(this.checkpointX, cp);
    }

    this.chaseX += this.config.chaseSpeed * dt;
    if (this.chassis.position.x >= this.map.finishX) {
      this.outcome = { result: 'win', reason: 'finish' };
    } else if (this.chaseX >= this.chassis.position.x) {
      this.outcome = { result: 'lose', reason: 'chase' };
    }
  }

  snapshot(matchId: string, tick: number, phase: RoomPhase): GameSnapshot {
    const angle = normalizeAngle(this.chassis.angle);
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
        lean: clamp(angle / 0.6, -1, 1),
        speed: this.speed(),
        canJump: this.isGrounded() && this.jumpCooldownMs === 0,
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
      this.terrain.push(bodies[bodies.length - 1]!);
    }
    for (const o of this.map.obstacles) {
      bodies.push(
        Bodies.rectangle(o.x + o.width / 2, o.y + o.height / 2, o.width, o.height, {
          isStatic: true,
          friction: 0.8,
          label: o.type,
        }),
      );
    }
    return bodies;
  }

  private isGrounded(): boolean {
    const reach = this.config.wheelRadius + 8;
    return [this.rear, this.front].some((wheel) => {
      const hits = Query.ray(
        this.terrain,
        wheel.position,
        { x: wheel.position.x, y: wheel.position.y + reach },
        1,
      );
      return hits.length > 0;
    });
  }

  private tryBeakJump(grounded: boolean): void {
    if (!grounded) return;
    const beak = {
      x:
        this.chassis.position.x +
        Math.cos(this.chassis.angle) * (this.config.chassisWidth / 2 + 14) -
        Math.sin(this.chassis.angle) * this.config.wheelOffsetY,
      y:
        this.chassis.position.y +
        Math.sin(this.chassis.angle) * (this.config.chassisWidth / 2 + 14) +
        Math.cos(this.chassis.angle) * this.config.wheelOffsetY,
    };
    const hits = Query.ray(
      this.terrain,
      beak,
      { x: beak.x, y: beak.y + this.config.beakReach },
      2,
    );
    if (hits.length === 0) return;

    const efficiency = clamp(1 - Math.abs(normalizeAngle(this.chassis.angle)) / 0.9, 0.15, 1);
    const v = this.chassis.velocity;
    Body.setVelocity(this.chassis, {
      x: v.x + 1.1 * efficiency,
      y: -this.config.jumpVelocity * efficiency,
    });
    Body.setAngularVelocity(this.chassis, this.chassis.angularVelocity + 0.004);
    this.jumpCooldownMs = this.config.jumpCooldownMs;
  }

  private crash(): void {
    this.crashCount += 1;
    this.tippedForMs = 0;
    this.resetGuardMs = 900;
    this.jumpCooldownMs = 0;
    this.driveSpeed = 0;

    const x = this.checkpointX;
    const ground = this.groundAt(x) ?? this.map.spawn.y;
    const y = ground - this.config.wheelRadius - this.config.wheelOffsetY;
    const half = this.config.wheelBase / 2;

    Body.setPosition(this.chassis, { x, y });
    Body.setAngle(this.chassis, 0);
    Body.setVelocity(this.chassis, { x: 0, y: 0 });
    Body.setAngularVelocity(this.chassis, 0);

    for (const [wheel, offset] of [
      [this.rear, -half],
      [this.front, half],
    ] as const) {
      Body.setPosition(wheel, { x: x + offset, y: y + this.config.wheelOffsetY });
      Body.setAngle(wheel, 0);
      Body.setVelocity(wheel, { x: 0, y: 0 });
      Body.setAngularVelocity(wheel, 0);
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

  private speed(): number {
    return Math.hypot(this.chassis.velocity.x, this.chassis.velocity.y) * 60;
  }
}

function normalizeAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}