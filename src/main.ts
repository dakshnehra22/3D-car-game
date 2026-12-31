import * as THREE from 'three';
import { loadSaveSync, persistSave, resetSaveData, hasSavedGame, defaultVehicleMods } from './core/save';
import { AudioEngine } from './core/audio';
import { GraphicsEngine } from './graphics/renderer';
import { WeatherSystem } from './graphics/weather';
import { buildCity } from './world/city';
import { InteriorManager } from './world/interiors';
import { VEHICLE_CATALOG, getVehicleSpec } from './vehicles/catalog';
import { buildVehicle, type BuiltVehicle } from './vehicles/vehicleFactory';
import { VehiclePhysics } from './vehicles/physics';
import { PlayerController } from './player/controller';
import { CameraSystem, DRIVE_CAM_NAMES, FOOT_CAM_NAMES } from './gameplay/camera';
import { PeopleSystem } from './ai/people';
import { TrafficSystem } from './ai/traffic';
import { PoliceSystem } from './ai/police';
import { ArcadeActionSystem } from './gameplay/action';
import { MissionSystem } from './gameplay/economy';
import { HUDManager } from './ui/hud';
import type { InteriorId, MissionType, QualityPreset, SaveData, VehicleMods, WeatherMode } from './types';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// --- Boot core state ---
let save: SaveData = loadSaveSync();
const audio = new AudioEngine();
audio.setVolume(save.settings.volume, save.settings.muted, save.settings.musicEnabled);

const gfx = new GraphicsEngine(save.settings.fov);
// Start with a lightweight renderer; the Settings menu can restore higher quality.
save.settings.preset = 'low';
gfx.applyPreset(save.settings.preset);

const weather = new WeatherSystem(gfx.scene);
const city = buildCity(gfx.scene);
const interiors = new InteriorManager(gfx.scene);
interiors.applyFurnitureStyle(save.houseFurnitureStyle);

const physics = new VehiclePhysics(gfx.scene);
const camSys = new CameraSystem();
const people = new PeopleSystem(gfx.scene);
const traffic = new TrafficSystem(gfx.scene);
const police = new PoliceSystem(gfx.scene);
const action = new ArcadeActionSystem(gfx.scene);
const missions = new MissionSystem(gfx.scene);
const hud = new HUDManager();

const player = new PlayerController(gfx.scene, save.character);
let currentVehicle: BuiltVehicle | null = null;
let previewVehicleId = save.inVehicleId;
let lightsOn = true;
let turnDir = 0;
let sirenOn = false;
let paused = true;
let openDrawerId: string | null = null;
let garageMode = false;
let saveCooldown = 0;

const keys: Record<string, boolean> = {};
const clock = new THREE.Clock();

function getMods(id: string): VehicleMods {
  if (!save.vehicleMods[id]) {
    save.vehicleMods[id] = defaultVehicleMods(getVehicleSpec(id).defaultColor);
  }
  return save.vehicleMods[id];
}

async function spawnVehicle(id: string, pos?: THREE.Vector3, heading?: number): Promise<void> {
  const prevPos = pos ?? currentVehicle?.root.position.clone() ?? new THREE.Vector3(save.position.x, 0, save.position.z);
  const prevYaw = heading ?? physics.heading ?? save.position.yaw;
  if (currentVehicle) {
    gfx.scene.remove(currentVehicle.root);
  }
  const spec = getVehicleSpec(id);
  const mods = getMods(id);
  currentVehicle = await buildVehicle(spec, mods);
  currentVehicle.root.position.set(prevPos.x, prevPos.y, prevPos.z);
  currentVehicle.root.rotation.y = prevYaw;
  gfx.scene.add(currentVehicle.root);
  physics.heading = prevYaw;
  physics.speed = 0;
  physics.damage = 0;
  if (save.ownedVehicles.includes(id)) {
    save.inVehicleId = id;
  }
  updateMenuCarBadge(id);
}

function updateMenuCarBadge(id: string): void {
  const spec = getVehicleSpec(id);
  $('featured-car-name').textContent = spec.name;
  $('featured-car-stats').textContent = `${Math.round(spec.maxSpeed * 3.6)} km/h · ${spec.vehicleClass.toUpperCase()}`;
  $('menu-cash').textContent = `Cash: $${Math.round(save.money).toLocaleString()}`;
}

function closeAllDrawers(): void {
  document.querySelectorAll<HTMLElement>('.drawer').forEach((d) => (d.hidden = true));
  openDrawerId = null;
  garageMode = false;
}

function openDrawer(id: string): void {
  closeAllDrawers();
  const el = document.getElementById(id);
  if (!el) return;
  el.hidden = false;
  openDrawerId = id;
  if (id === 'garage-drawer') {
    garageMode = true;
    syncGarageUI(previewVehicleId);
  } else if (id === 'character-drawer') {
    syncCharacterUI();
  } else if (id === 'missions-drawer') {
    $('m-completed').textContent = String(save.missions.completedCount);
    $('m-arena').textContent = String(save.missions.arenaHighScore);
  } else if (id === 'settings-drawer') {
    syncSettingsUI();
  }
}

