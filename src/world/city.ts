import * as THREE from 'three';
import {
  createAsphaltPBR,
  createBuildingFacadeTexture,
  createGrassPBR,
  createPuddleAlphaTexture,
  createSandPBR,
  createSidewalkPBR,
  createSignTexture,
  createWoodTexture,
} from '../core/textures';
import type { ColliderBox, POIMarker } from '../types';

export type SurfaceType = 'asphalt' | 'grass' | 'sand' | 'wood' | 'water';

export interface BenchSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface StuntRamp {
  x: number;
  z: number;
  hw: number;
  length: number;
  height: number;
  dirZ: number; // +1 ramps up going +Z, -1 going -Z
}

export interface TrafficSignalState {
  phase: number;
  nsRed: boolean;
  ewRed: boolean;
  update(dt: number, dayFactor: number): void;
}

export interface CityWorld {
  group: THREE.Group;
  colliders: ColliderBox[];
  pois: POIMarker[];
  benches: BenchSpot[];
  ramps: StuntRamp[];
  puddleMeshes: THREE.Mesh[];
  lampLights: THREE.PointLight[];
  lampBulbs: THREE.MeshStandardMaterial;
  signals: TrafficSignalState;
  facadeEmissiveMaterials: THREE.MeshStandardMaterial[];
  fountainWater: THREE.Mesh;
  arenaTargets: THREE.Group[];
  parkingSpot: { x: number; z: number; yaw: number };
  getGroundHeight(x: number, z: number): number;
  getSurface(x: number, z: number): SurfaceType;
  isInWater(x: number, z: number): boolean;
  update(dt: number, elapsed: number, dayFactor: number, rainVisible: boolean): void;
}

