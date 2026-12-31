import * as THREE from 'three';
import { loadGLTF, loadTexture } from '../core/assets';
import type { VehicleMods, VehicleSpec } from '../types';

export interface BuiltVehicle {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  modelRoot: THREE.Group;
  spec: VehicleSpec;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  glassMaterials: THREE.MeshPhysicalMaterial[];
  rimMaterials: THREE.MeshStandardMaterial[];
  brakeLightMeshes: THREE.MeshStandardMaterial[];
  wheels: THREE.Object3D[];
  frontWheels: THREE.Object3D[];
  steeringWheel: THREE.Object3D | null;
  headlights: THREE.SpotLight[];
  neonLight: THREE.PointLight;
  neonPlane: THREE.Mesh;
  spoilerGroup: THREE.Group;
  bumperGroup: THREE.Group;
  kitGroup: THREE.Group;
  sirenRed: THREE.MeshBasicMaterial | null;
  sirenBlue: THREE.MeshBasicMaterial | null;
  indLeft: THREE.MeshBasicMaterial;
  indRight: THREE.MeshBasicMaterial;
  damageOverlay: THREE.Mesh;
  applyMods(mods: VehicleMods): void;
  setLights(on: boolean, braking: boolean, turnDir: number, sirenOn: boolean, elapsed: number): void;
  setDamage(level: number): void;
}