function setPaused(v: boolean): void {
  paused = v;
  $('menu-overlay').hidden = !v;
  if (v) {
    if (document.pointerLockElement) document.exitPointerLock();
    Object.keys(keys).forEach((k) => (keys[k] = false));
  } else {
    closeAllDrawers();
  }
  hud.setPlayingVisible(!v, !player.active);
  updateMenuCarBadge(save.inVehicleId);
}

function persistNow(silent = false): void {
  if (currentVehicle && !interiors.active) {
    save.position = {
      x: currentVehicle.root.position.x,
      y: currentVehicle.root.position.y,
      z: currentVehicle.root.position.z,
      yaw: physics.heading,
    };
  }
  void persistSave(save);
  if (!silent) hud.toast('Game saved.');
}

// --- Populate Garage / Mod Shop Drawer ---
const gSelect = $<HTMLSelectElement>('g-vehicle-select');
for (const v of VEHICLE_CATALOG) {
  const opt = document.createElement('option');
  opt.value = v.id;
  opt.textContent = v.name;
  gSelect.appendChild(opt);
}

function syncGarageUI(id: string): void {
  previewVehicleId = id;
  const spec = getVehicleSpec(id);
  const mods = getMods(id);
  const owned = save.ownedVehicles.includes(id);

  $('garage-car-title').textContent = spec.name;
  $('garage-cash').textContent = `$${Math.round(save.money).toLocaleString()}`;
  gSelect.value = id;
  $('g-car-price').textContent = owned ? 'OWNED' : `$${spec.price.toLocaleString()}`;
  const buyBtn = $<HTMLButtonElement>('g-buy-car');
  buyBtn.hidden = owned;
  buyBtn.textContent = `BUY $${spec.price.toLocaleString()}`;

  $<HTMLInputElement>('g-color').value = mods.color;
  $<HTMLInputElement>('g-rim').value = mods.rimColor;
  $<HTMLSelectElement>('g-finish').value = mods.finish;
  $<HTMLSelectElement>('g-spoiler').value = mods.spoiler;
  $<HTMLSelectElement>('g-bumper').value = mods.bumper;
  $<HTMLSelectElement>('g-kit').value = mods.bodyKit;
  $<HTMLInputElement>('g-tint').value = String(mods.tint);
  $<HTMLSelectElement>('g-neon').value = mods.neonColor;
  $<HTMLInputElement>('g-susp').value = String(mods.suspension);

  $('g-eng-lv').textContent = String(mods.engineLevel);
  $('g-brk-lv').textContent = String(mods.brakesLevel);
  $('g-hnd-lv').textContent = String(mods.handlingLevel);
  $<HTMLButtonElement>('g-eng-up').disabled = mods.engineLevel >= 3;
  $<HTMLButtonElement>('g-brk-up').disabled = mods.brakesLevel >= 3;
  $<HTMLButtonElement>('g-hnd-up').disabled = mods.handlingLevel >= 3;
}

async function selectGarageVehicle(id: string): Promise<void> {
  syncGarageUI(id);
  await spawnVehicle(id);
}

function trySpend(amount: number): boolean {
  if (amount <= 0) return true;
  if (save.money < amount) {
    audio.playUI('error');
    hud.toast(`Not enough cash! Need $${amount.toLocaleString()}.`);
    return false;
  }
  save.money -= amount;
  audio.playUI('buy');
  $('garage-cash').textContent = `$${Math.round(save.money).toLocaleString()}`;
  $('menu-cash').textContent = `Cash: $${Math.round(save.money).toLocaleString()}`;
  return true;
}

function canModifyVehicle(cost: number): boolean {
  if (!save.ownedVehicles.includes(previewVehicleId)) {
    audio.playUI('error');
    hud.toast('Buy this vehicle first to purchase modifications.');
    return false;
  }
  return trySpend(cost);
}

function applyGarageLiveMods(): void {
  const mods = getMods(previewVehicleId);
  currentVehicle?.applyMods(mods);
  if (save.ownedVehicles.includes(previewVehicleId)) {
    persistNow(true);
  }
}