export const ROAD_COORDS = [-180, -120, -60, 0, 60, 120, 180];
const ROAD_HALF = 9;
const WORLD_HALF = 222;

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildCity(scene: THREE.Scene): CityWorld {
  const group = new THREE.Group();
  scene.add(group);
  const colliders: ColliderBox[] = [];
  const pois: POIMarker[] = [];
  const benches: BenchSpot[] = [];
  const ramps: StuntRamp[] = [];
  const puddleMeshes: THREE.Mesh[] = [];
  const lampLights: THREE.PointLight[] = [];
  const facadeEmissiveMaterials: THREE.MeshStandardMaterial[] = [];
  const arenaTargets: THREE.Group[] = [];
  const rng = makeRng(202606);

  // --- Shared PBR textures & materials ---
  const asphaltNS = createAsphaltPBR(2, 26);
  const asphaltEW = createAsphaltPBR(26, 2);
  const sidewalkPBR = createSidewalkPBR(8, 8);
  const grassPBR = createGrassPBR(10, 10);
  const sandPBR = createSandPBR(18, 4);
  const woodTex = createWoodTexture(12, 3, false);
  const puddleAlpha = createPuddleAlphaTexture();

  const roadMatNS = new THREE.MeshStandardMaterial({
    map: asphaltNS.map,
    normalMap: asphaltNS.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: asphaltNS.roughnessMap,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  const roadMatEW = new THREE.MeshStandardMaterial({
    map: asphaltEW.map,
    normalMap: asphaltEW.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: asphaltEW.roughnessMap,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkPBR.map,
    normalMap: sidewalkPBR.normalMap,
    roughnessMap: sidewalkPBR.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassPBR.map,
    normalMap: grassPBR.normalMap,
    roughnessMap: grassPBR.roughnessMap,
    roughness: 0.95,
    metalness: 0,
  });
  const sandMat = new THREE.MeshStandardMaterial({
    map: sandPBR.map,
    normalMap: sandPBR.normalMap,
    roughnessMap: sandPBR.roughnessMap,
    roughness: 0.96,
    metalness: 0,
  });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82, metalness: 0 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x262d38, metalness: 0.72, roughness: 0.38 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x6f7580, roughness: 0.9, metalness: 0.04 });
  const whiteTrim = new THREE.MeshStandardMaterial({ color: 0xd8dce2, roughness: 0.75, metalness: 0.05 });
  const stripeYellow = new THREE.MeshStandardMaterial({ color: 0xd9b343, roughness: 0.85, metalness: 0 });
  const stripeWhite = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.85, metalness: 0 });
  const lampBulbs = new THREE.MeshStandardMaterial({
    color: 0xffe4b5,
    emissive: 0xffc67a,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const glassRail = new THREE.MeshPhysicalMaterial({
    color: 0x7cb8e0,
    transparent: true,
    opacity: 0.45,
    roughness: 0.08,
    metalness: 0.2,
  });
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: 0x101826,
    alphaMap: puddleAlpha,
    transparent: true,
    opacity: 0.68,
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
  });

  const makeFacade = (variant: 'glass' | 'brick' | 'modern' | 'concrete' | 'hotel' | 'residential', seed: number) => {
    const tex = createBuildingFacadeTexture(variant, seed);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      emissiveMap: tex.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.68,
      roughnessMap: tex.roughnessMap,
      roughness: variant === 'glass' ? 0.28 : 0.65,
      metalness: variant === 'glass' ? 0.52 : 0.12,
    });
    facadeEmissiveMaterials.push(mat);
    return mat;
  };
  const facadeGlass = makeFacade('glass', 11);
  const facadeGlassBlue = makeFacade('glass', 29);
  facadeGlassBlue.color.setHex(0xb8d5f2);
  const facadeModern = makeFacade('modern', 43);
  const facadeBrick = makeFacade('brick', 57);
  const facadeHotel = makeFacade('hotel', 71);
  const facadeRes = makeFacade('residential', 83);
  const facadeConc = makeFacade('concrete', 97);

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    shadow = true,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // --- Base ground, beach & promenade ---
  const baseGround = new THREE.Mesh(new THREE.BoxGeometry(900, 1.0, 560), grassMat);
  baseGround.position.set(0, -0.58, -50);
  baseGround.receiveShadow = true;
  group.add(baseGround);

  // Sandy beach strip south of road z = 180
  const beach = new THREE.Mesh(new THREE.BoxGeometry(900, 0.4, 52), sandMat);
  beach.position.set(0, -0.22, 214);
  beach.receiveShadow = true;
  group.add(beach);

  // Gentle slope toward ocean
  const shoreRamp = new THREE.Mesh(new THREE.BoxGeometry(900, 0.3, 24), sandMat);
  shoreRamp.position.set(0, -0.22, 244);
  shoreRamp.rotation.x = 0.04;
  shoreRamp.receiveShadow = true;
  group.add(shoreRamp);

  // Wooden coastal boardwalk
  const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(440, 0.28, 8.5), woodMat);
  boardwalk.position.set(0, 0.06, 196);
  boardwalk.receiveShadow = true;
  group.add(boardwalk);

  // --- Rough PBR Asphalt Road Network ---
  const roadLen = 420;
  for (const r of ROAD_COORDS) {
    // North-South
    const ns = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, roadLen), roadMatNS);
    ns.rotation.x = -Math.PI / 2;
    ns.position.set(r, 0.01, 0);
    ns.receiveShadow = true;
    group.add(ns);

    // East-West
    const ew = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, ROAD_HALF * 2), roadMatEW);
    ew.rotation.x = -Math.PI / 2;
    ew.position.set(0, 0.015, r);
    ew.receiveShadow = true;
    group.add(ew);

    // Double yellow centerlines + dashed white lane lines
    for (let p = -196; p <= 196; p += 10) {
      if (ROAD_COORDS.some((rc) => Math.abs(p - rc) < 11)) continue;
      // NS centerlines & lane markers
      addBox(0.14, 0.02, 4.2, r - 0.18, 0.025, p, stripeYellow, false);
      addBox(0.14, 0.02, 4.2, r + 0.18, 0.025, p, stripeYellow, false);
      addBox(0.1, 0.02, 2.8, r - 4.6, 0.025, p, stripeWhite, false);
      addBox(0.1, 0.02, 2.8, r + 4.6, 0.025, p, stripeWhite, false);
      // EW centerlines & lane markers
      addBox(4.2, 0.02, 0.14, p, 0.025, r - 0.18, stripeYellow, false);
      addBox(4.2, 0.02, 0.14, p, 0.025, r + 0.18, stripeYellow, false);
      addBox(2.8, 0.02, 0.1, p, 0.025, r - 4.6, stripeWhite, false);
      addBox(2.8, 0.02, 0.1, p, 0.025, r + 4.6, stripeWhite, false);
    }
  }

  // Crosswalks at intersections
  for (const rx of ROAD_COORDS) {
    for (const rz of ROAD_COORDS) {
      if (Math.abs(rx) > 120 || Math.abs(rz) > 120) continue;
      for (let s = -6.5; s <= 6.5; s += 2.2) {
        addBox(0.95, 0.02, 2.8, rx + s, 0.028, rz - 10.6, stripeWhite, false);
        addBox(0.95, 0.02, 2.8, rx + s, 0.028, rz + 10.6, stripeWhite, false);
        addBox(2.8, 0.02, 0.95, rx - 10.6, 0.028, rz + s, stripeWhite, false);
        addBox(2.8, 0.02, 0.95, rx + 10.6, 0.028, rz + s, stripeWhite, false);
      }
    }
  }

  // Localized rain puddles (NOT a mirror road!)
  const puddleCoords: Array<[number, number, number, number]> = [
    [5, 18, 3.8, 6.2],
    [-4.5, -24, 3.2, 5.1],
    [64, 22, 3.6, 5.8],
    [-63, 42, 4.0, 4.8],
    [22, 58, 5.5, 3.2],
    [-25, -62, 4.8, 3.5],
    [116, -28, 3.4, 5.2],
    [-124, 26, 3.9, 5.5],
    [4, 88, 3.6, 4.6],
    [62, -92, 4.2, 5.0],
  ];
  for (const [px, pz, pw, pd] of puddleCoords) {
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), puddleMat);
    pm.rotation.x = -Math.PI / 2;
    pm.rotation.z = rng() * Math.PI;
    pm.position.set(px, 0.032, pz);
    group.add(pm);
    puddleMeshes.push(pm);
  }

  // --- Helper: Sculpted non-box buildings ---
  const addSkyscraper = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    mat: THREE.Material,
    accentHex = 0x16bfff,
  ) => {
    // Podium base
    const podH = 4.6;
    addBox(w + 1.4, podH, d + 1.4, cx, podH / 2 + 0.15, cz, concreteMat);
    addBox(w + 1.8, 0.35, d + 1.8, cx, podH + 0.25, cz, darkMetal);
    // Main shaft
    addBox(w, h, d, cx, podH + h / 2, cz, mat);
    // Vertical architectural fins
    for (const s of [-1, 1]) {
      addBox(0.55, h + 1, 0.8, cx + s * (w / 2 + 0.1), podH + h / 2, cz + d / 2, darkMetal);
      addBox(0.55, h + 1, 0.8, cx + s * (w / 2 + 0.1), podH + h / 2, cz - d / 2, darkMetal);
    }
    // Setback upper tier
    const topH = Math.max(5, h * 0.22);
    const topW = w * 0.68;
    const topD = d * 0.68;
    addBox(topW, topH, topD, cx, podH + h + topH / 2, cz, mat);
    addBox(topW + 0.8, 0.5, topD + 0.8, cx, podH + h + topH + 0.2, cz, darkMetal);
    // Crown neon strip + spire
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.6,
    });
    addBox(topW + 0.3, 0.45, topD + 0.3, cx, podH + h + topH - 0.6, cz, accentMat, false);
    if (h > 36) {
      addBox(0.45, 9, 0.45, cx, podH + h + topH + 4.5, cz, darkMetal, false);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff2b4f }),
      );
      beacon.position.set(cx, podH + h + topH + 9.2, cz);
      group.add(beacon);
    }
    colliders.push({ x: cx, z: cz, hw: w / 2 + 1.0, hd: d / 2 + 1.0 });
  };

  const addHouse = (cx: number, cz: number, colorHex: number, facingZ = 1, isPlayer = false) => {
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72, metalness: 0.05 });
    const roofMat = new THREE.MeshStandardMaterial({ color: isPlayer ? 0x262c38 : 0x5c3c31, roughness: 0.82 });
    const w = isPlayer ? 15 : 10.5;
    const d = isPlayer ? 12 : 9;
    const h = isPlayer ? 6.6 : 5.2;
    // Lower + upper cantilevered modern box or gable
    addBox(w, h * 0.55, d, cx, h * 0.275 + 0.2, cz, bodyMat);
    if (isPlayer) {
      // Modern cantilevered villa upper floor + glass balcony + garage wing
      addBox(w * 0.85, h * 0.5, d * 0.85, cx - 1, h * 0.78 + 0.2, cz - 0.6, whiteTrim);
      addBox(w * 0.9, 0.35, d * 0.9, cx - 1, h * 1.04 + 0.2, cz - 0.6, roofMat);
      addBox(w * 0.72, 2.3, 0.25, cx - 1, h * 0.78 + 0.2, cz + facingZ * (d * 0.42 - 0.4), glassRail, false);
      // Balcony railing
      addBox(w * 0.7, 1.05, 0.12, cx - 1, h * 0.55 + 0.75, cz + facingZ * (d * 0.48), glassRail, false);
      // Attached garage door
      addBox(5.2, 3.0, 0.3, cx + 4.4, 1.7, cz + facingZ * (d / 2 + 0.08), darkMetal);
      // Pool patio
      const poolWater = new THREE.Mesh(
        new THREE.PlaneGeometry(7, 4),
        new THREE.MeshPhysicalMaterial({ color: 0x1eaad1, roughness: 0.08, metalness: 0.1, clearcoat: 1 }),
      );
      poolWater.rotation.x = -Math.PI / 2;
      poolWater.position.set(cx - 10, 0.26, cz + 2);
      group.add(poolWater);
      addBox(7.8, 0.12, 4.8, cx - 10, 0.18, cz + 2, whiteTrim, false);
    } else {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.74, 3.2, 4), roofMat);
      roof.position.set(cx, h * 0.55 + 1.8, cz);
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      group.add(roof);
    }
    // Windows & door
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xf4cfa0,
      emissive: 0xffc785,
      emissiveIntensity: 0.5,
      roughness: 0.2,
    });
    facadeEmissiveMaterials.push(winMat);
    addBox(2.2, 1.6, 0.2, cx - 3, 2.0, cz + facingZ * (d / 2 + 0.05), winMat, false);
    addBox(2.2, 1.6, 0.2, cx + 1.5, 2.0, cz + facingZ * (d / 2 + 0.05), winMat, false);
    addBox(1.5, 2.4, 0.22, cx - 0.5, 1.4, cz + facingZ * (d / 2 + 0.06), darkMetal, false);
    colliders.push({ x: cx, z: cz, hw: w / 2 + 0.3, hd: d / 2 + 0.3 });
  };

  const addLandmarkSign = (x: number, y: number, z: number, rotY: number, title: string, sub: string, bg: string, fg: string, accent: string, w = 8, h = 2.4) => {
    const tex = createSignTexture(title, sub, bg, fg, accent);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    group.add(m);
    return m;
  };

  const addDoorMarker = (x: number, z: number, colorHex: number) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.42, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.24, z);
    group.add(ring);
    const glowPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.45, 2.6, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    );
    glowPole.position.set(x, 1.5, z);
    group.add(glowPole);
  };

  // --- Sidewalk blocks (6x6 city blocks inside [-180,180]) ---
  const specialBlocks = new Set([
    '0,0',   // Central Plaza / Grand Hotel & Mall
    '1,0',   // Auto Mod Shop & Dealership
    '1,-1',  // Police HQ & City Hospital
    '-1,0',  // Night Circuit Bistro / Restaurant
    '-2,-1', // Player House & Modern Neighborhood
    '-2,-2', // Central Park
    '2,1',   // Arcade Pulse Arena
    '0,1',   // Open Parking Plaza & Stunt Ramp
  ]);

  for (let bx = -3; bx < 3; bx++) {
    for (let bz = -3; bz < 3; bz++) {
      const cx = bx * 60 + 30;
      const cz = bz * 60 + 30;
      const key = `${bx},${bz}`;

      // Sidewalk pad (grass for central park)
      const padMat = key === '-2,-2' ? grassMat : sidewalkMat;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(42, 0.28, 42), padMat);
      pad.position.set(cx, 0.06, cz);
      pad.receiveShadow = true;
      group.add(pad);

      if (specialBlocks.has(key)) continue;

      if (bx <= -2) {
        // Residential neighborhood
        addHouse(cx - 9, cz - 8, rng() < 0.5 ? 0xd9cfc1 : 0xc6d1db, 1);
        addHouse(cx + 9, cz - 8, rng() < 0.5 ? 0xe0d2c0 : 0xbbc4bd, 1);
        addHouse(cx - 9, cz + 9, rng() < 0.5 ? 0xc2b8a8 : 0xd5c5b8, -1);
        addHouse(cx + 9, cz + 9, rng() < 0.5 ? 0xdad4cb : 0xc8d2da, -1);
      } else if (bx >= -1 && bx <= 1 && bz >= -2 && bz <= 1) {
        // Downtown core skyscrapers
        const accents = [0x18bfff, 0xff2b6d, 0x35e0a1, 0xffb347];
        const facs = [facadeGlass, facadeGlassBlue, facadeModern, facadeHotel];
        for (const ox of [-10, 10]) {
          for (const oz of [-10, 10]) {
            const h = 22 + rng() * 54;
            const w = 13 + rng() * 3.5;
            const d = 13 + rng() * 3.5;
            addSkyscraper(cx + ox, cz + oz, w, d, h, facs[Math.floor(rng() * facs.length)], accents[Math.floor(rng() * accents.length)]);
          }
        }
      } else {
        // Mixed mid-rise apartments, offices, brick lofts
        const facs = [facadeBrick, facadeRes, facadeConc, facadeModern];
        for (const ox of [-10, 10]) {
          for (const oz of [-10, 10]) {
            const h = 11 + rng() * 20;
            addSkyscraper(cx + ox, cz + oz, 14, 13, h, facs[Math.floor(rng() * facs.length)], 0xff9f43);
          }
        }
      }
    }
  }

  // --- SPECIAL BLOCK (0,0): GRAND HOTEL & SHOPPING MALL ---
  // Center cx=30, cz=30
  // Grand Hotel (north half)
  addSkyscraper(20, 21, 16, 13, 38, facadeHotel, 0xffc857);
  addBox(12, 0.5, 4.5, 20, 4.1, 29.2, darkMetal);
  addLandmarkSign(20, 6.2, 27.8, 0, 'GRAND HOTEL', 'LUXURY SUITES · ENTER', '#141926', '#ffffff', '#ffc857', 10, 2.6);
  addDoorMarker(20, 29.8, 0xffc857);
  pois.push({ id: 'hotel', name: 'Grand Hotel', type: 'hotel', x: 20, z: 29.8, color: '#ffc857', enterable: 'hotel', prompt: 'E · Enter Grand Hotel' });

  // Shopping Mall (south half)
  addBox(24, 11.5, 14, 34, 6.0, 40, facadeGlassBlue);
  addBox(25, 0.8, 15, 34, 11.9, 40, darkMetal);
  addBox(10, 4.4, 1.2, 34, 2.4, 47.2, glassRail, false);
  addLandmarkSign(34, 7.6, 47.4, 0, 'METRO MALL', '2 FLOORS · ELEVATOR', '#0d1828', '#ffffff', '#22d3ee', 12, 2.7);
  addDoorMarker(34, 48.2, 0x22d3ee);
  colliders.push({ x: 34, z: 40, hw: 12.2, hd: 7.2 });
  pois.push({ id: 'mall', name: 'Metro Mall', type: 'mall', x: 34, z: 48.2, color: '#22d3ee', enterable: 'mall', prompt: 'E · Enter Metro Mall' });

  // --- SPECIAL BLOCK (1,0): MODIFICATION SHOP GARAGE & DEALERSHIP ---
  // Center cx=90, cz=30
  // Mod Shop Garage (west side, faces road x=60!)
  addBox(15, 6.8, 18, 82, 3.6, 23, concreteMat);
  addBox(15.6, 0.8, 18.6, 82, 7.2, 23, darkMetal);
  addBox(0.35, 4.4, 7.2, 74.4, 2.4, 23, new THREE.MeshStandardMaterial({ color: 0x0a0d14, emissive: 0x162436, emissiveIntensity: 0.4 }), false);
  addBox(0.4, 0.35, 8.2, 74.35, 4.7, 23, new THREE.MeshStandardMaterial({ color: 0xff365f, emissive: 0xff365f, emissiveIntensity: 1.8 }), false);
  addLandmarkSign(74.2, 6.1, 23, -Math.PI / 2, 'MOD SHOP', 'CUSTOM GARAGE · TUNE', '#0f1119', '#ffffff', '#ff365f', 11, 2.4);
  addDoorMarker(71.5, 23, 0xff365f);
  colliders.push({ x: 82, z: 23, hw: 7.7, hd: 9.2 });
  pois.push({ id: 'garage', name: 'Mod Shop Garage', type: 'garage', x: 71.5, z: 23, color: '#ff365f', enterable: 'garage', prompt: 'E · Enter Mod Shop Garage' });

  // Luxury Dealership (south side of block)
  addBox(19, 7.2, 13, 94, 3.8, 41, glassRail);
  addBox(19.6, 0.7, 13.6, 94, 7.6, 41, darkMetal);
  addBox(19.4, 0.4, 13.4, 94, 0.35, 41, whiteTrim, false);
  addLandmarkSign(94, 6.1, 47.7, 0, 'APEX MOTORS', 'DEALERSHIP · BUY CARS', '#101725', '#ffffff', '#38bdf8', 11, 2.4);
  addDoorMarker(94, 48.6, 0x38bdf8);
  colliders.push({ x: 94, z: 41, hw: 9.6, hd: 6.6 });
  pois.push({ id: 'dealership', name: 'Apex Dealership', type: 'dealership', x: 94, z: 48.6, color: '#38bdf8', enterable: 'dealership', prompt: 'E · Enter Dealership' });

  // --- SPECIAL BLOCK (1,-1): POLICE STATION HQ & HOSPITAL ---
  // Center cx=90, cz=-30
  addBox(17, 9.2, 15, 81, 4.8, -22, facadeConc);
  addBox(17.6, 0.7, 15.6, 81, 9.5, -22, darkMetal);
  addBox(17.2, 0.5, 0.4, 81, 4.9, -14.3, new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x2563eb, emissiveIntensity: 1.8 }), false);
  addLandmarkSign(81, 7.4, -14.2, 0, 'POLICE HQ', 'PATROL · DISPATCH', '#0e172a', '#ffffff', '#3b82f6', 10, 2.3);
  addDoorMarker(81, -13.0, 0x3b82f6);
  colliders.push({ x: 81, z: -22, hw: 8.6, hd: 7.7 });
  pois.push({ id: 'police', name: 'Police HQ', type: 'police', x: 81, z: -13.0, color: '#3b82f6', enterable: 'police', prompt: 'E · Enter Police HQ' });

  // City Hospital
  addBox(15, 16, 17, 99, 8.2, -37, whiteTrim);
  addBox(15.6, 0.8, 17.6, 99, 16.4, -37, darkMetal);
  const redCross = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });
  addBox(0.4, 3.6, 1.1, 91.2, 12.2, -37, redCross, false);
  addBox(0.4, 1.1, 3.6, 91.2, 12.2, -37, redCross, false);
  addLandmarkSign(99, 5.2, -28.2, 0, 'CITY HOSPITAL', 'EMERGENCY BAY', '#f4f7fb', '#172033', '#ef4444', 10, 2.1);
  colliders.push({ x: 99, z: -37, hw: 7.7, hd: 8.7 });
  pois.push({ id: 'hospital', name: 'City Hospital', type: 'hospital', x: 99, z: -26.5, color: '#ef4444' });

  // --- SPECIAL BLOCK (-1,0): RESTAURANT / BISTRO ---
  // Center cx=-30, cz=30
  addBox(18, 6.2, 14, -28, 3.3, 25, facadeBrick);
  addBox(18.6, 0.65, 14.6, -28, 6.5, 25, darkMetal);
  // Red striped awning
  addBox(14, 0.45, 3.2, -28, 3.2, 33.4, new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.8 }));
  addLandmarkSign(-28, 5.5, 32.3, 0, 'NIGHT BISTRO', 'CAFE · RESTORE HEALTH', '#1e1612', '#fff7ed', '#f59e0b', 10.5, 2.3);
  addDoorMarker(-28, 36.2, 0xf59e0b);
  colliders.push({ x: -28, z: 25, hw: 9.2, hd: 7.2 });
  pois.push({ id: 'restaurant', name: 'Night Bistro', type: 'restaurant', x: -28, z: 36.2, color: '#f59e0b', enterable: 'restaurant', prompt: 'E · Enter Night Bistro' });
  // Companion office tower
  addSkyscraper(-36, 42, 12, 10, 26, facadeModern, 0xa855f7);

  // --- SPECIAL BLOCK (-2,-1): PLAYER PERSONAL HOUSE ---
  // Center cx=-90, cz=-30
  addHouse(-90, -32, 0xe8e2d8, 1, true);
  addLandmarkSign(-90, 5.2, -21.5, 0, 'YOUR VILLA', 'HOME · WARDROBE · SAVE', '#121826', '#ffffff', '#10b981', 9.5, 2.0);
  addDoorMarker(-90, -20.5, 0x10b981);
  pois.push({ id: 'house', name: 'Your Villa (Home)', type: 'house', x: -90, z: -20.5, color: '#10b981', enterable: 'house', prompt: 'E · Enter Your House' });

  // --- SPECIAL BLOCK (-2,-2): CENTRAL PARK ---
  // Center cx=-90, cz=-90
  addBox(42, 0.08, 4.4, -90, 0.22, -90, sidewalkMat, false);
  addBox(4.4, 0.08, 42, -90, 0.22, -90, sidewalkMat, false);
  // Central fountain
  const fBase = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 0.85, 24), concreteMat);
  fBase.position.set(-90, 0.62, -90);
  fBase.castShadow = true;
  group.add(fBase);
  const fountainWater = new THREE.Mesh(
    new THREE.CircleGeometry(3.9, 24),
    new THREE.MeshPhysicalMaterial({ color: 0x22a6cf, roughness: 0.06, metalness: 0.1, clearcoat: 1 }),
  );
  fountainWater.rotation.x = -Math.PI / 2;
  fountainWater.position.set(-90, 1.07, -90);
  group.add(fountainWater);
  const fSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.75, 2.6, 12), concreteMat);
  fSpire.position.set(-90, 1.8, -90);
  group.add(fSpire);
  colliders.push({ x: -90, z: -90, hw: 4.5, hd: 4.5 });
  pois.push({ id: 'park', name: 'Central Park', type: 'park', x: -90, z: -80, color: '#22c55e' });

  // --- SPECIAL BLOCK (0,1): PARKING PLAZA & STUNT RAMP ---
  // Center cx=30, cz=90
  addBox(36, 0.1, 36, 30, 0.14, 90, roadMatNS, false);
  for (let s = -12; s <= 12; s += 4.5) {
    addBox(0.14, 0.02, 5.5, 30 + s, 0.21, 76, stripeWhite, false);
    addBox(0.14, 0.02, 5.5, 30 + s, 0.21, 104, stripeWhite, false);
  }
  // Highlighted parking challenge bay
  const parkingSpot = { x: 25.5, z: 76, yaw: 0 };
  // Stunt ramp in plaza
  const rampGeo = new THREE.BoxGeometry(6.5, 0.35, 11);
  const rampMesh = new THREE.Mesh(rampGeo, stripeYellow);
  rampMesh.position.set(36, 1.15, 92);
  rampMesh.rotation.x = -0.22;
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  group.add(rampMesh);
  ramps.push({ x: 36, z: 92, hw: 3.3, length: 11, height: 2.35, dirZ: 1 });

  // --- SPECIAL BLOCK (2,1): ARCADE PULSE ARENA ---
  // Center cx=150, cz=90
  addBox(38, 0.2, 38, 150, 0.12, 90, darkMetal, false);
  const neonCyan = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.5 });
  addBox(38, 1.3, 0.6, 150, 0.85, 71, neonCyan, false);
  addBox(38, 1.3, 0.6, 150, 0.85, 109, neonCyan, false);
  addBox(0.6, 1.3, 38, 131, 0.85, 90, neonCyan, false);
  addBox(0.6, 1.3, 38, 169, 0.85, 90, neonCyan, false);
  addLandmarkSign(150, 5.6, 71.2, 0, 'PULSE ARENA', 'ARCADE TARGETS · Q/CLICK', '#09121f', '#ffffff', '#22d3ee', 12, 2.5);
  pois.push({ id: 'arena', name: 'Pulse Arena', type: 'arena', x: 150, z: 82, color: '#a855f7' });

  // Floating fictional abstract energy targets in Arena
  const targetMat = new THREE.MeshStandardMaterial({
    color: 0xff365f,
    emissive: 0xff365f,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const targetCoords: Array<[number, number]> = [
    [140, 84], [150, 90], [160, 86], [142, 100], [158, 98], [150, 79],
  ];
  for (const [tx, tz] of targetCoords) {
    const tg = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.16, 12, 24), targetMat.clone());
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2 }));
    tg.add(ring, core);
    tg.position.set(tx, 1.8, tz);
    tg.userData = { active: true, respawnTimer: 0, baseY: 1.8, homeX: tx, homeZ: tz };
    group.add(tg);
    arenaTargets.push(tg);
  }

  // Beach POI
  pois.push({ id: 'beach', name: 'Sunset Beach', type: 'beach', x: 0, z: 214, color: '#facc15' });

  // --- Elevated Highway Overpass Bridge (north edge z = -150) ---
  const bridgeMat = concreteMat;
  addBox(260, 0.7, 13, 0, 6.2, -150, bridgeMat);
  addBox(260, 0.1, 11.4, 0, 6.6, -150, roadMatEW, false);
  addBox(260, 1.0, 0.4, 0, 7.0, -143.7, darkMetal);
  addBox(260, 1.0, 0.4, 0, 7.0, -156.3, darkMetal);
  for (let px = -120; px <= 120; px += 40) {
    addBox(1.8, 6.2, 2.2, px, 3.1, -150, bridgeMat);
    colliders.push({ x: px, z: -150, hw: 1.0, hd: 1.2 });
  }
  // West & East bridge ramps
  const westRamp = new THREE.Mesh(new THREE.BoxGeometry(36, 0.65, 13), roadMatEW);
  westRamp.position.set(-147, 3.1, -150);
  westRamp.rotation.z = 0.175;
  westRamp.receiveShadow = true;
  group.add(westRamp);
  const eastRamp = new THREE.Mesh(new THREE.BoxGeometry(36, 0.65, 13), roadMatEW);
  eastRamp.position.set(147, 3.1, -150);
  eastRamp.rotation.z = -0.175;
  eastRamp.receiveShadow = true;
  group.add(eastRamp);

  // --- Instanced Trees & Palm Trees ---
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 3.4, 8);
  const canopyGeo = new THREE.IcosahedronGeometry(2.1, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.85 });
  const treePositions: Array<[number, number, boolean]> = [];

  // Park trees
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const rad = 11 + (i % 3) * 4.5;
    treePositions.push([-90 + Math.cos(angle) * rad, -90 + Math.sin(angle) * rad, false]);
  }
  // Avenue trees & beach palms
  for (let z = -155; z <= 155; z += 30) {
    if (Math.abs(z % 60) < 12) continue;
    treePositions.push([-10.5, z, false]);
    treePositions.push([10.5, z, false]);
    treePositions.push([-70.5, z, false]);
    treePositions.push([70.5, z, false]);
  }
  for (let x = -180; x <= 180; x += 28) {
    treePositions.push([x, 206 + (rng() - 0.5) * 4, true]);
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, leafMat, treePositions.length);
  trunks.castShadow = true;
  canopies.castShadow = true;
  const dummy = new THREE.Object3D();
  treePositions.forEach(([tx, tz, isPalm], idx) => {
    const s = 0.85 + (idx % 4) * 0.16;
    dummy.position.set(tx, isPalm ? 2.5 * s : 1.7 * s, tz);
    dummy.scale.set(isPalm ? 0.75 : s, isPalm ? 1.55 * s : s, isPalm ? 0.75 : s);
    dummy.rotation.set(0, idx * 0.7, isPalm ? 0.08 : 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tx + (isPalm ? 0.35 : 0), isPalm ? 5.2 * s : 3.9 * s, tz);
    dummy.scale.set(isPalm ? 1.35 * s : s, isPalm ? 0.42 * s : 0.85 * s, isPalm ? 1.35 * s : s);
    dummy.updateMatrix();
    canopies.setMatrixAt(idx, dummy.matrix);
  });
  group.add(trunks, canopies);

  // Beach umbrellas
  const umbColors = [0xff365f, 0x38bdf8, 0xfacc15, 0x10b981];
  for (let i = 0; i < 12; i++) {
    const ux = -140 + i * 26;
    const uz = 217 + (i % 2) * 3.5;
    addBox(0.14, 2.5, 0.14, ux, 1.25, uz, woodMat, false);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 0.75, 10),
      new THREE.MeshStandardMaterial({ color: umbColors[i % umbColors.length], roughness: 0.7 }),
    );
    cone.position.set(ux, 2.5, uz);
    cone.castShadow = true;
    group.add(cone);
  }

  // --- Park & Promenade Benches ---
  const benchCoords: BenchSpot[] = [
    { x: -90, y: 0.2, z: -80, yaw: 0 },
    { x: -80, y: 0.2, z: -90, yaw: -Math.PI / 2 },
    { x: -100, y: 0.2, z: -90, yaw: Math.PI / 2 },
    { x: -90, y: 0.2, z: -100, yaw: Math.PI },
    { x: -24, y: 0.2, z: 194, yaw: Math.PI },
    { x: 24, y: 0.2, z: 194, yaw: Math.PI },
    { x: 68, y: 0.2, z: 194, yaw: Math.PI },
  ];
  for (const b of benchCoords) {
    const bg = new THREE.Group();
    bg.position.set(b.x, b.y, b.z);
    bg.rotation.y = b.yaw;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.55), woodMat);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 0.1), woodMat);
    back.position.set(0, 0.74, -0.22);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.5), darkMetal);
    legL.position.set(-0.9, 0.24, 0);
    const legR = legL.clone();
    legR.position.x = 0.9;
    bg.add(seat, back, legL, legR);
    group.add(bg);
    benches.push(b);
  }

  // --- Streetlights (Instanced poles + dynamic local lamps) ---
  const lampSpots: Array<[number, number, number]> = [];
  for (let z = -168; z <= 168; z += 28) {
    for (const x of [-10.2, 10.2]) {
      lampSpots.push([x, z, x < 0 ? 1 : -1]);
    }
  }
  for (let x = -150; x <= 150; x += 60) {
    for (const z of [-10.2, 10.2]) {
      if (Math.abs(x) < 12) continue;
      lampSpots.push([x, z, 0]);
    }
  }
  for (const [lx, lz, dirX] of lampSpots) {
    addBox(0.16, 6.2, 0.16, lx, 3.1, lz, darkMetal, false);
    const armX = dirX !== 0 ? dirX * 1.1 : 0;
    const armZ = dirX === 0 ? (lz < 0 ? 1.1 : -1.1) : 0;
    addBox(dirX !== 0 ? 2.2 : 0.14, 0.12, dirX === 0 ? 2.2 : 0.14, lx + armX, 6.15, lz + armZ, darkMetal, false);
    addBox(0.7, 0.18, 0.42, lx + armX * 1.8, 6.02, lz + armZ * 1.8, lampBulbs, false);
    if (Math.abs(lx) < 16 && Math.abs(lz) < 88 && lampLights.length < 6) {
      const pl = new THREE.PointLight(0xffcb8a, 18, 30, 1.8);
      pl.position.set(lx + armX * 1.8, 5.6, lz + armZ * 1.8);
      group.add(pl);
      lampLights.push(pl);
    }
  }

  // --- Animated Traffic Signals at main intersections ---
  const redMatNS = new THREE.MeshBasicMaterial({ color: 0xff2b40 });
  const grnMatNS = new THREE.MeshBasicMaterial({ color: 0x10b981 });
  const redMatEW = new THREE.MeshBasicMaterial({ color: 0xff2b40 });
  const grnMatEW = new THREE.MeshBasicMaterial({ color: 0x10b981 });
  for (const rx of [-60, 0, 60]) {
    for (const rz of [-60, 0, 60]) {
      const px = rx + 9.8;
      const pz = rz + 9.8;
      addBox(0.18, 5.0, 0.18, px, 2.5, pz, darkMetal, false);
      addBox(0.45, 1.3, 0.35, px, 4.7, pz, darkMetal, false);
      const rNS = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), redMatNS);
      rNS.position.set(px, 5.02, pz + 0.19);
      const gNS = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), grnMatNS);
      gNS.position.set(px, 4.42, pz + 0.19);
      const rEW = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), redMatEW);
      rEW.position.set(px + 0.19, 5.02, pz);
      const gEW = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), grnMatEW);
      gEW.position.set(px + 0.19, 4.42, pz);
      group.add(rNS, gNS, rEW, gEW);
    }
  }

  const signals: TrafficSignalState = {
    phase: 0,
    nsRed: false,
    ewRed: true,
    update(dt: number) {
      this.phase = (this.phase + dt) % 24;
      this.nsRed = this.phase >= 12;
      this.ewRed = this.phase < 12;
      redMatNS.color.setHex(this.nsRed ? 0xff2b40 : 0x3a1014);
      grnMatNS.color.setHex(this.nsRed ? 0x0b3626 : 0x10e598);
      redMatEW.color.setHex(this.ewRed ? 0xff2b40 : 0x3a1014);
      grnMatEW.color.setHex(this.ewRed ? 0x0b3626 : 0x10e598);
    },
  };

  function getGroundHeight(x: number, z: number): number {
    // Check stunt ramp elevation
    for (const r of ramps) {
      if (Math.abs(x - r.x) < r.hw && Math.abs(z - r.z) < r.length / 2) {
        const t = ((z - (r.z - r.length / 2)) / r.length);
        const factor = r.dirZ > 0 ? t : 1 - t;
        return Math.max(0, factor * r.height);
      }
    }
    // Elevated bridge deck & ramps (z in [-156.5, -143.5])
    if (Math.abs(z + 150) < 6.4) {
      if (Math.abs(x) <= 130) return 6.55;
      if (x < -130 && x > -165) return ((x + 165) / 35) * 6.55;
      if (x > 130 && x < 165) return ((165 - x) / 35) * 6.55;
    }
    // Ocean depth south of shoreline
    if (z > 228) return -0.55;
    // On sidewalk blocks
    if (!ROAD_COORDS.some((rc) => Math.abs(x - rc) < ROAD_HALF) && !ROAD_COORDS.some((rc) => Math.abs(z - rc) < ROAD_HALF)) {
      if (Math.abs(x) < WORLD_HALF && Math.abs(z) < 192) return 0.2;
    }
    return 0;
  }

  function getSurface(x: number, z: number): SurfaceType {
    if (z > 228) return 'water';
    if (z > 200) return 'sand';
    if (z > 191 && z <= 200) return 'wood';
    if (x > -112 && x < -68 && z > -112 && z < -68) return 'grass';
    if (ROAD_COORDS.some((rc) => Math.abs(x - rc) < ROAD_HALF) || ROAD_COORDS.some((rc) => Math.abs(z - rc) < ROAD_HALF)) {
      return 'asphalt';
    }
    return 'asphalt';
  }

  function isInWater(x: number, z: number): boolean {
    return z > 228;
  }

  return {
    group,
    colliders,
    pois,
    benches,
    ramps,
    puddleMeshes,
    lampLights,
    lampBulbs,
    signals,
    facadeEmissiveMaterials,
    fountainWater,
    arenaTargets,
    parkingSpot,
    getGroundHeight,
    getSurface,
    isInWater,
    update(dt: number, elapsed: number, dayFactor: number, rainVisible: boolean) {
      signals.update(dt, dayFactor);
      const nightFactor = 1 - dayFactor;
      lampBulbs.emissiveIntensity = 0.2 + nightFactor * 2.1;
      for (const l of lampLights) l.intensity = nightFactor * 22;
      for (const m of facadeEmissiveMaterials) m.emissiveIntensity = 0.08 + nightFactor * 0.78;
      for (const p of puddleMeshes) p.visible = rainVisible;

      // Animate pulse arena targets
      for (let i = 0; i < arenaTargets.length; i++) {
        const t = arenaTargets[i];
        if (!t.userData.active) {
          t.userData.respawnTimer -= dt;
          if (t.userData.respawnTimer <= 0) {
            t.userData.active = true;
            t.visible = true;
          }
          continue;
        }
        t.rotation.y += dt * (1.2 + i * 0.15);
        t.position.y = t.userData.baseY + Math.sin(elapsed * 2.4 + i) * 0.32;
      }
    },
  };
}
