import * as THREE from 'three';
import type { ColliderBox, VehicleMods } from '../types';
import type { BuiltVehicle } from './vehicleFactory';

export interface VehicleInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 left .. +1 right
  handbrake: boolean;
}

export class VehiclePhysics {
  speed = 0; // m/s forward
  heading = 0; // radians, 0 = -Z
  vy = 0;
  y = 0;
  steerAngle = 0;
  pitch = 0;
  roll = 0;
  driftFactor = 0;
  damage = 0;
  rpm = 850;
  gear = 1;
  smokeParticles: THREE.Points;
  private smokeData: Float32Array;
  private smokeLife: Float32Array;
  private smokeCursor = 0;
  private readonly maxSmoke = 120;

  constructor(scene: THREE.Scene) {
    this.smokeData = new Float32Array(this.maxSmoke * 3);
    this.smokeLife = new Float32Array(this.maxSmoke);
    for (let i = 0; i < this.maxSmoke; i++) {
      this.smokeData[i * 3 + 1] = -99;
      this.smokeLife[i] = 0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.smokeData, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd1d5db,
      size: 0.72,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.smokeParticles = new THREE.Points(geo, mat);
    this.smokeParticles.frustumCulled = false;
    scene.add(this.smokeParticles);
  }

  reset(x = 0, z = 0, heading = 0): void {
    this.speed = 0;
    this.heading = heading;
    this.vy = 0;
    this.y = 0;
    this.steerAngle = 0;
    this.pitch = 0;
    this.roll = 0;
    this.driftFactor = 0;
    this.damage = 0;
    this.rpm = 850;
    this.gear = 1;
    void x;
    void z;
  }

  private emitSmoke(wx: number, wy: number, wz: number): void {
    const i = this.smokeCursor;
    this.smokeCursor = (this.smokeCursor + 1) % this.maxSmoke;
    this.smokeData[i * 3] = wx + (Math.random() - 0.5) * 0.4;
    this.smokeData[i * 3 + 1] = wy + 0.15;
    this.smokeData[i * 3 + 2] = wz + (Math.random() - 0.5) * 0.4;
    this.smokeLife[i] = 1.0;
  }

  step(
    dt: number,
    vehicle: BuiltVehicle,
    mods: VehicleMods,
    input: VehicleInput,
    colliders: ColliderBox[],
    trafficCollides: (x: number, z: number) => boolean,
    getGroundY: (x: number, z: number) => number,
    onCrash?: (impact: number) => void,
  ): { drifting: boolean; crashed: boolean } {
    const spec = vehicle.spec;
    const engineBoost = 1 + mods.engineLevel * 0.14;
    const brakeBoost = 1 + mods.brakesLevel * 0.15;
    const gripBoost = 1 + mods.handlingLevel * 0.12;
    const maxSpeed = spec.maxSpeed * engineBoost;
    const accel = spec.accel * engineBoost;
    const braking = spec.braking * brakeBoost;

    const prevSpeed = this.speed;
    if (input.throttle > 0) {
      this.speed += input.throttle * accel * dt;
    }
    if (input.brake > 0) {
      if (this.speed > 0.5) this.speed -= input.brake * braking * dt;
      else this.speed -= input.brake * accel * 0.55 * dt;
    }

    // Drag & handbrake
    const drag = input.handbrake ? 4.4 : input.throttle > 0 ? 0.18 : 0.65;
    this.speed *= Math.exp(-drag * dt);
    this.speed = THREE.MathUtils.clamp(this.speed, -13, maxSpeed);

    // Steering & drift feel
    const targetSteer = input.steer * 0.55;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, 1 - Math.exp(-10 * dt));
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 6, 0, 1);
    const driftBoost = input.handbrake && Math.abs(this.speed) > 6 ? 1.52 : 1.0;
    const turnRate = spec.handling * gripBoost * 1.45 * driftBoost * speedFactor;
    const dirSign = this.speed >= -0.1 ? 1 : -1;
    this.heading += this.steerAngle * turnRate * dirSign * dt;

    // Velocity & drift slip
    const drifting = (input.handbrake || Math.abs(this.steerAngle) > 0.34) && Math.abs(this.speed) > 12;
    this.driftFactor = THREE.MathUtils.lerp(this.driftFactor, drifting ? 1 : 0, 1 - Math.exp(-6 * dt));

    const moveHeading = this.heading - this.steerAngle * this.driftFactor * 0.22;
    const nx = vehicle.root.position.x - Math.sin(moveHeading) * this.speed * dt;
    const nz = vehicle.root.position.z - Math.cos(moveHeading) * this.speed * dt;

