import * as THREE from 'three';
import type { ColliderBox } from '../types';

export const DRIVE_CAM_NAMES = ['CHASE', 'COCKPIT', 'BONNET', 'CINEMATIC', 'ORBIT', 'REAR'] as const;
export const FOOT_CAM_NAMES = ['THIRD', 'SHOULDER', 'FIRST'] as const;

export class CameraSystem {
  driveMode = 0;
  footMode = 0;
  private orbitAngle = 0;

  cycleDrive(): string {
    this.driveMode = (this.driveMode + 1) % DRIVE_CAM_NAMES.length;
    return DRIVE_CAM_NAMES[this.driveMode];
  }

  cycleFoot(): string {
    this.footMode = (this.footMode + 1) % FOOT_CAM_NAMES.length;
    return FOOT_CAM_NAMES[this.footMode];
  }

  private resolveCollision(origin: THREE.Vector3, desired: THREE.Vector3, colliders: ColliderBox[]): THREE.Vector3 {
    const dir = desired.clone().sub(origin);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const px = origin.x + dir.x * f;
      const pz = origin.z + dir.z * f;
      if (colliders.some((c) => Math.abs(px - c.x) < c.hw + 0.35 && Math.abs(pz - c.z) < c.hd + 0.35)) {
        return origin.clone().addScaledVector(dir, Math.max(0.18, f - 0.14));
      }
    }
    return desired;
  }

  updateMenuOrbit(camera: THREE.PerspectiveCamera, carPos: THREE.Vector3, dt: number, elapsed: number): void {
    const a = elapsed * 0.28;
    const targetPos = new THREE.Vector3(
      carPos.x + Math.sin(a) * 6.4,
      carPos.y + 2.0 + Math.sin(elapsed * 0.45) * 0.25,
      carPos.z + Math.cos(a) * 6.4,
    );
    camera.position.lerp(targetPos, 1 - Math.exp(-3.5 * dt));
    camera.lookAt(carPos.x - 0.8, carPos.y + 0.9, carPos.z);
  }

  updateGarageOrbit(camera: THREE.PerspectiveCamera, focusPos: THREE.Vector3, dt: number, elapsed: number): void {
    this.orbitAngle = elapsed * 0.32;
    const desired = new THREE.Vector3(
      focusPos.x + Math.sin(this.orbitAngle) * 5.8,
      focusPos.y + 1.95,
      focusPos.z + Math.cos(this.orbitAngle) * 5.8,
    );
    camera.position.lerp(desired, 1 - Math.exp(-5 * dt));
    camera.lookAt(focusPos.x, focusPos.y + 0.85, focusPos.z);
  }

  updateDriving(
    camera: THREE.PerspectiveCamera,
    carPos: THREE.Vector3,
    heading: number,
    speed: number,
    camHeight: number,
    camLength: number,
    colliders: ColliderBox[],
    dt: number,
    elapsed: number,
    baseFov: number,
  ): void {
    const axis = new THREE.Vector3(0, 1, 0);
    const offsets: Array<[number, number, number]> = [
      [0, camHeight + 1.55, camLength],
      [-0.36, camHeight + 0.06, -0.05], // Cockpit driver POV
      [0, camHeight - 0.02, -1.65], // Bonnet
      [Math.sin(elapsed * 0.45) * 6.8, camHeight + 1.75, 5.4],
      [Math.sin(elapsed * 0.35) * 8.5, camHeight + 3.4, Math.cos(elapsed * 0.35) * 8.5],
      [0, camHeight + 1.0, -camLength * 0.85],
    ];
    const pivot = new THREE.Vector3(carPos.x, carPos.y + camHeight, carPos.z);
    const desired = new THREE.Vector3(...offsets[this.driveMode]).applyAxisAngle(axis, heading).add(carPos);
    const safePos = this.driveMode === 1 || this.driveMode === 2
      ? desired
      : this.resolveCollision(pivot, desired, colliders);

    camera.position.lerp(safePos, 1 - Math.exp((this.driveMode === 1 || this.driveMode === 2 ? -24 : -9) * dt));
    const lookOffset = new THREE.Vector3(
      this.driveMode === 1 ? -0.36 : 0,
      camHeight * 0.85,
      this.driveMode === 5 ? 16 : -18,
    ).applyAxisAngle(axis, heading).add(carPos);
    camera.lookAt(lookOffset);

    // Subtle speed FOV punch
    const targetFov = baseFov + Math.min(14, Math.abs(speed) * 0.25);
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-5 * dt));
      camera.updateProjectionMatrix();
    }
  }

  updateOnFoot(
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
    yaw: number,
    pitch: number,
    aiming: boolean,
    colliders: ColliderBox[],
    dt: number,
    baseFov: number,
  ): boolean {
    const axis = new THREE.Vector3(0, 1, 0);
    const eye = new THREE.Vector3(playerPos.x, playerPos.y + 1.56, playerPos.z);
    const mode = aiming ? 1 : this.footMode;
    const isFirst = mode === 2 && !aiming;

    const rawOffset = isFirst
      ? new THREE.Vector3(0, 0.08, 0)
      : mode === 1
        ? new THREE.Vector3(0.75, 0.25 + pitch * 1.4, aiming ? 1.85 : 2.55)
        : new THREE.Vector3(0, 0.75 + pitch * 2.2, 4.35);

    rawOffset.applyAxisAngle(axis, yaw);
    const desired = eye.clone().add(rawOffset);
    const safePos = isFirst ? desired : this.resolveCollision(eye, desired, colliders);
    camera.position.lerp(safePos, 1 - Math.exp(-14 * dt));

    const lookTarget = eye
      .clone()
      .add(new THREE.Vector3(0, -Math.sin(pitch) * 10, -Math.cos(pitch) * 10).applyAxisAngle(axis, yaw));
    camera.lookAt(lookTarget);

    const targetFov = aiming ? Math.max(46, baseFov - 16) : baseFov;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-10 * dt));
      camera.updateProjectionMatrix();
    }
    return isFirst;
  }
}
