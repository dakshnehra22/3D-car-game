import * as THREE from 'three';
import { loadGLTF } from '../core/assets';
import { ROAD_COORDS, type TrafficSignalState } from '../world/city';

export interface TrafficVehicle {
  group: THREE.Group;
  specId: string;
  name: string;
  axis: 'x' | 'z';
  lane: number;
  dir: number;
  speed: number;
  isEmergency: boolean;
  sirenRed?: THREE.MeshBasicMaterial;
  sirenBlue?: THREE.MeshBasicMaterial;
}

const POOL: Array<{ id: string; specId: string; name: string; url: string; len: number; emergency?: boolean }> = [
  { id: 'sedan', specId: 'metro_sedan', name: 'Metro Sedan', url: './models/vehicles/sedan.glb', len: 4.3 },
  { id: 'coupe', specId: 'pulse_coupe', name: 'Pulse EV GT', url: './models/vehicles/coupe.glb', len: 4.2 },
  { id: 'taxi', specId: 'city_taxi', name: 'Metro Taxi', url: './models/vehicles/taxi.glb', len: 4.35 },
  { id: 'suv', specId: 'titan_suv', name: 'Titan SUV', url: './models/vehicles/suv.glb', len: 4.8 },
  { id: 'pickup', specId: 'ridge_pickup', name: 'Ridge Pickup', url: './models/vehicles/pickup.glb', len: 5.1 },
  { id: 'truck', specId: 'hauler_truck', name: 'City Hauler', url: './models/vehicles/truck.glb', len: 6.1 },
  { id: 'ambulance', specId: 'medic_van', name: 'City Ambulance', url: './models/vehicles/ambulance.glb', len: 5.4, emergency: true },
  { id: 'firetruck', specId: 'fire_engine', name: 'Rescue Fire Engine', url: './models/vehicles/firetruck.glb', len: 6.6, emergency: true },
  { id: 'bus', specId: 'metro_sedan', name: 'Metro Bus', url: './models/vehicles/bus.glb', len: 7.4 },
];

