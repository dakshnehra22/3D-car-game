import * as THREE from 'three';
import type { ActiveMission, MissionType, POIMarker } from '../types';

export class MissionSystem {
  active: ActiveMission | null = null;
  readonly beacon: THREE.Group;
  private ring: THREE.Mesh;

  constructor(private scene: THREE.Scene) {
    this.beacon = new THREE.Group();
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.28, 12, 36),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.6;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 2.6, 26, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    );
    beam.position.y = 13;
    this.beacon.add(this.ring, beam);
    this.beacon.visible = false;
    this.scene.add(this.beacon);
  }

  startMission(type: MissionType): ActiveMission {
    if (type === 'delivery') {
      this.active = {
        id: 'delivery_' + Date.now(),
        type,
        title: 'Express Night Delivery',
        description: 'Deliver the package to Sunset Beach Pier before time runs out.',
        reward: 3500,
        timer: 65,
        maxTimer: 65,
        target: { x: 0, z: 188, radius: 7.5 },
      };
    } else if (type === 'race') {
      const checkpoints = [
        { x: 0, z: -60 },
        { x: 60, z: -60 },
        { x: 60, z: 60 },
        { x: 0, z: 60 },
        { x: 0, z: 0 },
      ];
      this.active = {
        id: 'race_' + Date.now(),
        type,
        title: 'Midnight Circuit Sprint',
        description: 'Hit all 5 avenue checkpoints!',
        reward: 8000,
        timer: 85,
        maxTimer: 85,
        target: { ...checkpoints[0], radius: 8.5 },
        checkpoints,
        checkpointIndex: 0,
      };
    } else if (type === 'taxi') {
      this.active = {
        id: 'taxi_' + Date.now(),
        type,
        title: 'VIP Taxi Fare',
        description: 'Escort your passenger to the Grand Hotel entrance.',
        reward: 4200,
        timer: 70,
        maxTimer: 70,
        target: { x: 20, z: 32, radius: 8.0 },
      };
    } else if (type === 'parking') {
      this.active = {
        id: 'parking_' + Date.now(),
        type,
        title: 'Precision Parking Bay',
        description: 'Park gently inside the marked plaza bay.',
        reward: 2500,
        timer: 55,
        maxTimer: 55,
        target: { x: 25.5, z: 76, radius: 5.5 },
      };
    } else {
      this.active = {
        id: 'pursuit_' + Date.now(),
        type: 'pursuit',
        title: 'Arcade Pursuit Escape',
        description: 'Evade the NCPD patrol units around the city!',
        reward: 6500,
        timer: 45,
        maxTimer: 45,
        target: { x: -90, z: -20, radius: 8.0 },
      };
    }
    this.syncBeacon();
    return this.active;
  }

  private syncBeacon(): void {
    if (!this.active) {
      this.beacon.visible = false;
      return;
    }
    this.beacon.visible = true;
    this.beacon.position.set(this.active.target.x, 0, this.active.target.z);
    const col = this.active.type === 'race' ? 0x22d3ee : this.active.type === 'parking' ? 0x10b981 : this.active.type === 'pursuit' ? 0xff365f : 0xfacc15;
    (this.ring.material as THREE.MeshBasicMaterial).color.setHex(col);
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    speed: number,
    pois: POIMarker[],
    discovered: string[],
    pursuitLevel: number,
    onComplete: (m: ActiveMission) => void,
    onFail: (m: ActiveMission) => void,
    onDiscover: (poi: POIMarker) => void,
  ): void {
    // Check landmark exploration rewards
    for (const poi of pois) {
      if (discovered.includes(poi.id)) continue;
      if (Math.hypot(playerPos.x - poi.x, playerPos.z - poi.z) < 16) {
        discovered.push(poi.id);
        onDiscover(poi);
      }
    }

    if (!this.active) {
      this.beacon.visible = false;
      return;
    }

    this.ring.scale.setScalar(1 + Math.sin(elapsed * 4) * 0.08);
    this.active.timer -= dt;
    if (this.active.timer <= 0) {
      const failed = this.active;
      this.active = null;
      this.beacon.visible = false;
      onFail(failed);
      return;
    }

    if (this.active.type === 'pursuit' && pursuitLevel === 0) {
      const done = this.active;
      this.active = null;
      this.beacon.visible = false;
      onComplete(done);
      return;
    }

    const dist = Math.hypot(playerPos.x - this.active.target.x, playerPos.z - this.active.target.z);
    if (dist < this.active.target.radius) {
      if (this.active.type === 'parking' && Math.abs(speed) > 1.8) return;
      if (this.active.checkpoints && this.active.checkpointIndex !== undefined) {
        this.active.checkpointIndex++;
        if (this.active.checkpointIndex < this.active.checkpoints.length) {
          this.active.target = { ...this.active.checkpoints[this.active.checkpointIndex], radius: 8.5 };
          this.syncBeacon();
          return;
        }
      }
      const done = this.active;
      this.active = null;
      this.beacon.visible = false;
      onComplete(done);
    }
  }
}
