import * as THREE from 'three';
import { loadGLTF } from '../core/assets';
import type { CharacterCustomization, ColliderBox } from '../types';

export type PlayerAnimState = 'idle' | 'walk' | 'run' | 'crouch' | 'jump' | 'swim' | 'sit';

export interface PlayerCallbacks {
  getGroundHeight(x: number, z: number): number;
  isInWater(x: number, z: number): boolean;
  getSurface(x: number, z: number): 'asphalt' | 'grass' | 'sand' | 'wood' | 'water';
  trafficCollides(x: number, z: number): boolean;
  onFootstep?(surface: 'asphalt' | 'grass' | 'sand' | 'wood' | 'water'): void;
}

export class PlayerController {
  readonly root = new THREE.Group();
  private rig: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<string, THREE.AnimationAction> = {};
  private currentAction: THREE.AnimationAction | null = null;
  private customization: CharacterCustomization;
  private currentModelKey = '';

  active = false;
  aiming = false;
  sitting = false;
  swimming = false;
  state: PlayerAnimState = 'idle';
  yaw = 0;
  pitch = 0.14;
  vy = 0;
  private velocity = new THREE.Vector3();
  private jumpHeld = false;
  private stepTimer = 0;
  private vaultTimer = 0;
  private loaded = false;

  // Fictional arcade pulse blaster attachment
  readonly blaster: THREE.Group;

