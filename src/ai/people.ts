import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLTF } from '../core/assets';
import type { WeatherMode } from '../types';
import { ROAD_COORDS } from '../world/city';

interface Pedestrian {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  action: THREE.AnimationAction | null;
  axis: 'x' | 'z';
  dir: number;
  speed: number;
  minCoord: number;
  maxCoord: number;
  stunTimer: number;
  retreatTimer: number;
  homePos: THREE.Vector3;
  isChatting: boolean;
}

const OUTFIT_COLORS = [0x2563eb, 0xdc2626, 0x059669, 0xd97706, 0x7c3aed, 0x334155, 0xbe185d, 0x0891b2];

export class PeopleSystem {
  private peds: Pedestrian[] = [];
  private group = new THREE.Group();
  private loaded = false;

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.group);
    void this.init(28);
  }

  async init(count = 28): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const [cesiumGltf, xbotGltf] = await Promise.all([
        loadGLTF('./models/characters/cesiumman.glb'),
        loadGLTF('./models/characters/xbot.glb'),
      ]);
      const cesiumBase = cesiumGltf.scene;
      const cesiumClip = cesiumGltf.animations[0];
      const xbotBase = xbotGltf.scene;
      const xbotWalk = xbotGltf.animations.find((a) => a.name.toLowerCase() === 'walk') ?? xbotGltf.animations[0];

      const cBox = new THREE.Box3().setFromObject(cesiumBase);
      const cScale = 1.72 / Math.max(0.1, cBox.max.y - cBox.min.y);
      const xBox = new THREE.Box3().setFromObject(xbotBase);
      const xScale = 1.74 / Math.max(0.1, xBox.max.y - xBox.min.y);

      for (let i = 0; i < count; i++) {
        const useCesium = i % 2 === 0;
        const root = new THREE.Group();
        const cloned = SkeletonUtils.clone(useCesium ? cesiumBase : xbotBase);
        const s = (useCesium ? cScale : xScale) * (0.94 + (i % 5) * 0.03);
        cloned.scale.setScalar(s);
        const minY = useCesium ? cBox.min.y : xBox.min.y;
        cloned.position.y = -minY * s;

        const tint = new THREE.Color(OUTFIT_COLORS[i % OUTFIT_COLORS.length]);
        cloned.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = i < 14;
            o.receiveShadow = true;
            if (!useCesium) {
              const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
              if (m?.isMeshStandardMaterial) {
                const mc = m.clone();
                mc.color.copy(m.name.toLowerCase().includes('joints') ? new THREE.Color(0x1f2937) : tint);
                (o as THREE.Mesh).material = mc;
              }
            }
          }
        });
        root.add(cloned);

        const axis: 'x' | 'z' = i % 3 === 0 ? 'x' : 'z';
        const road = ROAD_COORDS[(i % 5) + 1];
        const side = i % 2 === 0 ? 1 : -1;
        const lanePos = road + side * 11.4;
        const offset = ((i * 37) % 280) - 140;
        const px = axis === 'z' ? lanePos : offset;
        const pz = axis === 'z' ? offset : lanePos;
        root.position.set(px, 0.2, pz);
        this.group.add(root);

        const mixer = new THREE.AnimationMixer(cloned);
        const clip = useCesium ? cesiumClip : xbotWalk;
        let action: THREE.AnimationAction | null = null;
        if (clip) {
          action = mixer.clipAction(clip);
          action.time = Math.random() * clip.duration;
          action.play();
        }

        this.peds.push({
          root,
          mixer,
          action,
          axis,
          dir: i % 2 === 0 ? 1 : -1,
          speed: 1.25 + (i % 4) * 0.25,
          minCoord: -165,
          maxCoord: 165,
          stunTimer: 0,
          retreatTimer: 0,
          homePos: new THREE.Vector3(px, 0.2, pz),
          isChatting: i % 9 === 0,
        });
      }
    } catch (e) {
      console.warn('Failed to initialize rigged pedestrians:', e);
    }
  }

  triggerReactionNear(pos: THREE.Vector3, radius: number, stun = false): number {
    let hit = 0;
    for (const p of this.peds) {
      if (p.root.position.distanceTo(pos) < radius) {
        if (stun) {
          p.stunTimer = 2.6;
          p.retreatTimer = 5.0;
        } else {
          p.retreatTimer = 4.0;
        }
        hit++;
      }
    }
    return hit;
  }

  update(dt: number, weather: WeatherMode, visible: boolean): void {
    this.group.visible = visible;
    if (!visible) return;
    const weatherSpeedMult = weather === 'rain' ? 1.55 : 1.0;

    for (const p of this.peds) {
      if (p.stunTimer > 0) {
        p.stunTimer -= dt;
        p.root.rotation.y += dt * 4.0;
        if (p.action) p.action.setEffectiveTimeScale(0.15);
        p.mixer.update(dt);
        continue;
      }

      if (p.isChatting && p.retreatTimer <= 0) {
        if (p.action) p.action.setEffectiveTimeScale(0.2);
        p.mixer.update(dt);
        continue;
      }

      const spd = p.speed * weatherSpeedMult * (p.retreatTimer > 0 ? 2.1 : 1.0);
      if (p.retreatTimer > 0) p.retreatTimer -= dt;

      if (p.axis === 'z') {
        p.root.position.z += p.dir * spd * dt;
        if (p.root.position.z > p.maxCoord || p.root.position.z < p.minCoord) p.dir *= -1;
        p.root.rotation.y = p.dir > 0 ? 0 : Math.PI;
      } else {
        p.root.position.x += p.dir * spd * dt;
        if (p.root.position.x > p.maxCoord || p.root.position.x < p.minCoord) p.dir *= -1;
        p.root.rotation.y = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }

      if (p.action) p.action.setEffectiveTimeScale(spd / 1.35);
      p.mixer.update(dt);
    }
  }
}
