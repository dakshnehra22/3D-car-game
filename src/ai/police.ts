import * as THREE from 'three';
import { loadGLTF } from '../core/assets';

interface PoliceUnit {
  group: THREE.Group;
  sirenRed: THREE.MeshBasicMaterial;
  sirenBlue: THREE.MeshBasicMaterial;
  speed: number;
  heading: number;
  patrolZ: number;
}

export class PoliceSystem {
  private units: PoliceUnit[] = [];
  private group = new THREE.Group();
  pursuitLevel = 0; // 0..3
  escapeTimer = 0;

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.group);
    void this.init();
  }

  private async init(): Promise<void> {
    try {
      const gltf = await loadGLTF('./models/vehicles/sedan.glb');
      const base = gltf.scene;
      const box = new THREE.Box3().setFromObject(base);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scale = 4.4 / Math.max(0.1, Math.max(size.x, size.z));

      const spawns: Array<[number, number]> = [
        [66, -18],
        [-64, 48],
        [4, -85],
      ];

      for (const [sx, sz] of spawns) {
        const g = new THREE.Group();
        const clone = base.clone(true);
        clone.scale.setScalar(scale);
        clone.rotation.y = Math.PI;
        const b2 = new THREE.Box3().setFromObject(clone);
        const c2 = new THREE.Vector3();
        b2.getCenter(c2);
        clone.position.set(-c2.x, -b2.min.y, -c2.z);
        clone.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
            if (m?.name?.toLowerCase() === 'vermelho') {
              const dark = m.clone();
              dark.color.setHex(0x111827);
              dark.metalness = 0.7;
              dark.roughness = 0.25;
              (o as THREE.Mesh).material = dark;
            }
          }
        });
        g.add(clone);

        const sirenRed = new THREE.MeshBasicMaterial({ color: 0x33050a });
        const sirenBlue = new THREE.MeshBasicMaterial({ color: 0x051433 });
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.26), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
        bar.position.set(0, 1.5, 0);
        const lr = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.22), sirenRed);
        lr.position.set(-0.3, 1.58, 0);
        const lb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.22), sirenBlue);
        lb.position.set(0.3, 1.58, 0);
        g.add(bar, lr, lb);

        g.position.set(sx, 0, sz);
        this.group.add(g);
        this.units.push({ group: g, sirenRed, sirenBlue, speed: 0, heading: 0, patrolZ: sz });
      }
    } catch {
      // ignore
    }
  }

  triggerPursuit(level = 1): void {
    this.pursuitLevel = Math.min(3, Math.max(this.pursuitLevel, level));
    this.escapeTimer = 18;
  }

  clearPursuit(): void {
    this.pursuitLevel = 0;
    this.escapeTimer = 0;
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3, visible: boolean): { sirenStrength: number; closestDist: number } {
    this.group.visible = visible;
    if (!visible || !this.units.length) return { sirenStrength: 0, closestDist: 999 };

    const flash = Math.floor(elapsed * 8) % 2 === 0;
    let closest = 999;

    for (const u of this.units) {
      const dx = playerPos.x - u.group.position.x;
      const dz = playerPos.z - u.group.position.z;
      const dist = Math.hypot(dx, dz);
      closest = Math.min(closest, dist);

      if (this.pursuitLevel > 0) {
        u.sirenRed.color.setHex(flash ? 0xff1e38 : 0x33050a);
        u.sirenBlue.color.setHex(!flash ? 0x1e7dff : 0x051433);
        const targetHeading = Math.atan2(-dx, -dz);
        u.heading += Math.atan2(Math.sin(targetHeading - u.heading), Math.cos(targetHeading - u.heading)) * (1 - Math.exp(-3.0 * dt));
        u.speed = THREE.MathUtils.lerp(u.speed, dist > 12 ? 12 + this.pursuitLevel * 3.5 : 3.5, 1 - Math.exp(-2 * dt));
        u.group.position.x = THREE.MathUtils.clamp(u.group.position.x - Math.sin(u.heading) * u.speed * dt, -205, 205);
        u.group.position.z = THREE.MathUtils.clamp(u.group.position.z - Math.cos(u.heading) * u.speed * dt, -205, 205);
        u.group.rotation.y = u.heading;
      } else {
        u.sirenRed.color.setHex(0x33050a);
        u.sirenBlue.color.setHex(0x051433);
        u.group.position.z += Math.sin(elapsed * 0.25 + u.patrolZ) * dt * 2.5;
      }
    }

    if (this.pursuitLevel > 0) {
      if (closest > 48) {
        this.escapeTimer -= dt;
        if (this.escapeTimer <= 0) {
          this.clearPursuit();
        }
      } else {
        this.escapeTimer = 16;
      }
    }

    const sirenStrength = this.pursuitLevel > 0 ? Math.max(0, 1 - closest / 90) : 0;
    return { sirenStrength, closestDist: closest };
  }

  get unitPositions(): THREE.Vector3[] {
    return this.units.map((u) => u.group.position);
  }
}