// Garage event bindings
gSelect.onchange = () => void selectGarageVehicle(gSelect.value);
$('g-prev').onclick = () => {
  const idx = VEHICLE_CATALOG.findIndex((v) => v.id === previewVehicleId);
  const next = VEHICLE_CATALOG[(idx - 1 + VEHICLE_CATALOG.length) % VEHICLE_CATALOG.length];
  void selectGarageVehicle(next.id);
};
$('g-next').onclick = () => {
  const idx = VEHICLE_CATALOG.findIndex((v) => v.id === previewVehicleId);
  const next = VEHICLE_CATALOG[(idx + 1) % VEHICLE_CATALOG.length];
  void selectGarageVehicle(next.id);
};
$('g-buy-car').onclick = () => {
  const spec = getVehicleSpec(previewVehicleId);
  if (save.ownedVehicles.includes(spec.id)) return;
  if (!trySpend(spec.price)) return;
  save.ownedVehicles.push(spec.id);
  save.inVehicleId = spec.id;
  syncGarageUI(spec.id);
  hud.toast(`Purchased ${spec.name}!`);
  persistNow(true);
};
$<HTMLInputElement>('g-color').oninput = (e) => {
  getMods(previewVehicleId).color = (e.target as HTMLInputElement).value;
  applyGarageLiveMods();
};
$<HTMLInputElement>('g-rim').oninput = (e) => {
  getMods(previewVehicleId).rimColor = (e.target as HTMLInputElement).value;
  applyGarageLiveMods();
};
$<HTMLSelectElement>('g-finish').onchange = (e) => {
  const val = (e.target as HTMLSelectElement).value as VehicleMods['finish'];
  const cost = val === 'matte' ? 900 : val === 'gloss' ? 500 : 0;
  if (!canModifyVehicle(cost)) return syncGarageUI(previewVehicleId);
  getMods(previewVehicleId).finish = val;
  applyGarageLiveMods();
};
$<HTMLSelectElement>('g-spoiler').onchange = (e) => {
  const val = (e.target as HTMLSelectElement).value as VehicleMods['spoiler'];
  const cost = val === 'wing' ? 4200 : val === 'gt' ? 2800 : val === 'lip' ? 1500 : 0;
  if (!canModifyVehicle(cost)) return syncGarageUI(previewVehicleId);
  getMods(previewVehicleId).spoiler = val;
  applyGarageLiveMods();
};
$<HTMLSelectElement>('g-bumper').onchange = (e) => {
  const val = (e.target as HTMLSelectElement).value as VehicleMods['bumper'];
  const cost = val === 'aero' ? 3400 : val === 'sport' ? 1800 : 0;
  if (!canModifyVehicle(cost)) return syncGarageUI(previewVehicleId);
  getMods(previewVehicleId).bumper = val;
  applyGarageLiveMods();
};
$<HTMLSelectElement>('g-kit').onchange = (e) => {
  const val = (e.target as HTMLSelectElement).value as VehicleMods['bodyKit'];
  const cost = val === 'carbon' ? 5500 : val === 'wide' ? 3600 : 0;
  if (!canModifyVehicle(cost)) return syncGarageUI(previewVehicleId);
  getMods(previewVehicleId).bodyKit = val;
  applyGarageLiveMods();
};
$<HTMLInputElement>('g-tint').oninput = (e) => {
  getMods(previewVehicleId).tint = Number((e.target as HTMLInputElement).value);
  applyGarageLiveMods();
};
$<HTMLSelectElement>('g-neon').onchange = (e) => {
  const val = (e.target as HTMLSelectElement).value;
  if (val && !canModifyVehicle(1200)) return syncGarageUI(previewVehicleId);
  getMods(previewVehicleId).neonColor = val;
  applyGarageLiveMods();
};
$<HTMLInputElement>('g-susp').oninput = (e) => {
  getMods(previewVehicleId).suspension = Number((e.target as HTMLInputElement).value);
  applyGarageLiveMods();
};
$('g-eng-up').onclick = () => {
  const m = getMods(previewVehicleId);
  if (m.engineLevel >= 3 || !canModifyVehicle(4500)) return;
  m.engineLevel++;
  syncGarageUI(previewVehicleId);
  persistNow(true);
};
$('g-brk-up').onclick = () => {
  const m = getMods(previewVehicleId);
  if (m.brakesLevel >= 3 || !canModifyVehicle(3000)) return;
  m.brakesLevel++;
  syncGarageUI(previewVehicleId);
  persistNow(true);
};
$('g-hnd-up').onclick = () => {
  const m = getMods(previewVehicleId);
  if (m.handlingLevel >= 3 || !canModifyVehicle(3500)) return;
  m.handlingLevel++;
  syncGarageUI(previewVehicleId);
  persistNow(true);
};
$('g-repair').onclick = () => {
  if (!canModifyVehicle(600)) return;
  physics.damage = 0;
  currentVehicle?.setDamage(0);
  hud.toast('Vehicle repaired!');
};
$('g-apply').onclick = () => {
  if (!save.ownedVehicles.includes(previewVehicleId)) {
    hud.toast('Buy this vehicle first, or choose an owned vehicle.');
    return;
  }
  save.inVehicleId = previewVehicleId;
  persistNow(true);
  closeAllDrawers();
  if (paused) setPaused(false);
  else hud.toast('Modifications saved!');
};