export class TrafficSystem {
  readonly vehicles: TrafficVehicle[] = [];
  private group = new THREE.Group();
  private started = false;

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.group);
    void this.init(24);
  }

  async init(count = 24): Promise<void> {
    if (this.started) return;
    this.started = true;
    const loadedMap = new Map<string, THREE.Object3D>();
    await Promise.all(
      POOL.map(async (p) => {
        try {
          const gltf = await loadGLTF(p.url);
          loadedMap.set(p.id, gltf.scene);
        } catch {
          // skip
        }
      }),
    );

    const usable = POOL.filter((p) => loadedMap.has(p.id));
    if (!usable.length) return;

    for (let i = 0; i < count; i++) {
      const def = usable[i % usable.length];
      const src = loadedMap.get(def.id)!;
      const g = new THREE.Group();
      const clone = src.clone(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scale = def.len / Math.max(0.1, Math.max(size.x, size.z));
      clone.scale.setScalar(scale);
      const box2 = new THREE.Box3().setFromObject(clone);
      const c2 = new THREE.Vector3();
      box2.getCenter(c2);
      clone.position.set(-c2.x, -box2.min.y, -c2.z);
      clone.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = i < 12;
          o.receiveShadow = true;
        }
      });
      g.add(clone);

      let sirenRed: THREE.MeshBasicMaterial | undefined;
      let sirenBlue: THREE.MeshBasicMaterial | undefined;
      if (def.emergency) {
        sirenRed = new THREE.MeshBasicMaterial({ color: 0xff1e38 });
        sirenBlue = new THREE.MeshBasicMaterial({ color: 0x1e7dff });
        const bY = def.id === 'firetruck' ? 2.6 : 2.18;
        const lr = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.25), sirenRed);
        lr.position.set(-0.32, bY, 0);
        const lb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.25), sirenBlue);
        lb.position.set(0.32, bY, 0);
        g.add(lr, lb);
      }

      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const road = ROAD_COORDS[(i % 5) + 1];
      const dir = i % 4 < 2 ? 1 : -1;
      const laneOffset = dir * 4.2;
      const posAlong = ((i * 53) % 340) - 170;

      if (axis === 'z') {
        g.position.set(road + laneOffset, 0, posAlong);
        g.rotation.y = dir > 0 ? 0 : Math.PI;
      } else {
        g.position.set(posAlong, 0, road - laneOffset);
        g.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }

      this.group.add(g);
      this.vehicles.push({
        group: g,
        specId: def.specId,
        name: def.name,
        axis,
        lane: road,
        dir,
        speed: 7,
        isEmergency: !!def.emergency,
        sirenRed,
        sirenBlue,
      });
    }
  }

  collides(x: number, z: number): boolean {
    for (const v of this.vehicles) {
      if (!v.group.visible) continue;
      if (Math.abs(v.group.position.x - x) < 1.95 && Math.abs(v.group.position.z - z) < 3.4) return true;
    }
    return false;
  }

  findNearbyVehicle(pos: THREE.Vector3, maxDist = 4.6): TrafficVehicle | null {
    let best: TrafficVehicle | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      if (!v.group.visible) continue;
      const d = v.group.position.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  respawnVehicle(v: TrafficVehicle): void {
    const pos = v.dir > 0 ? -195 : 195;
    if (v.axis === 'z') v.group.position.z = pos;
    else v.group.position.x = pos;
    v.group.visible = true;
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3, signals: TrafficSignalState, visible: boolean): void {
    this.group.visible = visible;
    if (!visible) return;
    const flash = Math.floor(elapsed * 7) % 2 === 0;

    for (const v of this.vehicles) {
      if (!v.group.visible) continue;
      if (v.isEmergency && v.sirenRed && v.sirenBlue) {
        v.sirenRed.color.setHex(flash ? 0xff1e38 : 0x33040a);
        v.sirenBlue.color.setHex(!flash ? 0x1e7dff : 0x051433);
      }

      const p = v.group.position;
      let targetSpeed = v.isEmergency ? 13 : 9.5;

      // Traffic signal check
      const coord = v.axis === 'z' ? p.z : p.x;
      const isRed = v.axis === 'z' ? signals.nsRed : signals.ewRed;
      if (isRed && !v.isEmergency) {
        const nextInt = Math.ceil((coord * v.dir + 12) / 60) * 60 - 12;
        const stopDist = nextInt - coord * v.dir;
        if (stopDist >= 0 && stopDist < 14) {
          targetSpeed = Math.min(targetSpeed, stopDist * 0.6);
        }
      }

      // Avoid player
      const playerDist = p.distanceTo(playerPos);
      if (playerDist < 11) {
        const forward = v.axis === 'z' ? (playerPos.z - p.z) * v.dir : (playerPos.x - p.x) * v.dir;
        if (forward > 0) targetSpeed = Math.min(targetSpeed, Math.max(0, (forward - 4.5) * 0.9));
      }

      // Avoid same-lane ahead traffic
      for (const o of this.vehicles) {
        if (o === v || o.axis !== v.axis || o.lane !== v.lane || o.dir !== v.dir || !o.group.visible) continue;
        const gap = v.axis === 'z' ? (o.group.position.z - p.z) * v.dir : (o.group.position.x - p.x) * v.dir;
        if (gap > 0 && gap < 16) targetSpeed = Math.min(targetSpeed, Math.max(0, (gap - 6.5) * 0.85));
      }

      v.speed = THREE.MathUtils.lerp(v.speed, targetSpeed, 1 - Math.exp(-3.2 * dt));
      if (v.axis === 'z') {
        p.z += v.dir * v.speed * dt;
        if (Math.abs(p.z) > 205) p.z = -v.dir * 205;
      } else {
        p.x += v.dir * v.speed * dt;
        if (Math.abs(p.x) > 205) p.x = -v.dir * 205;
      }
    }
  }
}