  constructor(scene: THREE.Scene, customization: CharacterCustomization) {
    this.customization = { ...customization };
    this.root.visible = false;
    scene.add(this.root);

    // Sleek fictional non-graphic energy pulse device (glowing emitter ring)
    this.blaster = new THREE.Group();
    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.22, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 }),
    );
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.065, 0.42, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.22 }),
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, -0.2);
    const coil = new THREE.Mesh(
      new THREE.TorusGeometry(0.062, 0.015, 8, 16),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
    );
    coil.position.set(0, 0.08, -0.34);
    this.blaster.add(grip, barrel, coil);
    this.blaster.position.set(0.32, 1.24, -0.28);
    this.blaster.visible = false;
    this.root.add(this.blaster);

    void this.loadCharacterModel(customization);
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  async loadCharacterModel(cust: CharacterCustomization): Promise<void> {
    this.customization = { ...cust };
    if (this.currentModelKey === cust.model && this.rig) {
      this.applyCustomization(cust);
      return;
    }
    this.currentModelKey = cust.model;

    try {
      // Load xbot for native full locomotion clips; retarget onto michelle when selected!
      const xbotGltf = await loadGLTF('./models/characters/xbot.glb');
      const targetGltf = cust.model === 'michelle'
        ? await loadGLTF('./models/characters/michelle.glb')
        : xbotGltf;

      if (this.rig) this.root.remove(this.rig);
      const rig = targetGltf.scene.clone(true);
      const box = new THREE.Box3().setFromObject(rig);
      const height = Math.max(0.1, box.max.y - box.min.y);
      const scale = (1.76 * cust.heightScale) / height;
      rig.scale.setScalar(scale);
      rig.position.y = -box.min.y * scale;
      rig.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      this.rig = rig;
      this.root.add(rig);
      this.mixer = new THREE.AnimationMixer(rig);
      this.actions = {};
      this.currentAction = null;

      // Bind animations (use xbot clips for both since both share mixamorig bone hierarchy)
      for (const clip of xbotGltf.animations) {
        const key = clip.name.toLowerCase();
        this.actions[key] = this.mixer.clipAction(clip);
      }

      this.applyCustomization(cust);
      this.loaded = true;
      this.playAnim('idle', 0, 1);
    } catch (e) {
      console.warn('Character model load failed:', e);
    }
  }

  applyCustomization(cust: CharacterCustomization): void {
    this.customization = { ...cust };
    if (!this.rig) return;
    const outfit = new THREE.Color(cust.outfitColor);
    const accent = new THREE.Color(cust.accentColor);
    this.rig.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (!m || !m.isMeshStandardMaterial) return;
      const n = (m.name || '').toLowerCase();
      if (this.customization.model === 'xbot') {
        const cloned = m.clone();
        if (n.includes('joints')) cloned.color.copy(accent);
        else cloned.color.copy(outfit);
        cloned.roughness = 0.55;
        cloned.metalness = 0.15;
        (o as THREE.Mesh).material = cloned;
      } else {
        // Tint Michelle subtly toward outfit preference without wiping her texture
        const cloned = m.clone();
        cloned.color.copy(new THREE.Color(0xffffff).lerp(outfit, 0.25));
        (o as THREE.Mesh).material = cloned;
      }
    });
  }

  private playAnim(name: string, dt: number, rate = 1): void {
    if (!this.mixer) return;
    const targetKey = name === 'crouch' ? 'sneak_pose' : name === 'swim' ? 'run' : name === 'jump' ? 'run' : name === 'sit' ? 'idle' : name;
    const next = this.actions[targetKey] || this.actions.idle || Object.values(this.actions)[0];
    if (next && next !== this.currentAction) {
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(rate).play();
      if (this.currentAction) next.crossFadeFrom(this.currentAction, 0.2, false);
      this.currentAction = next;
    }
    if (this.currentAction) this.currentAction.setEffectiveTimeScale(rate);
    this.mixer.update(dt);
  }

  exitVehicle(carPos: THREE.Vector3, carYaw: number, colliders: ColliderBox[]): void {
    for (const side of [-1, 1]) {
      const p = new THREE.Vector3(side * 2.1, 0, -0.3)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), carYaw)
        .add(carPos);
      if (!colliders.some((c) => Math.abs(p.x - c.x) < c.hw + 0.5 && Math.abs(p.z - c.z) < c.hd + 0.5)) {
        this.root.position.copy(p);
        this.root.rotation.y = carYaw;
        this.yaw = carYaw;
        this.vy = 0;
        this.sitting = false;
        this.active = true;
        this.root.visible = true;
        this.velocity.set(0, 0, 0);
        return;
      }
    }
    this.root.position.copy(carPos).add(new THREE.Vector3(-2.3, 0, 0));
    this.yaw = carYaw;
    this.active = true;
    this.root.visible = true;
  }

  enterVehicle(): void {
    this.active = false;
    this.aiming = false;
    this.sitting = false;
    this.blaster.visible = false;
    this.root.visible = false;
  }

  toggleSit(bench?: { x: number; y: number; z: number; yaw: number }): void {
    if (this.sitting) {
      this.sitting = false;
      this.root.position.y = 0.2;
      return;
    }
    if (bench) {
      this.root.position.set(bench.x, bench.y, bench.z);
      this.root.rotation.y = bench.yaw;
      this.sitting = true;
    }
  }

  update(
    dt: number,
    keys: Record<string, boolean>,
    colliders: ColliderBox[],
    callbacks: PlayerCallbacks,
    inInterior: boolean,
    carPos?: THREE.Vector3,
    sens = 1.0,
  ): void {
    void sens;
    if (!this.active) return;

    this.blaster.visible = this.aiming;
    if (this.sitting) {
      this.state = 'sit';
      if (this.rig) this.rig.position.y = -0.35;
      this.playAnim('sit', dt, 0.5);
      if (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD || keys.Space) {
        this.sitting = false;
        if (this.rig) this.rig.position.y = 0;
      }
      return;
    }

    const crouch = !!(keys.ControlLeft || keys.ControlRight);
    const sprint = !!(keys.ShiftLeft || keys.ShiftRight);
    this.swimming = !inInterior && callbacks.isInWater(this.root.position.x, this.root.position.z);

    const inputDir = new THREE.Vector3(
      Number(!!(keys.KeyD || keys.ArrowRight)) - Number(!!(keys.KeyA || keys.ArrowLeft)),
      0,
      Number(!!(keys.KeyS || keys.ArrowDown)) - Number(!!(keys.KeyW || keys.ArrowUp)),
    );
    const speedMax = this.swimming ? 3.2 : crouch ? 1.8 : sprint ? 6.8 : 3.6;
    if (inputDir.lengthSq() > 0) {
      inputDir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiplyScalar(speedMax);
    }

    this.velocity.lerp(inputDir, 1 - Math.exp(-(inputDir.lengthSq() > 0 ? 12 : 16) * dt));
    const prev = this.root.position.clone();

    const nx = this.root.position.x + this.velocity.x * dt;
    const nz = this.root.position.z + this.velocity.z * dt;
    const isBlocked = (x: number, z: number) => {
      if (!inInterior && (Math.abs(x) > 218 || z < -218 || z > 275)) return true;
      if (colliders.some((c) => Math.abs(x - c.x) < c.hw + 0.4 && Math.abs(z - c.z) < c.hd + 0.4)) return true;
      if (!inInterior && callbacks.trafficCollides(x, z)) return true;
      if (!inInterior && carPos && Math.hypot(x - carPos.x, z - carPos.z) < 1.6) return true;
      return false;
    };

    if (!isBlocked(nx, this.root.position.z)) this.root.position.x = nx;
    if (!isBlocked(this.root.position.x, nz)) this.root.position.z = nz;

    // Facing rotation (note: xbot/michelle face +Z in Mixamo space, while our forward is -Z -> add Math.PI)
    const moveLenSq = this.velocity.lengthSq();
    if (this.aiming) {
      const targetYaw = this.yaw + Math.PI;
      this.root.rotation.y += Math.atan2(Math.sin(targetYaw - this.root.rotation.y), Math.cos(targetYaw - this.root.rotation.y)) * (1 - Math.exp(-16 * dt));
    } else if (moveLenSq > 0.08) {
      const angle = Math.atan2(this.velocity.x, this.velocity.z);
      this.root.rotation.y += Math.atan2(Math.sin(angle - this.root.rotation.y), Math.cos(angle - this.root.rotation.y)) * (1 - Math.exp(-14 * dt));
    }

    // Ground height, swimming buoyancy & jump / virtual parkour vault
    const groundY = inInterior ? this.root.position.y >= 3.2 ? 4.58 : 0 : callbacks.getGroundHeight(this.root.position.x, this.root.position.z);
    if (this.swimming) {
      this.root.position.y = THREE.MathUtils.lerp(this.root.position.y, -0.35, 1 - Math.exp(-6 * dt));
      this.vy = 0;
    } else {
      if (keys.Space && !this.jumpHeld && this.root.position.y <= groundY + 0.08) {
        this.vy = 5.4;
        if (sprint && moveLenSq > 12) this.vaultTimer = 0.28;
      }
      this.jumpHeld = !!keys.Space;
      this.vy -= 13.5 * dt;
      this.root.position.y = Math.max(groundY, this.root.position.y + this.vy * dt);
      if (this.root.position.y <= groundY + 0.001) {
        this.root.position.y = groundY;
        this.vy = 0;
      }
    }

    // Subtle visual vault lean when parkour jumping
    if (this.rig) {
      if (this.vaultTimer > 0) {
        this.vaultTimer -= dt;
        this.rig.rotation.x = 0.35;
      } else {
        this.rig.rotation.x = THREE.MathUtils.lerp(this.rig.rotation.x, crouch ? 0.14 : this.swimming ? 0.72 : 0, 1 - Math.exp(-10 * dt));
      }
    }

    // Footstep sound synthesis
    const actualSpeed = Math.hypot(this.root.position.x - prev.x, this.root.position.z - prev.z) / Math.max(dt, 0.001);
    if ((actualSpeed > 0.45 && this.root.position.y <= groundY + 0.12) || (this.swimming && actualSpeed > 0.3)) {
      this.stepTimer -= dt * (actualSpeed / 3.2);
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.44;
        callbacks.onFootstep?.(this.swimming ? 'water' : callbacks.getSurface(this.root.position.x, this.root.position.z));
      }
    }

    // Animation state machine
    if (this.swimming) this.state = 'swim';
    else if (this.root.position.y > groundY + 0.18) this.state = 'jump';
    else if (crouch) this.state = 'crouch';
    else if (actualSpeed > 4.2) this.state = 'run';
    else if (actualSpeed > 0.25) this.state = 'walk';
    else this.state = 'idle';

    const rate =
      this.state === 'run'
        ? THREE.MathUtils.clamp(actualSpeed / 5.4, 0.7, 1.55)
        : this.state === 'walk'
          ? THREE.MathUtils.clamp(actualSpeed / 2.6, 0.55, 1.5)
          : 1.0;
    this.playAnim(this.state, dt, rate);
  }
}