// --- Character Wardrobe Bindings ---
function syncCharacterUI(): void {
  $<HTMLSelectElement>('c-model').value = save.character.model;
  $<HTMLInputElement>('c-outfit').value = save.character.outfitColor;
  $<HTMLInputElement>('c-accent').value = save.character.accentColor;
  $<HTMLInputElement>('c-height').value = String(save.character.heightScale);
}
document.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((btn) => {
  btn.onclick = () => {
    const s = btn.dataset.style;
    if (s === 'urban') Object.assign(save.character, { outfitColor: '#1e3a5f', accentColor: '#e52b50', styleName: 'Urban Night' });
    if (s === 'street') Object.assign(save.character, { outfitColor: '#111827', accentColor: '#f59e0b', styleName: 'Street Racer' });
    if (s === 'coastal') Object.assign(save.character, { outfitColor: '#0284c7', accentColor: '#facc15', styleName: 'Coastal Casual' });
    if (s === 'formal') Object.assign(save.character, { outfitColor: '#334155', accentColor: '#e2e8f0', styleName: 'Executive' });
    syncCharacterUI();
    player.applyCustomization(save.character);
  };
});
$('c-apply').onclick = async () => {
  save.character.model = $<HTMLSelectElement>('c-model').value as 'xbot' | 'michelle';
  save.character.outfitColor = $<HTMLInputElement>('c-outfit').value;
  save.character.accentColor = $<HTMLInputElement>('c-accent').value;
  save.character.heightScale = Number($<HTMLInputElement>('c-height').value);
  await player.loadCharacterModel(save.character);
  persistNow(true);
  hud.toast('Character appearance saved!');
  closeAllDrawers();
};

// --- Settings Bindings ---
function syncSettingsUI(): void {
  $<HTMLSelectElement>('s-preset').value = save.settings.preset;
  $<HTMLSelectElement>('s-weather').value = save.settings.weather;
  $<HTMLInputElement>('s-time').value = String(save.settings.timeOfDay);
  const h = Math.floor(save.settings.timeOfDay);
  const m = Math.floor((save.settings.timeOfDay % 1) * 60);
  $('s-time-val').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  $<HTMLInputElement>('s-cycle').checked = save.settings.autoCycle;
  $<HTMLInputElement>('s-fov').value = String(save.settings.fov);
  $('s-fov-val').textContent = String(save.settings.fov);
  $<HTMLInputElement>('s-sens').value = String(save.settings.mouseSensitivity);
  $('s-sens-val').textContent = save.settings.mouseSensitivity.toFixed(1);
  $<HTMLInputElement>('s-vol').value = String(save.settings.volume);
  $<HTMLInputElement>('s-music').checked = save.settings.musicEnabled;
  $<HTMLInputElement>('s-mute').checked = save.settings.muted;
}
$<HTMLSelectElement>('s-preset').onchange = (e) => {
  save.settings.preset = (e.target as HTMLSelectElement).value as QualityPreset;
  gfx.applyPreset(save.settings.preset);
  persistNow(true);
};
$<HTMLSelectElement>('s-weather').onchange = (e) => {
  save.settings.weather = (e.target as HTMLSelectElement).value as WeatherMode;
  persistNow(true);
};
$<HTMLInputElement>('s-time').oninput = (e) => {
  save.settings.timeOfDay = Number((e.target as HTMLInputElement).value);
  syncSettingsUI();
};
$<HTMLInputElement>('s-cycle').onchange = (e) => {
  save.settings.autoCycle = (e.target as HTMLInputElement).checked;
};
$<HTMLInputElement>('s-fov').oninput = (e) => {
  save.settings.fov = Number((e.target as HTMLInputElement).value);
  $('s-fov-val').textContent = String(save.settings.fov);
};
$<HTMLInputElement>('s-sens').oninput = (e) => {
  save.settings.mouseSensitivity = Number((e.target as HTMLInputElement).value);
  $('s-sens-val').textContent = save.settings.mouseSensitivity.toFixed(1);
};
$<HTMLInputElement>('s-vol').oninput = (e) => {
  save.settings.volume = Number((e.target as HTMLInputElement).value);
  audio.setVolume(save.settings.volume, save.settings.muted, save.settings.musicEnabled);
};
$<HTMLInputElement>('s-music').onchange = (e) => {
  save.settings.musicEnabled = (e.target as HTMLInputElement).checked;
  audio.setVolume(save.settings.volume, save.settings.muted, save.settings.musicEnabled);
};
$<HTMLInputElement>('s-mute').onchange = (e) => {
  save.settings.muted = (e.target as HTMLInputElement).checked;
  audio.setVolume(save.settings.volume, save.settings.muted, save.settings.musicEnabled);
};
$('s-fullscreen').onclick = () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
};
$('s-save-now').onclick = () => persistNow(false);