export async function buildVehicle(spec: VehicleSpec, mods: VehicleMods): Promise<BuiltVehicle> {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const modelRoot = new THREE.Group();
  bodyPivot.add(modelRoot);

  const paintMaterials: THREE.MeshPhysicalMaterial[] = [];
  const glassMaterials: THREE.MeshPhysicalMaterial[] = [];
  const rimMaterials: THREE.MeshStandardMaterial[] = [];
  const brakeLightMeshes: THREE.MeshStandardMaterial[] = [];
  const wheels: THREE.Object3D[] = [];
  const frontWheels: THREE.Object3D[] = [];
  let steeringWheel: THREE.Object3D | null = null;

  const isFerrari = spec.modelUrl.includes('ferrari.glb');

  try {
    const gltf = await loadGLTF(spec.modelUrl);
    const cloned = gltf.scene.clone(true);

    // Measure & normalize scale
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const longest = Math.max(size.x, size.z, 0.01);
    const scale = spec.targetLength / longest;
    cloned.scale.setScalar(scale);

    // Re-center XZ, rest bottom on Y = 0
    cloned.rotation.y = spec.rotationY;
    const box2 = new THREE.Box3().setFromObject(cloned);
    const c2 = new THREE.Vector3();
    box2.getCenter(c2);
    cloned.position.set(-c2.x, -box2.min.y, -c2.z);

    // Upgrade materials & capture controllable nodes
    const bodyPaint = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(mods.color),
      metalness: 0.72,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    paintMaterials.push(bodyPaint);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1622,
      metalness: 0.2,
      roughness: 0.06,
      transparent: true,
      opacity: 0.48 + mods.tint * 0.45,
      clearcoat: 1.0,
    });
    glassMaterials.push(glassMat);

    const rimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(mods.rimColor),
      metalness: 0.9,
      roughness: 0.2,
    });
    rimMaterials.push(rimMat);

    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x7f111f,
      emissive: 0xff1633,
      emissiveIntensity: 0.7,
      roughness: 0.2,
    });
    brakeLightMeshes.push(tailMat);

    cloned.traverse((obj) => {
      if (obj.name.toLowerCase().includes('steering_wheel')) {
        steeringWheel = obj;
      }
      if (['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'wheel_bl', 'wheel_br'].includes(obj.name.toLowerCase())) {
        wheels.push(obj);
        if (obj.name.toLowerCase().includes('f')) frontWheels.push(obj);
      }
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;

      const orig = m.material as THREE.MeshStandardMaterial | undefined;
      const matName = (orig?.name || '').toLowerCase();
      const nodeName = (m.name || '').toLowerCase();

      if (isFerrari) {
        if (nodeName === 'body' || matName === 'body_color') m.material = bodyPaint;
        else if (nodeName === 'glass' || matName === 'glass_gray') m.material = glassMat;
        else if (nodeName.startsWith('rim') || matName === 'metal_chrome') m.material = rimMat;
        else if (nodeName === 'lights_red' || matName === 'taillight_glass') m.material = tailMat;
        else if (matName === 'tires') m.material = new THREE.MeshStandardMaterial({ color: 0x16171b, roughness: 0.92, metalness: 0.05 });
        else if (matName === 'carbon_fiber') m.material = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.35, metalness: 0.5 });
      } else {
        // CC0 city kit & cars2 material upgrades
        if (['vidro', 'vidro_escuro'].includes(matName)) {
          m.material = glassMat;
        } else if (matName === 'vermelho' && !['ambulance', 'firetruck'].includes(spec.vehicleClass) && spec.id !== 'fire_engine') {
          m.material = bodyPaint;
        } else if (spec.id === 'city_taxi' && matName === 'amarelo') {
          m.material = bodyPaint;
        } else if (spec.id === 'pulse_coupe' && (matName === 'agua' || matName === 'agua_funda')) {
          m.material = bodyPaint;
        } else if (spec.id === 'hauler_truck' && matName === 'telhado_azul') {
          m.material = bodyPaint;
        } else if (matName === 'metal') {
          m.material = rimMat;
        } else if (matName === 'lospec material' && orig) {
          const clone = orig.clone();
          clone.roughness = 0.28;
          clone.metalness = 0.52;
          m.material = clone;
          if (spec.id === 'titan_suv' || spec.id === 'ridge_pickup') {
            // Color tint via physical paint overlay
          }
        } else if (orig && orig.isMeshStandardMaterial) {
          const clone = orig.clone();
          clone.roughness = Math.min(clone.roughness, 0.72);
          m.material = clone;
        }
      }
    });

    modelRoot.add(cloned);

    // Optional Ferrari AO contact shadow under car
    if (spec.aoUrl) {
      loadTexture(spec.aoUrl)
        .then((ao) => {
          const aoPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(spec.targetLength * 0.65, spec.targetLength * 1.18),
            new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: ao, transparent: true, opacity: 0.55, depthWrite: false }),
          );
          aoPlane.rotation.x = -Math.PI / 2;
          aoPlane.position.y = 0.025;
          root.add(aoPlane);
        })
        .catch(() => {});
    }
  } catch (err) {
    console.warn('Vehicle GLB failed to load:', spec.modelUrl, err);
  }

  // Soft dark ground contact shadow fallback
  const shadowBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(2.25, spec.targetLength * 1.05),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = 0.018;
  root.add(shadowBlob);

  // --- Headlights ---
  const headlights: THREE.SpotLight[] = [];
  const halfLen = spec.targetLength / 2;
  for (const sx of [-0.62, 0.62]) {
    const sl = new THREE.SpotLight(0xeef5ff, 95, 65, 0.42, 0.55, 1.4);
    sl.position.set(sx, 0.72, -halfLen + 0.15);
    sl.target.position.set(sx, 0.05, -26);
    bodyPivot.add(sl, sl.target);
    headlights.push(sl);
  }

  // Turn indicators
  const indLeft = new THREE.MeshBasicMaterial({ color: 0x452b00 });
  const indRight = new THREE.MeshBasicMaterial({ color: 0x452b00 });
  const iGeo = new THREE.BoxGeometry(0.18, 0.09, 0.08);
  for (const z of [-halfLen, halfLen]) {
    const l = new THREE.Mesh(iGeo, indLeft);
    l.position.set(-0.78, 0.68, z);
    const r = new THREE.Mesh(iGeo, indRight);
    r.position.set(0.78, 0.68, z);
    bodyPivot.add(l, r);
  }

  // Neon underglow
  const neonLight = new THREE.PointLight(0x22d3ee, 0, 8.5, 1.8);
  neonLight.position.set(0, 0.3, 0);
  bodyPivot.add(neonLight);
  const neonPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, spec.targetLength * 0.85),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0, depthWrite: false }),
  );
  neonPlane.rotation.x = -Math.PI / 2;
  neonPlane.position.y = 0.04;
  root.add(neonPlane);

  // --- Customization attachments: Spoilers, Front Bumpers, Body Kits ---
  const spoilerGroup = new THREE.Group();
  const bumperGroup = new THREE.Group();
  const kitGroup = new THREE.Group();
  bodyPivot.add(spoilerGroup, bumperGroup, kitGroup);

  // --- Police / Emergency lightbar ---
  let sirenRed: THREE.MeshBasicMaterial | null = null;
  let sirenBlue: THREE.MeshBasicMaterial | null = null;
  if (spec.siren) {
    sirenRed = new THREE.MeshBasicMaterial({ color: 0x440000 });
    sirenBlue = new THREE.MeshBasicMaterial({ color: 0x001144 });
    const barY = spec.id === 'ncpd_cruiser' ? 1.5 : spec.id === 'medic_van' ? 2.18 : 2.65;
    const barZ = spec.id === 'ncpd_cruiser' ? 0.0 : -halfLen * 0.25;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.1, 0.28), new THREE.MeshStandardMaterial({ color: 0x11151d }));
    base.position.set(0, barY, barZ);
    const lRed = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.24), sirenRed);
    lRed.position.set(-0.34, barY + 0.08, barZ);
    const lBlue = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.24), sirenBlue);
    lBlue.position.set(0.34, barY + 0.08, barZ);
    bodyPivot.add(base, lRed, lBlue);
  }

  // Visual damage scorch/dent overlay
  const damageOverlay = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 0.55, spec.targetLength * 0.92),
    new THREE.MeshBasicMaterial({ color: 0x181312, transparent: true, opacity: 0, depthWrite: false }),
  );
  damageOverlay.position.y = 0.72;
  bodyPivot.add(damageOverlay);

  const applyMods = (next: VehicleMods) => {
    for (const pm of paintMaterials) {
      pm.color.set(next.color);
      if (next.finish === 'matte') {
        pm.metalness = 0.15;
        pm.roughness = 0.76;
        pm.clearcoat = 0.0;
      } else if (next.finish === 'gloss') {
        pm.metalness = 0.22;
        pm.roughness = 0.16;
        pm.clearcoat = 1.0;
      } else {
        pm.metalness = 0.78;
        pm.roughness = 0.2;
        pm.clearcoat = 1.0;
      }
    }
    for (const gm of glassMaterials) {
      gm.opacity = 0.32 + next.tint * 0.62;
    }
    for (const rm of rimMaterials) {
      rm.color.set(next.rimColor);
    }

    // Suspension offset
    bodyPivot.position.y = next.suspension;

    // Neon underglow
    if (next.neonColor) {
      neonLight.color.set(next.neonColor);
      neonLight.intensity = 10;
      const np = neonPlane.material as THREE.MeshBasicMaterial;
      np.color.set(next.neonColor);
      np.opacity = 0.42;
    } else {
      neonLight.intensity = 0;
      (neonPlane.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    // Rebuild Spoiler
    spoilerGroup.clear();
    if (next.spoiler !== 'none') {
      const mat = new THREE.MeshStandardMaterial({ color: next.bodyKit === 'carbon' ? 0x1b1e24 : next.color, metalness: 0.55, roughness: 0.28 });
      const sy = spec.vehicleClass === 'supercar' ? 0.96 : 1.15;
      const sz = halfLen - 0.32;
      if (next.spoiler === 'lip') {
        const lip = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.09, 0.2), mat);
        lip.position.set(0, sy, sz);
        spoilerGroup.add(lip);
      } else if (next.spoiler === 'gt') {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.36), mat);
        blade.position.set(0, sy + 0.34, sz);
        for (const sx of [-0.52, 0.52]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.16), mat);
          strut.position.set(sx, sy + 0.17, sz);
          spoilerGroup.add(strut);
        }
        spoilerGroup.add(blade);
      } else {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.08, 0.44), mat);
        blade.position.set(0, sy + 0.52, sz);
        blade.rotation.x = 0.12;
        for (const sx of [-0.68, 0.68]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.52, 0.22), mat);
          strut.position.set(sx, sy + 0.26, sz);
          const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.52), mat);
          endplate.position.set(sx > 0 ? 1.08 : -1.08, sy + 0.52, sz);
          spoilerGroup.add(strut, endplate);
        }
        spoilerGroup.add(blade);
      }
    }

    // Rebuild Bumper
    bumperGroup.clear();
    if (next.bumper !== 'stock') {
      const mat = new THREE.MeshStandardMaterial({ color: next.bodyKit === 'carbon' ? 0x16191e : 0x202630, metalness: 0.4, roughness: 0.4 });
      const splitter = new THREE.Mesh(
        new THREE.BoxGeometry(next.bumper === 'aero' ? 2.1 : 1.92, 0.08, next.bumper === 'aero' ? 0.52 : 0.34),
        mat,
      );
      splitter.position.set(0, 0.19, -halfLen - 0.05);
      bumperGroup.add(splitter);
    }

    // Rebuild Body Kit side skirts
    kitGroup.clear();
    if (next.bodyKit !== 'stock') {
      const mat = new THREE.MeshStandardMaterial({ color: next.bodyKit === 'carbon' ? 0x181c22 : next.color, metalness: 0.5, roughness: 0.32 });
      const skirtW = next.bodyKit === 'wide' ? 0.18 : 0.12;
      for (const sx of [-1, 1]) {
        const sk = new THREE.Mesh(new THREE.BoxGeometry(skirtW, 0.12, spec.targetLength * 0.54), mat);
        sk.position.set(sx * (spec.vehicleClass === 'supercar' ? 1.0 : 0.94), 0.24, 0);
        kitGroup.add(sk);
      }
    }
  };

  applyMods(mods);

  return {
    root,
    bodyPivot,
    modelRoot,
    spec,
    paintMaterials,
    glassMaterials,
    rimMaterials,
    brakeLightMeshes,
    wheels,
    frontWheels,
    steeringWheel,
    headlights,
    neonLight,
    neonPlane,
    spoilerGroup,
    bumperGroup,
    kitGroup,
    sirenRed,
    sirenBlue,
    indLeft,
    indRight,
    damageOverlay,
    applyMods,
    setLights(on: boolean, braking: boolean, turnDir: number, sirenOn: boolean, elapsed: number) {
      for (const hl of headlights) hl.visible = on;
      for (const bm of brakeLightMeshes) {
        bm.emissiveIntensity = braking ? 2.6 : on ? 0.8 : 0.15;
      }
      const blink = Math.floor(elapsed * 2.5) % 2 === 0;
      indLeft.color.setHex(turnDir < 0 && blink ? 0xffaa00 : 0x3a2400);
      indRight.color.setHex(turnDir > 0 && blink ? 0xffaa00 : 0x3a2400);
      if (sirenRed && sirenBlue) {
        if (sirenOn) {
          const flash = Math.floor(elapsed * 8) % 2 === 0;
          sirenRed.color.setHex(flash ? 0xff1e38 : 0x30040a);
          sirenBlue.color.setHex(!flash ? 0x1e7dff : 0x041230);
        } else {
          sirenRed.color.setHex(0x440000);
          sirenBlue.color.setHex(0x001144);
        }
      }
    },
    setDamage(level: number) {
      (damageOverlay.material as THREE.MeshBasicMaterial).opacity = Math.min(0.45, level * 0.45);
      bodyPivot.rotation.z = Math.sin(level * 4) * level * 0.04;
    },
  };
}
