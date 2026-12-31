import * as THREE from 'three';

interface Bolt {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface Burst {
  mesh: THREE.Mesh;
  life: number;
}

export class ArcadeActionSystem {
  private bolts: Bolt[] = [];
  private bursts: Burst[] = [];
  private group = new THREE.Group();
  score = 0;

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.group);
  }

  firePulse(origin: THREE.Vector3, dir: THREE.Vector3): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x38f2ff }),
    );
    mesh.position.copy(origin);
    this.group.add(mesh);
    this.bolts.push({
      mesh,
      vel: dir.clone().normalize().multiplyScalar(58),
      life: 1.5,
    });
  }

  private spawnBurst(pos: THREE.Vector3, color = 0x38f2ff): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.25, 0.55, 20),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.bursts.push({ mesh, life: 0.4 });
  }

  update(
    dt: number,
    arenaTargets: THREE.Group[],
    onTargetHit: (points: number) => void,
    onNearNPC: (pos: THREE.Vector3) => void,
  ): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.mesh.position.addScaledVector(b.vel, dt);
      b.life -= dt;

      let hit = false;
      for (const tg of arenaTargets) {
        if (!tg.userData.active) continue;
        if (b.mesh.position.distanceTo(tg.position) < 1.35) {
          tg.userData.active = false;
          tg.visible = false;
          tg.userData.respawnTimer = 4.5;
          this.score += 100;
          this.spawnBurst(tg.position, 0xff365f);
          onTargetHit(100);
          hit = true;
          break;
        }
      }

      if (hit || b.life <= 0) {
        if (!hit && b.life <= 0) this.spawnBurst(b.mesh.position, 0x38f2ff);
        onNearNPC(b.mesh.position);
        this.group.remove(b.mesh);
        this.bolts.splice(i, 1);
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const bu = this.bursts[i];
      bu.life -= dt;
      bu.mesh.scale.addScalar(dt * 4.5);
      (bu.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, bu.life * 2.2);
      if (bu.life <= 0) {
        this.group.remove(bu.mesh);
        this.bursts.splice(i, 1);
      }
    }
  }
}