    // Collision check
    const pad = Math.max(1.2, spec.targetLength * 0.32);
    const hitBuilding = colliders.some(
      (c) => Math.abs(nx - c.x) < c.hw + pad * 0.65 && Math.abs(nz - c.z) < c.hd + pad * 0.65,
    );
    const hitTraffic = trafficCollides(nx, nz);

    let crashed = false;
    if (hitBuilding || hitTraffic) {
      const impact = Math.abs(this.speed);
      if (impact > 4) {
        this.damage = Math.min(1, this.damage + impact * 0.008);
        vehicle.setDamage(this.damage);
        onCrash?.(impact);
        crashed = true;
      }
      this.speed *= -0.28;
    } else {
      vehicle.root.position.x = THREE.MathUtils.clamp(nx, -214, 214);
      vehicle.root.position.z = THREE.MathUtils.clamp(nz, -214, 224);
    }

    // Ground height / stunt ramps / bridge / gravity
    const groundY = Math.max(0, getGroundY(vehicle.root.position.x, vehicle.root.position.z));
    if (groundY > this.y && groundY - this.y < 1.2) {
      // Ramp upward launch impulse
      const rise = (groundY - this.y) / Math.max(dt, 0.005);
      this.vy = Math.max(this.vy, Math.min(11, rise * 0.9));
      this.y = groundY;
    } else {
      this.vy -= 18 * dt;
      this.y += this.vy * dt;
      if (this.y < groundY) {
        this.y = groundY;
        this.vy = 0;
      }
    }
    vehicle.root.position.y = this.y;
    vehicle.root.rotation.y = this.heading;

    // Suspension pitch & body roll
    const longAccel = (this.speed - prevSpeed) / Math.max(dt, 0.005);
    const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0036, -0.075, 0.075);
    const targetRoll = THREE.MathUtils.clamp(-this.steerAngle * Math.min(1, Math.abs(this.speed) / 18) * 0.14, -0.1, 0.1);
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, 1 - Math.exp(-8 * dt));
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, 1 - Math.exp(-8 * dt));
    vehicle.bodyPivot.rotation.x = this.pitch;
    vehicle.bodyPivot.rotation.z = this.roll + (this.damage > 0.15 ? Math.sin(this.damage * 4) * 0.025 : 0);

    // Wheel spin & steering wheel rotation
    const spinDelta = (this.speed * dt) / Math.max(0.25, spec.wheelRadius);
    for (const w of vehicle.wheels) {
      w.rotation.x -= spinDelta;
    }
    for (const fw of vehicle.frontWheels) {
      fw.rotation.y = this.steerAngle * 0.65;
    }
    if (vehicle.steeringWheel) {
      vehicle.steeringWheel.rotation.z = -this.steerAngle * 1.9;
    }

    // Automatic transmission gears & RPM
    const absSpd = Math.abs(this.speed);
    if (this.speed < -0.5) {
      this.gear = -1;
      this.rpm = 1200 + Math.min(4000, absSpd * 320);
    } else {
      const band = Math.max(6, maxSpeed / 6);
      this.gear = Math.min(6, Math.max(1, Math.ceil(absSpd / band)));
      const inBand = (absSpd % band) / band;
      this.rpm = 850 + inBand * 5400 + (input.throttle > 0 ? 350 : 0);
    }

    // Tire drift smoke
    if (drifting && this.y <= groundY + 0.1) {
      const rightX = Math.cos(this.heading);
      const rightZ = -Math.sin(this.heading);
      const rearX = Math.sin(this.heading) * (spec.targetLength * 0.34);
      const rearZ = Math.cos(this.heading) * (spec.targetLength * 0.34);
      this.emitSmoke(vehicle.root.position.x + rearX + rightX * 0.85, this.y, vehicle.root.position.z + rearZ + rightZ * 0.85);
      this.emitSmoke(vehicle.root.position.x + rearX - rightX * 0.85, this.y, vehicle.root.position.z + rearZ - rightZ * 0.85);
    }

    // Update smoke particle pool
    for (let i = 0; i < this.maxSmoke; i++) {
      if (this.smokeLife[i] <= 0) continue;
      this.smokeLife[i] -= dt * 1.4;
      if (this.smokeLife[i] <= 0) {
        this.smokeData[i * 3 + 1] = -99;
      } else {
        this.smokeData[i * 3 + 1] += dt * 1.1;
      }
    }
    this.smokeParticles.geometry.attributes.position.needsUpdate = true;

    return { drifting, crashed };
  }
}
