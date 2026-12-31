import * as THREE from 'three';
import { createGarageFloorTexture, createWoodTexture, createSignTexture } from '../core/textures';
import type { ColliderBox, InteriorId } from '../types';

export interface InteriorActionZone {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: 'exit' | 'modshop' | 'dealership' | 'wardrobe' | 'rest' | 'tv' | 'lights' | 'furniture' | 'coffee' | 'elevator_up' | 'elevator_down' | 'pursuit';
}

export interface InteriorInstance {
  id: InteriorId;
  name: string;
  origin: THREE.Vector3;
  spawn: THREE.Vector3;
  exitReturn: THREE.Vector3;
  group: THREE.Group;
  colliders: ColliderBox[];
  zones: InteriorActionZone[];
  lights: THREE.Light[];
  turntable?: THREE.Object3D;
  tvScreen?: THREE.Mesh;
  furnitureAccentMeshes?: THREE.Mesh[];
  lightsOn: boolean;
  tvOn: boolean;
}

export class InteriorManager {
  readonly interiors = new Map<InteriorId, InteriorInstance>();
  activeId: InteriorId | null = null;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.buildHouse(new THREE.Vector3(1200, 0, 0));
    this.buildGarage(new THREE.Vector3(1400, 0, 0));
    this.buildDealership(new THREE.Vector3(1600, 0, 0));
    this.buildPolice(new THREE.Vector3(1800, 0, 0));
    this.buildRestaurant(new THREE.Vector3(2000, 0, 0));
    this.buildMall(new THREE.Vector3(2200, 0, 0));
    this.buildHotel(new THREE.Vector3(2400, 0, 0));
  }

  private createShell(
    g: THREE.Group,
    origin: THREE.Vector3,
    w: number,
    h: number,
    d: number,
    floorMat: THREE.Material,
    wallMat: THREE.Material,
    ceilMat: THREE.Material,
    colliders: ColliderBox[],
  ): void {
    const add = (bw: number, bh: number, bd: number, lx: number, ly: number, lz: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(origin.x + lx, origin.y + ly, origin.z + lz);
      m.receiveShadow = true;
      m.castShadow = true;
      g.add(m);
      return m;
    };
    add(w, 0.25, d, 0, -0.12, 0, floorMat);
    add(w, 0.25, d, 0, h + 0.12, 0, ceilMat);
    // 4 walls + colliders
    add(w, h, 0.35, 0, h / 2, -d / 2, wallMat);
    add(w, h, 0.35, 0, h / 2, d / 2, wallMat);
    add(0.35, h, d, -w / 2, h / 2, 0, wallMat);
    add(0.35, h, d, w / 2, h / 2, 0, wallMat);

    colliders.push({ x: origin.x, z: origin.z - d / 2, hw: w / 2, hd: 0.55 });
    colliders.push({ x: origin.x, z: origin.z + d / 2, hw: w / 2, hd: 0.55 });
    colliders.push({ x: origin.x - w / 2, z: origin.z, hw: 0.55, hd: d / 2 });
    colliders.push({ x: origin.x + w / 2, z: origin.z, hw: 0.55, hd: d / 2 });
  }

  private addZoneRing(g: THREE.Group, x: number, y: number, z: number, color: number): void {
    const r = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.9, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
    );
    r.rotation.x = -Math.PI / 2;
    r.position.set(x, y + 0.04, z);
    g.add(r);
  }

  private buildHouse(origin: THREE.Vector3): void {
    const g = new THREE.Group();
    g.visible = false;
    const colliders: ColliderBox[] = [];
    const zones: InteriorActionZone[] = [];
    const lights: THREE.Light[] = [];
    const furnitureAccentMeshes: THREE.Mesh[] = [];

    const wood = new THREE.MeshStandardMaterial({ map: createWoodTexture(5, 5, false), roughness: 0.65 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xe6e0d6, roughness: 0.85 });
    const ceil = new THREE.MeshStandardMaterial({ color: 0xf4f1ec, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x222832, roughness: 0.5, metalness: 0.3 });
    const accent = new THREE.MeshStandardMaterial({ color: 0x3b6e8c, roughness: 0.72 });

    this.createShell(g, origin, 22, 4.4, 18, wood, wall, ceil, colliders);

    const addBox = (w: number, h: number, d: number, lx: number, ly: number, lz: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(origin.x + lx, origin.y + ly, origin.z + lz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    // Living room sofa, rug, coffee table & interactive TV
    const sofa = addBox(4.2, 0.85, 1.4, -4.5, 0.43, 1.5, accent);
    addBox(4.2, 0.65, 0.25, -4.5, 1.05, 2.08, accent);
    furnitureAccentMeshes.push(sofa);
    addBox(2.4, 0.42, 1.2, -4.5, 0.21, -1.0, new THREE.MeshStandardMaterial({ map: createWoodTexture(1, 1, true), roughness: 0.6 }));
    addBox(4.6, 0.04, 3.4, -4.5, 0.02, -0.3, new THREE.MeshStandardMaterial({ color: 0x454e5c, roughness: 0.95 }));
    // TV stand & interactive screen
    addBox(3.6, 0.55, 0.55, -4.5, 0.28, -7.8, dark);
    const tvScreen = addBox(3.1, 1.7, 0.08, -4.5, 1.75, -7.8, new THREE.MeshStandardMaterial({ color: 0x0c1118, emissive: 0x2a6699, emissiveIntensity: 0.9, roughness: 0.1 }));

    // Kitchen island & counter
    addBox(6.2, 0.95, 1.0, 5.8, 0.48, -7.9, new THREE.MeshStandardMaterial({ color: 0xf0f2f5, roughness: 0.35 }));
    addBox(3.2, 0.95, 1.2, 5.8, 0.48, -4.6, dark);
    addBox(1.1, 2.1, 1.0, 9.6, 1.05, -7.8, new THREE.MeshStandardMaterial({ color: 0xbac2cc, metalness: 0.75, roughness: 0.28 }));

    // Bedroom partition, bed & wardrobe
    addBox(0.25, 4.4, 8.2, 1.5, 2.2, 4.2, wall);
    addBox(3.2, 0.62, 2.6, 7.6, 0.31, 4.8, new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.9 }));
    const blanket = addBox(3.3, 0.2, 1.8, 7.6, 0.64, 5.3, accent);
    furnitureAccentMeshes.push(blanket);
    addBox(2.4, 2.3, 0.75, 4.2, 1.15, 8.2, dark);

    // Bathroom vanity + glass shower frame
    addBox(1.8, 0.85, 0.75, -9.2, 0.43, -7.8, whiteMat());
    addBox(2.4, 2.2, 0.1, -9.2, 1.1, -4.2, new THREE.MeshPhysicalMaterial({ color: 0x99cfe8, transparent: true, opacity: 0.38, roughness: 0.08 }));

    // Balcony window door view (poster city skyline glow)
    const balconySign = createSignTexture('NIGHT CIRCUIT BAY', 'BALCONY VIEW', '#0a1426', '#9fd2ff', '#ff365f');
    addBox(7.2, 2.6, 0.15, -4.5, 2.0, -8.7, new THREE.MeshBasicMaterial({ map: balconySign }));

    // Interior lights
    for (const [lx, lz, col] of [[-4.5, -1, 0xffdfb8], [5.8, -5, 0xeef5ff], [6.5, 5, 0xffd19e]] as Array<[number, number, number]>) {
      const pl = new THREE.PointLight(col, 24, 18, 1.5);
      pl.position.set(origin.x + lx, origin.y + 3.6, origin.z + lz);
      g.add(pl);
      lights.push(pl);
    }

    // Door exit frame
    addBox(1.8, 2.6, 0.25, -4.5, 1.3, 8.7, dark);

    // Interactive Zones
    zones.push({ id: 'house_exit', label: 'E · Exit to Street', x: origin.x - 4.5, y: 0, z: origin.z + 7.2, radius: 2.3, kind: 'exit' });
    zones.push({ id: 'house_tv', label: 'E · Toggle TV', x: origin.x - 4.5, y: 0, z: origin.z - 5.2, radius: 2.4, kind: 'tv' });
    zones.push({ id: 'house_rest', label: 'E · Rest (Heal & Advance Time)', x: origin.x + 6.5, y: 0, z: origin.z + 3.8, radius: 2.5, kind: 'rest' });
    zones.push({ id: 'house_wardrobe', label: 'E · Open Wardrobe (Customize)', x: origin.x + 4.2, y: 0, z: origin.z + 6.8, radius: 2.3, kind: 'wardrobe' });
    zones.push({ id: 'house_lights', label: 'E · Toggle House Lights', x: origin.x - 1.2, y: 0, z: origin.z + 6.5, radius: 2.1, kind: 'lights' });
    zones.push({ id: 'house_furniture', label: 'E · Cycle Furniture Style', x: origin.x + 2.0, y: 0, z: origin.z - 2.2, radius: 2.4, kind: 'furniture' });

    for (const z of zones) this.addZoneRing(g, z.x, z.y, z.z, z.kind === 'exit' ? 0x10b981 : 0x38bdf8);

    this.scene.add(g);
    this.interiors.set('house', {
      id: 'house',
      name: 'Your Villa',
      origin,
      spawn: new THREE.Vector3(origin.x - 4.5, 0, origin.z + 5.0),
      exitReturn: new THREE.Vector3(-90, 0.2, -18.5),
      group: g,
      colliders,
      zones,
      lights,
      tvScreen,
      furnitureAccentMeshes,
      lightsOn: true,
      tvOn: true,
    });
  }

  private buildGarage(origin: THREE.Vector3): void {
    const g = new THREE.Group();
    g.visible = false;
    const colliders: ColliderBox[] = [];
    const zones: InteriorActionZone[] = [];
    const lights: THREE.Light[] = [];

    const floorPBR = createGarageFloorTexture(6, 6);
    const floor = new THREE.MeshStandardMaterial({
      map: floorPBR.map,
      normalMap: floorPBR.normalMap,
      roughnessMap: floorPBR.roughnessMap,
      roughness: 0.45,
      metalness: 0.25,
    });
    const wall = new THREE.MeshStandardMaterial({ color: 0x1c212b, roughness: 0.72, metalness: 0.2 });
    const ceil = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.8 });
    this.createShell(g, origin, 24, 6.2, 22, floor, wall, ceil, colliders);

    // Overhead neon arch light tubes
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xff365f });
    for (const z of [-6, 0, 6]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(10, 0.16, 0.22), tubeMat);
      bar.position.set(origin.x, origin.y + 5.4, origin.z + z);
      g.add(bar);
    }

    // Vehicle rotating turntable platform
    const turntable = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.5, 0.18, 40),
      new THREE.MeshStandardMaterial({ color: 0x171b24, metalness: 0.65, roughness: 0.22 }),
    );
    turntable.position.set(origin.x, origin.y + 0.09, origin.z);
    g.add(turntable);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 2.4),
      new THREE.MeshBasicMaterial({ map: createSignTexture('NIGHT CIRCUIT GARAGE', 'VEHICLE MODIFICATION BAY', '#0d1018', '#fff', '#ff365f') }),
    );
    sign.position.set(origin.x, origin.y + 3.8, origin.z - 10.7);
    g.add(sign);

    const pl1 = new THREE.PointLight(0xffffff, 55, 28, 1.3);
    pl1.position.set(origin.x, origin.y + 5.2, origin.z);
    const pl2 = new THREE.PointLight(0xff365f, 22, 22, 1.4);
    pl2.position.set(origin.x - 8, origin.y + 3.6, origin.z - 6);
    const pl3 = new THREE.PointLight(0x22d3ee, 22, 22, 1.4);
    pl3.position.set(origin.x + 8, origin.y + 3.6, origin.z - 6);
    g.add(pl1, pl2, pl3);
    lights.push(pl1, pl2, pl3);

    zones.push({ id: 'garage_mod', label: 'E · Open Modification Shop', x: origin.x, y: 0, z: origin.z + 3.6, radius: 4.0, kind: 'modshop' });
    zones.push({ id: 'garage_exit', label: 'E · Exit to Street', x: origin.x, y: 0, z: origin.z + 9.2, radius: 2.5, kind: 'exit' });
    for (const z of zones) this.addZoneRing(g, z.x, z.y, z.z, z.kind === 'exit' ? 0x10b981 : 0xff365f);

    this.scene.add(g);
    this.interiors.set('garage', {
      id: 'garage',
      name: 'Mod Shop Garage',
      origin,
      spawn: new THREE.Vector3(origin.x, 0, origin.z + 6.5),
      exitReturn: new THREE.Vector3(69.5, 0.2, 23),
      group: g,
      colliders,
      zones,
      lights,
      turntable,
      lightsOn: true,
      tvOn: false,
    });
  }

  private buildDealership(origin: THREE.Vector3): void {
    const g = new THREE.Group();
    g.visible = false;
    const colliders: ColliderBox[] = [];
    const zones: InteriorActionZone[] = [];
    const lights: THREE.Light[] = [];

    const floor = new THREE.MeshStandardMaterial({ color: 0xe6eaf0, roughness: 0.22, metalness: 0.15 });
    const wall = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const ceil = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
    this.createShell(g, origin, 26, 6.0, 20, floor, wall, ceil, colliders);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 2.5),
      new THREE.MeshBasicMaterial({ map: createSignTexture('APEX MOTORS', 'EXOTIC & DAILY SHOWROOM', '#0f172a', '#ffffff', '#38bdf8') }),
    );
    sign.position.set(origin.x, origin.y + 3.8, origin.z - 9.7);
    g.add(sign);

    // Reception desk
    const desk = new THREE.Mesh(new THREE.BoxGeometry(5, 1.05, 1.4), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 }));
    desk.position.set(origin.x - 7, 0.52, origin.z - 5.5);
    g.add(desk);

    const pl = new THREE.PointLight(0xeef6ff, 65, 32, 1.2);
    pl.position.set(origin.x, origin.y + 5.2, origin.z);
    g.add(pl);
    lights.push(pl);

    zones.push({ id: 'dealer_shop', label: 'E · Browse & Buy Vehicles', x: origin.x, y: 0, z: origin.z - 2.0, radius: 4.0, kind: 'dealership' });
    zones.push({ id: 'dealer_exit', label: 'E · Exit to Street', x: origin.x, y: 0, z: origin.z + 8.0, radius: 2.5, kind: 'exit' });
    for (const z of zones) this.addZoneRing(g, z.x, z.y, z.z, z.kind === 'exit' ? 0x10b981 : 0x38bdf8);

    this.scene.add(g);
    this.interiors.set('dealership', {
      id: 'dealership',
      name: 'Apex Dealership',
      origin,
      spawn: new THREE.Vector3(origin.x, 0, origin.z + 5.2),
      exitReturn: new THREE.Vector3(94, 0.2, 50.5),
      group: g,
      colliders,
      zones,
      lights,
      lightsOn: true,
      tvOn: false,
    });
  }

  private buildPolice(origin: THREE.Vector3): void {
    const g = new THREE.Group();
    g.visible = false;
    const colliders: ColliderBox[] = [];
    const zones: InteriorActionZone[] = [];
    const lights: THREE.Light[] = [];

    const floor = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.45 });
    const wall = new THREE.MeshStandardMaterial({ color: 0x263246, roughness: 0.72 });
    const ceil = new THREE.MeshStandardMaterial({ color: 0xdbe2ec, roughness: 0.9 });
    this.createShell(g, origin, 22, 4.8, 18, floor, wall, ceil, colliders);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 2.2),
      new THREE.MeshBasicMaterial({ map: createSignTexture('METRO POLICE HQ', 'DISPATCH & PATROL DESK', '#0c162b', '#ffffff', '#3b82f6') }),
    );
    sign.position.set(origin.x, origin.y + 3.2, origin.z - 8.7);
    g.add(sign);

    const desk = new THREE.Mesh(new THREE.BoxGeometry(6, 1.1, 1.4), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    desk.position.set(origin.x, 0.55, origin.z - 3.5);
    g.add(desk);

    const pl = new THREE.PointLight(0xcfe4ff, 40, 26, 1.3);
    pl.position.set(origin.x, origin.y + 4.1, origin.z);
    g.add(pl);
    lights.push(pl);

    zones.push({ id: 'police_event', label: 'E · Start Pursuit Challenge', x: origin.x, y: 0, z: origin.z - 1.2, radius: 2.8, kind: 'pursuit' });
    zones.push({ id: 'police_exit', label: 'E · Exit to Street', x: origin.x, y: 0, z: origin.z + 7.2, radius: 2.5, kind: 'exit' });
    for (const z of zones) this.addZoneRing(g, z.x, z.y, z.z, z.kind === 'exit' ? 0x10b981 : 0x3b82f6);

    this.scene.add(g);
    this.interiors.set('police', {
      id: 'police',
      name: 'Police HQ',
      origin,
      spawn: new THREE.Vector3(origin.x, 0, origin.z + 4.8),
      exitReturn: new THREE.Vector3(81, 0.2, -11.0),
      group: g,
      colliders,
      zones,
      lights,
      lightsOn: true,
      tvOn: false,
    });
  }

  private buildRestaurant(origin: THREE.Vector3): void {
    const g = new THREE.Group();
    g.visible = false;
    const colliders: ColliderBox[] = [];
    const zones: InteriorActionZone[] = [];
    const lights: THREE.Light[] = [];

    const floor = new THREE.MeshStandardMaterial({ map: createWoodTexture(5, 5, true), roughness: 0.6 });
    const wall = new THREE.MeshStandardMaterial({ color: 0x3b2c24, roughness: 0.8 });
    const ceil = new THREE.MeshStandardMaterial({ color: 0x211915, roughness: 0.85 });
    this.createShell(g, origin, 20, 4.4, 16, floor, wall, ceil, colliders);

    const counter = new THREE.Mesh(new THREE.BoxGeometry(8, 1.05, 1.2), new THREE.MeshStandardMaterial({ color: 0x6b4c35, roughness: 0.5 }));
    counter.position.set(origin.x, 0.52, origin.z - 5.2);
    g.add(counter);

    // Dining tables
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x8f6646, roughness: 0.55 });
    for (const [tx, tz] of [[-5, 0], [5, 0], [-5, 3.8], [5, 3.8]]) {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.08, 16), tableMat);
      top.position.set(origin.x + tx, 0.78, origin.z + tz);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.25, 0.78, 10), new THREE.MeshStandardMaterial({ color: 0x1a1d24 }));
      leg.position.set(origin.x + tx, 0.39, origin.z + tz);
      g.add(top, leg);
    }

    const pl = new THREE.PointLight(0xffcb8c, 36, 22, 1.3);
    pl.position.set(origin.x, origin.y + 3.6, origin.z);
    g.add(pl);
    lights.push(pl);

    zones.push({ id: 'bistro_coffee', label: 'E · Espresso & Meal ($25 · Full Health)', x: origin.x, y: 0, z: origin.z - 3.2, radius: 2.6, kind: 'coffee' });
    zones.push({ id: 'bistro_exit', label: 'E · Exit to Street', x: origin.x, y: 0, z: origin.z + 6.3, radius: 2.4, kind: 'exit' });
    for (const z of zones) this.addZoneRing(g, z.x, z.y, z.z, z.kind === 'exit' ? 0x10b981 : 0xf59e0b);

    this.scene.add(g);
    this.interiors.set('restaurant', {
      id: 'restaurant',
      name: 'Night Bistro',
      origin,
      spawn: new THREE.Vector3(origin.x, 0, origin.z + 4.0),
      exitReturn: new THREE.Vector3(-28, 0.2, 38.2),
      group: g,
      colliders,
      zones,
      lights,
      lightsOn: true,
      tvOn: false,
    });
  }

  private buildMall(origin: THREE.Vector3): void {
    const g = new THREE.Group();
    g.visible = false;
    const colliders: ColliderBox[] = [];
    const zones: InteriorActionZone[] = [];
    const lights: THREE.Light[] = [];

    const floor = new THREE.MeshStandardMaterial({ color: 0xdce2eb, roughness: 0.3, metalness: 0.08 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 });
    const ceil = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.22 });
    this.createShell(g, origin, 28, 9.2, 24, floor, wall, ceil, colliders);

    // Second-floor mezzanine balcony at y = 4.4
    const mezz = new THREE.Mesh(new THREE.BoxGeometry(27.4, 0.35, 8.5), floor);
    mezz.position.set(origin.x, origin.y + 4.4, origin.z - 7.4);
    g.add(mezz);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(27.4, 1.0, 0.14), new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.45 }));
    rail.position.set(origin.x, origin.y + 5.1, origin.z - 3.2);
    g.add(rail);

    // Boutique signage
    const shopSign = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 2.4),
      new THREE.MeshBasicMaterial({ map: createSignTexture('METRO MALL', 'LEVEL 1 & 2 ATRIUM', '#0c1829', '#ffffff', '#22d3ee') }),
    );
    shopSign.position.set(origin.x, origin.y + 6.9, origin.z - 11.7);
    g.add(shopSign);

    const fountain = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.65, 24), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
    fountain.position.set(origin.x, origin.y + 0.32, origin.z + 1.5);
    g.add(fountain);
    const water = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.1 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(origin.x, origin.y + 0.67, origin.z + 1.5);
    g.add(water);

    const pl1 = new THREE.PointLight(0xffffff, 75, 42, 1.1);
    pl1.position.set(origin.x, origin.y + 8.0, origin.z);
    g.add(pl1);
    lights.push(pl1);

    zones.push({ id: 'mall_elev_up', label: 'E · Elevator to Level 2', x: origin.x + 10.2, y: 0, z: origin.z - 5.2, radius: 2.4, kind: 'elevator_up' });
    zones.push({ id: 'mall_elev_down', label: 'E · Elevator to Ground Floor', x: origin.x + 10.2, y: 4.58, z: origin.z - 5.2, radius: 2.4, kind: 'elevator_down' });
    zones.push({ id: 'mall_wardrobe', label: 'E · Boutique Outfit Changer', x: origin.x - 7.5, y: 4.58, z: origin.z - 6.8, radius: 2.5, kind: 'wardrobe' });
    zones.push({ id: 'mall_exit', label: 'E · Exit to Street', x: origin.x, y: 0, z: origin.z + 10.0, radius: 2.6, kind: 'exit' });
    for (const z of zones) this.addZoneRing(g, z.x, z.y, z.z, z.kind === 'exit' ? 0x10b981 : 0x22d3ee);

    this.scene.add(g);
    this.interiors.set('mall', {
      id: 'mall',
      name: 'Metro Mall',
      origin,
      spawn: new THREE.Vector3(origin.x, 0, origin.z + 7.2),
      exitReturn: new THREE.Vector3(34, 0.2, 50.2),
      group: g,
      colliders,
      zones,
      lights,
      lightsOn: true,
      tvOn: false,
    });
  }

  private buildHotel(origin: THREE.Vector3): void {
    const g = new THREE.Group();
    g.visible = false;
    const colliders: ColliderBox[] = [];
    const zones: InteriorActionZone[] = [];
    const lights: THREE.Light[] = [];

    const floor = new THREE.MeshStandardMaterial({ color: 0x2e2624, roughness: 0.25, metalness: 0.15 });
    const wall = new THREE.MeshStandardMaterial({ color: 0x3b312d, roughness: 0.65 });
    const ceil = new THREE.MeshStandardMaterial({ color: 0x241d1b, roughness: 0.8 });
    this.createShell(g, origin, 24, 6.2, 20, floor, wall, ceil, colliders);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 2.4),
      new THREE.MeshBasicMaterial({ map: createSignTexture('GRAND HOTEL', 'LOBBY & REST SUITE', '#1b1411', '#fff8eb', '#ffc857') }),
    );
    sign.position.set(origin.x, origin.y + 3.9, origin.z - 9.7);
    g.add(sign);

    const desk = new THREE.Mesh(new THREE.BoxGeometry(7, 1.1, 1.4), new THREE.MeshStandardMaterial({ color: 0x785028, roughness: 0.35 }));
    desk.position.set(origin.x, 0.55, origin.z - 4.6);
    g.add(desk);

    // Chandelier glow
    const chand = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffe4a8 }),
    );
    chand.position.set(origin.x, origin.y + 5.0, origin.z);
    g.add(chand);

    const pl = new THREE.PointLight(0xffd796, 52, 30, 1.2);
    pl.position.set(origin.x, origin.y + 4.8, origin.z);
    g.add(pl);
    lights.push(pl);

    zones.push({ id: 'hotel_rest', label: 'E · Suite Rest (Full Health & Time)', x: origin.x, y: 0, z: origin.z - 2.2, radius: 2.8, kind: 'rest' });
    zones.push({ id: 'hotel_exit', label: 'E · Exit to Street', x: origin.x, y: 0, z: origin.z + 8.0, radius: 2.5, kind: 'exit' });
    for (const z of zones) this.addZoneRing(g, z.x, z.y, z.z, z.kind === 'exit' ? 0x10b981 : 0xffc857);

    this.scene.add(g);
    this.interiors.set('hotel', {
      id: 'hotel',
      name: 'Grand Hotel',
      origin,
      spawn: new THREE.Vector3(origin.x, 0, origin.z + 5.2),
      exitReturn: new THREE.Vector3(20, 0.2, 31.8),
      group: g,
      colliders,
      zones,
      lights,
      lightsOn: true,
      tvOn: false,
    });
  }

  enter(id: InteriorId): InteriorInstance {
    for (const [k, inst] of this.interiors) {
      inst.group.visible = k === id;
    }
    this.activeId = id;
    return this.interiors.get(id)!;
  }

  exit(): InteriorInstance | null {
    const prev = this.activeId ? this.interiors.get(this.activeId) ?? null : null;
    for (const inst of this.interiors.values()) inst.group.visible = false;
    this.activeId = null;
    return prev;
  }

  get active(): InteriorInstance | null {
    return this.activeId ? this.interiors.get(this.activeId) ?? null : null;
  }

  applyFurnitureStyle(style: 'modern' | 'warm' | 'minimal'): void {
    const house = this.interiors.get('house');
    if (!house?.furnitureAccentMeshes) return;
    const col = style === 'modern' ? 0x3b6e8c : style === 'warm' ? 0xb45309 : 0x6b7280;
    for (const m of house.furnitureAccentMeshes) {
      (m.material as THREE.MeshStandardMaterial).color.setHex(col);
    }
  }

  update(dt: number): void {
    const garage = this.interiors.get('garage');
    if (garage?.group.visible && garage.turntable) {
      garage.turntable.rotation.y += dt * 0.25;
    }
  }
}

function whiteMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
}