// --- Missions & Fast Travel ---
document.querySelectorAll<HTMLButtonElement>('[data-mission]').forEach((btn) => {
  btn.onclick = () => {
    const type = btn.dataset.mission as MissionType;
    const m = missions.startMission(type);
    if (type === 'pursuit') police.triggerPursuit(2);
    closeAllDrawers();
    setPaused(false);
    hud.toast(`Mission Started: ${m.title}`);
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((btn) => {
  btn.onclick = () => {
    const id = btn.dataset.tp;
    const poi = city.pois.find((p) => p.id === id);
    if (!poi) return;
    if (interiors.active) {
      interiors.exit();
      city.group.visible = true;
    }
    if (player.active) {
      player.root.position.set(poi.x, 0.2, poi.z + 2);
    } else if (currentVehicle) {
      currentVehicle.root.position.set(poi.x, 0.1, poi.z + 4);
      physics.speed = 0;
    }
    closeAllDrawers();
    setPaused(false);
    hud.toast(`Fast-traveled to ${poi.name}`);
  };
});

// --- Menu & Drawer Navigation ---
$('btn-continue').hidden = !hasSavedGame();
$('btn-play').onclick = () => {
  if (!currentVehicle) { $('menu-status').textContent = 'Vehicle loading — please wait'; return; }
  setPaused(false);
  audio.unlock();
  audio.playUI('click');
};
$('btn-continue').onclick = () => {
  audio.unlock();
  audio.playUI('click');
  setPaused(false);
};
$('btn-newgame').onclick = async () => {
  audio.unlock();
  audio.playUI('click');
  save = await resetSaveData();
  await spawnVehicle(save.inVehicleId, new THREE.Vector3(0, 0, 0), 0);
  police.clearPursuit();
  missions.active = null;
  interiors.exit();
  city.group.visible = true;
  player.enterVehicle();
  setPaused(false);
  hud.toast('New Game started!');
};

document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach((btn) => {
  btn.onclick = () => {
    audio.unlock();
    audio.playUI('click');
    const panel = btn.dataset.panel!;
    openDrawer(`${panel}-drawer`);
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((btn) => {
  btn.onclick = () => {
    audio.playUI('click');
    closeAllDrawers();
  };
});

// --- Interaction Logic (E key for doors, interiors, benches, TV, bed, wardrobe, elevators) ---
function findPromptAndAction(): { label: string; run?: () => void } {
  const actorPos = player.active ? player.root.position : currentVehicle?.root.position;
  if (!actorPos) return { label: '' };

  if (interiors.active) {
    const inst = interiors.active;
    for (const z of inst.zones) {
      if (Math.hypot(actorPos.x - z.x, actorPos.z - z.z) < z.radius && Math.abs(actorPos.y - z.y) < 1.8) {
        return {
          label: z.label,
          run: () => {
            audio.playUI('door');
            if (z.kind === 'exit') {
              const prev = interiors.exit();
              city.group.visible = true;
              if (prev) player.root.position.copy(prev.exitReturn);
            } else if (z.kind === 'modshop') {
              openDrawer('garage-drawer');
            } else if (z.kind === 'dealership') {
              openDrawer('garage-drawer');
            } else if (z.kind === 'wardrobe') {
              openDrawer('character-drawer');
            } else if (z.kind === 'rest') {
              save.health = 100;
              save.settings.timeOfDay = (save.settings.timeOfDay + 8) % 24;
              hud.toast('Rested! Health restored & time advanced 8 hours.');
              persistNow(true);
            } else if (z.kind === 'tv' && inst.tvScreen) {
              inst.tvOn = !inst.tvOn;
              (inst.tvScreen.material as THREE.MeshStandardMaterial).emissiveIntensity = inst.tvOn ? 0.9 : 0;
              hud.toast(inst.tvOn ? 'TV turned ON' : 'TV turned OFF');
            } else if (z.kind === 'lights') {
              inst.lightsOn = !inst.lightsOn;
              for (const l of inst.lights) l.visible = inst.lightsOn;
              hud.toast(inst.lightsOn ? 'Lights ON' : 'Lights OFF');
            } else if (z.kind === 'furniture') {
              const styles: Array<'modern' | 'warm' | 'minimal'> = ['modern', 'warm', 'minimal'];
              const next = styles[(styles.indexOf(save.houseFurnitureStyle) + 1) % styles.length];
              save.houseFurnitureStyle = next;
              interiors.applyFurnitureStyle(next);
              hud.toast(`Furniture style: ${next.toUpperCase()}`);
              persistNow(true);
            } else if (z.kind === 'coffee') {
              if (trySpend(25)) {
                save.health = 100;
                hud.toast('Enjoyed espresso! Health restored to 100%.');
              }
            } else if (z.kind === 'elevator_up') {
              player.root.position.y = 4.58;
              hud.toast('Elevator: Level 2 Mezzanine');
            } else if (z.kind === 'elevator_down') {
              player.root.position.y = 0;
              hud.toast('Elevator: Ground Floor');
            } else if (z.kind === 'pursuit') {
              const prev = interiors.exit();
              city.group.visible = true;
              if (prev) player.root.position.copy(prev.exitReturn);
              missions.startMission('pursuit');
              police.triggerPursuit(2);
              hud.toast('Pursuit Challenge Active! Evade NCPD!');
            }
          },
        };
      }
    }
    return { label: `INSIDE ${inst.name.toUpperCase()}` };
  }

  // Outdoor enterable building doors
  for (const p of city.pois) {
    if (!p.enterable) continue;
    if (Math.hypot(actorPos.x - p.x, actorPos.z - p.z) < (player.active ? 3.8 : 6.0)) {
      const targetId = p.enterable as InteriorId;
      return {
        label: p.prompt ?? `E · Enter ${p.name}`,
        run: () => {
          audio.playUI('door');
          if (!player.active && currentVehicle) {
            player.exitVehicle(currentVehicle.root.position, physics.heading, city.colliders);
          }
          const inst = interiors.enter(targetId);
          city.group.visible = false;
          player.active = true;
          player.root.visible = true;
          player.root.position.copy(inst.spawn);
          hud.toast(`Entered ${inst.name}`);
        },
      };
    }
  }

  // Park benches
  if (player.active) {
    for (const b of city.benches) {
      if (Math.hypot(actorPos.x - b.x, actorPos.z - b.z) < 2.2) {
        return {
          label: player.sitting ? 'W · Stand up' : 'E · Sit on Bench',
          run: () => player.toggleSit(b),
        };
      }
    }
    // Own car prompt
    if (currentVehicle && player.root.position.distanceTo(currentVehicle.root.position) < 4.5) {
      return { label: 'F · Enter your vehicle' };
    }
    // Nearby traffic vehicle takeover
    const nearTraffic = traffic.findNearbyVehicle(player.root.position, 4.6);
    if (nearTraffic) {
      return { label: `F · Drive ${nearTraffic.name}` };
    }
  } else if (Math.abs(physics.speed) < 2.5) {
    return { label: 'F · Exit vehicle' };
  }
  return { label: '' };
}

// --- Keyboard & Pointer Actions ---
function handleKeyAction(code: string): void {
  if (code === 'Escape') {
    if (openDrawerId) {
      closeAllDrawers();
    } else {
      setPaused(!paused);
    }
    return;
  }
  if (paused || openDrawerId) return;

  if (code === 'KeyE') {
    findPromptAndAction().run?.();
  } else if (code === 'KeyF') {
    if (interiors.active) {
      hud.toast('Exit the building before entering a vehicle.');
      return;
    }
    if (!player.active) {
      if (Math.abs(physics.speed) > 4.0) {
        hud.toast('Slow down to exit the vehicle!');
        return;
      }
      if (currentVehicle) {
        player.exitVehicle(currentVehicle.root.position, physics.heading, city.colliders);
        hud.setPlayingVisible(true, false);
        audio.playUI('door');
      }
    } else if (currentVehicle && player.root.position.distanceTo(currentVehicle.root.position) < 4.8) {
      player.enterVehicle();
      hud.setPlayingVisible(true, true);
      audio.playUI('door');
    } else {
      const near = traffic.findNearbyVehicle(player.root.position, 4.8);
      if (near) {
        const pos = near.group.position.clone();
        const rot = near.group.rotation.y + Math.PI;
        near.group.visible = false;
        player.enterVehicle();
        void spawnVehicle(near.specId, pos, rot).then(() => {
          hud.setPlayingVisible(true, true);
          hud.toast(`Took over ${near.name}!`);
          if (near.isEmergency || Math.random() < 0.3) police.triggerPursuit(1);
        });
      }
    }
  } else if (code === 'KeyC') {
    if (player.active) camSys.cycleFoot();
    else camSys.cycleDrive();
    audio.playUI('click');
  } else if (code === 'KeyL') {
    lightsOn = !lightsOn;
    audio.playUI('click');
  } else if (code === 'KeyZ') {
    turnDir = turnDir === -1 ? 0 : -1;
  } else if (code === 'KeyX') {
    turnDir = turnDir === 1 ? 0 : 1;
  } else if (code === 'KeyH') {
    audio.playHorn(true);
    people.triggerReactionNear(player.active ? player.root.position : currentVehicle?.root.position ?? new THREE.Vector3(), 12, false);
  } else if (code === 'KeyV') {
    if (currentVehicle?.spec.siren) {
      sirenOn = !sirenOn;
      hud.toast(sirenOn ? 'Emergency Siren ON' : 'Emergency Siren OFF');
    }
  } else if (code === 'KeyQ') {
    if (player.active) {
      player.aiming = !player.aiming;
      hud.toast(player.aiming ? 'Pulse Blaster Ready (Click to Fire)' : 'Pulse Blaster Stowed');
    }
  } else if (code === 'KeyR') {
    if (currentVehicle && !player.active) {
      currentVehicle.root.position.set(0, 0.2, 0);
      physics.reset(0, 0, 0);
      hud.toast('Vehicle reset to Central Avenue.');
    }
  } else if (code === 'KeyM') {
    openDrawer('missions-drawer');
  } else if (code === 'KeyG') {
    openDrawer('garage-drawer');
  }
}

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!e.repeat) handleKeyAction(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});
window.addEventListener('blur', () => {
  Object.keys(keys).forEach((k) => (keys[k] = false));
});

// Touch controls
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((b) => {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    keys[b.dataset.key!] = true;
  };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => {
    keys[b.dataset.key!] = false;
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((b) => {
  b.onclick = () => handleKeyAction(b.dataset.action!);
});

// Mouse camera & blaster fire
gfx.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
gfx.renderer.domElement.addEventListener('pointerdown', (e) => {
  if (paused || openDrawerId) return;
  audio.unlock();
  if (player.active && e.button === 2) {
    player.aiming = !player.aiming;
    return;
  }
  if (player.active && player.aiming && e.button === 0) {
    const origin = player.root.position.clone().add(new THREE.Vector3(0, 1.38, 0));
    const dir = new THREE.Vector3(0, -Math.sin(player.pitch), -Math.cos(player.pitch)).applyAxisAngle(new THREE.Vector3(0, 1, 0), player.yaw);
    action.firePulse(origin, dir);
    audio.playPulse();
    return;
  }
  if (player.active && !window.matchMedia('(pointer: coarse)').matches) {
    try {
      const p = gfx.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch {
      // ignore pointer lock refusal
    }
  }
});
document.addEventListener('mousemove', (e) => {
  if (paused || openDrawerId || !player.active) return;
  if (document.pointerLockElement === gfx.renderer.domElement) {
    player.yaw -= e.movementX * 0.0024 * save.settings.mouseSensitivity;
    player.pitch = THREE.MathUtils.clamp(player.pitch + e.movementY * 0.0024 * save.settings.mouseSensitivity, -0.55, 0.72);
  }
});
window.addEventListener('resize', () => gfx.resize());

// --- Boot world ---
void spawnVehicle(save.inVehicleId, new THREE.Vector3(save.position.x, 0, save.position.z), save.position.yaw).then(() => {
  $('menu-status').textContent = 'Ready · Local GLB Assets Loaded';
}).catch((err: unknown) => {
  console.error('Vehicle startup failed', err);
  $('menu-status').textContent = 'Vehicle loading failed: ' + String(err);
});

// --- Main Loop ---
function loop(): void {
  requestAnimationFrame(() => {
    try { loop(); } catch (err) {
      console.error('Game frame failed', err);
      $('menu-status').textContent = 'Game error: ' + String(err);
      setPaused(true);
    }
  });
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  const inInterior = !!interiors.active;
  const activeColliders = interiors.active ? interiors.active.colliders : city.colliders;

  if (!paused && save.settings.autoCycle) {
    save.settings.timeOfDay = (save.settings.timeOfDay + dt * 0.04) % 24;
  }

  const focusPos = player.active
    ? player.root.position
    : currentVehicle?.root.position ?? new THREE.Vector3();

  const dayFactor = gfx.updateAtmosphere(
    save.settings.weather,
    save.settings.timeOfDay,
    focusPos,
    inInterior,
    weather.lightningFlash,
  );
  weather.update(dt, elapsed, save.settings.weather, focusPos, inInterior, dayFactor, () => audio.playThunder());
  city.update(dt, elapsed, dayFactor, save.settings.weather === 'rain' && !inInterior);
  interiors.update(dt);

  let drifting = false;
  if (!paused && !openDrawerId) {
    if (player.active) {
      player.update(
        dt,
        keys,
        activeColliders,
        {
          getGroundHeight: city.getGroundHeight,
          isInWater: city.isInWater,
          getSurface: city.getSurface,
          trafficCollides: (x, z) => traffic.collides(x, z),
          onFootstep: (s) => audio.playFootstep(s),
        },
        inInterior,
        currentVehicle?.root.position,
        save.settings.mouseSensitivity,
      );
      const isFirst = camSys.updateOnFoot(
        gfx.camera,
        player.root.position,
        player.yaw,
        player.pitch,
        player.aiming,
        activeColliders,
        dt,
        save.settings.fov,
      );
      player.root.visible = !isFirst;
    } else if (currentVehicle) {
      const steer = Number(!!(keys.KeyA || keys.ArrowLeft)) - Number(!!(keys.KeyD || keys.ArrowRight));
      const throttle = Number(!!(keys.KeyW || keys.ArrowUp));
      const brake = Number(!!(keys.KeyS || keys.ArrowDown));
      const handbrake = !!keys.Space;

      const res = physics.step(
        dt,
        currentVehicle,
        getMods(save.inVehicleId),
        { throttle, brake, steer, handbrake },
        city.colliders,
        (x, z) => traffic.collides(x, z),
        city.getGroundHeight,
        (impact) => {
          save.health = Math.max(10, save.health - impact * 0.45);
          if (impact > 14 && police.pursuitLevel === 0) {
            police.triggerPursuit(1);
            hud.toast('Collision spotted! Police pursuit triggered.');
          }
        },
      );
      drifting = res.drifting;
      currentVehicle.setLights(lightsOn, brake > 0 || handbrake, turnDir, sirenOn, elapsed);

      camSys.updateDriving(
        gfx.camera,
        currentVehicle.root.position,
        physics.heading,
        physics.speed,
        currentVehicle.spec.cameraHeight ?? 1.25,
        currentVehicle.spec.cameraLength ?? 6.2,
        city.colliders,
        dt,
        elapsed,
        save.settings.fov,
      );
      gfx.setSpeedBlur(Math.max(0, (Math.abs(physics.speed) - 24) / 38));
    }

    // Update AI, Police, Action & Missions
    traffic.update(dt, elapsed, focusPos, city.signals, !inInterior);
    people.update(dt, save.settings.weather, !inInterior);
    const policeState = police.update(dt, elapsed, focusPos, !inInterior);
    action.update(
      dt,
      city.arenaTargets,
      (pts) => {
        save.money += 350;
        if (action.score > save.missions.arenaHighScore) save.missions.arenaHighScore = action.score;
        audio.playUI('reward');
        hud.toast(`Target Hit! +${pts} pts (+$350)`);
      },
      (pos) => people.triggerReactionNear(pos, 5.5, true),
    );
    missions.update(
      dt,
      elapsed,
      focusPos,
      physics.speed,
      city.pois,
      save.missions.discoveredPOIs,
      police.pursuitLevel,
      (done) => {
        save.money += done.reward;
        save.missions.completedCount++;
        save.missions.completedIds.push(done.id);
        audio.playUI('reward');
        hud.toast(`Mission Complete! +$${done.reward.toLocaleString()}`);
        persistNow(true);
      },
      (failed) => {
        audio.playUI('error');
        hud.toast(`Mission Failed: ${failed.title}`);
      },
      (poi) => {
        save.money += 750;
        audio.playUI('reward');
        hud.toast(`Discovered ${poi.name}! +$750`);
      },
    );

    audio.update({
      active: true,
      driving: !player.active,
      speed: physics.speed,
      rpm: physics.rpm,
      enginePitch: currentVehicle?.spec.enginePitch ?? 1,
      drifting,
      weather: save.settings.weather,
      inInterior,
      sirenStrength: sirenOn ? 0.65 : policeState.sirenStrength,
      time: elapsed,
    });

    const promptInfo = findPromptAndAction();
    const locationName = interiors.active
      ? interiors.active.name
      : focusPos.z > 200
        ? 'Sunset Beach'
        : focusPos.x < -68 && focusPos.z < -68
          ? 'Central Park'
          : focusPos.x < -65
            ? 'Residential Hills'
            : focusPos.x > 65
              ? 'Apex District'
              : 'Downtown Core';

    hud.updateTelemetry({
      speed: physics.speed,
      gear: physics.gear,
      rpm: physics.rpm,
      cash: save.money,
      health: save.health,
      camName: player.active ? (player.aiming ? 'AIM' : FOOT_CAM_NAMES[camSys.footMode]) : DRIVE_CAM_NAMES[camSys.driveMode],
      locationName,
      timeOfDay: save.settings.timeOfDay,
      lights: lightsOn,
      turnDir,
      siren: sirenOn,
      damage: physics.damage,
      pursuitLevel: police.pursuitLevel,
      mission: missions.active,
      prompt: promptInfo.label,
      aiming: player.active && player.aiming,
      dt,
    });
    hud.drawMinimap(
      focusPos,
      player.active ? player.yaw : physics.heading,
      city.pois,
      police.unitPositions,
      missions.active,
      inInterior,
    );

    // Autosave every 25s
    saveCooldown += dt;
    if (saveCooldown > 25) {
      saveCooldown = 0;
      persistNow(true);
    }
  } else {
    // Menu / Garage showcase orbiting camera
    if (currentVehicle) {
      if (garageMode) {
        camSys.updateGarageOrbit(gfx.camera, currentVehicle.root.position, dt, elapsed);
      } else {
        camSys.updateMenuOrbit(gfx.camera, currentVehicle.root.position, dt, elapsed);
      }
      currentVehicle.setLights(true, false, 0, sirenOn, elapsed);
    }
    gfx.setSpeedBlur(0);
    audio.update({
      active: false,
      driving: false,
      speed: 0,
      rpm: 850,
      enginePitch: 1,
      drifting: false,
      weather: save.settings.weather,
      inInterior,
      sirenStrength: 0,
      time: elapsed,
    });
  }

  gfx.render();
}

requestAnimationFrame(loop);
