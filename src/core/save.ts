import type { SaveData, VehicleMods, GraphicsSettings, CharacterCustomization } from '../types';

const SAVE_KEY = 'night_circuit_6_save_v1';
const DB_NAME = 'night_circuit_6_db';
const STORE_NAME = 'saves';

export function defaultVehicleMods(color = '#d21b35'): VehicleMods {
  return {
    color,
    finish: 'metallic',
    rimColor: '#c8d0dc',
    tireStyle: 'street',
    spoiler: 'none',
    bumper: 'stock',
    bodyKit: 'stock',
    tint: 0.35,
    neonColor: '',
    suspension: 0,
    engineLevel: 0,
    brakesLevel: 0,
    handlingLevel: 0,
  };
}

export function defaultSettings(): GraphicsSettings {
  return {
    preset: 'high',
    weather: 'night',
    timeOfDay: 21.5,
    autoCycle: true,
    fov: 68,
    mouseSensitivity: 1.0,
    volume: 0.7,
    muted: false,
    musicEnabled: true,
    invertY: false,
    showHints: true,
  };
}

export function defaultCharacter(): CharacterCustomization {
  return {
    model: 'xbot',
    outfitColor: '#1e3a5f',
    accentColor: '#e52b50',
    skinTone: '#d4a373',
    hairColor: '#241c17',
    heightScale: 1.0,
    styleName: 'Urban Night',
  };
}

export function createDefaultSave(): SaveData {
  return {
    version: 6,
    timestamp: Date.now(),
    money: 125000,
    health: 100,
    position: { x: 0, y: 0, z: 0, yaw: 0 },
    inVehicleId: 'vortex_gt',
    ownedVehicles: ['vortex_gt', 'metro_sedan'],
    vehicleMods: {
      vortex_gt: defaultVehicleMods('#d21b35'),
      metro_sedan: defaultVehicleMods('#8fa0b5'),
    },
    ownedProperties: ['starter_house'],
    houseFurnitureStyle: 'modern',
    character: defaultCharacter(),
    settings: defaultSettings(),
    missions: {
      completedCount: 0,
      completedIds: [],
      discoveredPOIs: ['garage'],
      bestRaceTime: null,
      arenaHighScore: 0,
    },
  };
}

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function hasSavedGame(): boolean {
  try {
    return !!localStorage.getItem(SAVE_KEY);
  } catch {
    return false;
  }
}

export function loadSaveSync(): SaveData {
  const base = createDefaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...base,
      ...parsed,
      position: { ...base.position, ...(parsed.position ?? {}) },
      character: { ...base.character, ...(parsed.character ?? {}) },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
      missions: { ...base.missions, ...(parsed.missions ?? {}) },
      vehicleMods: { ...base.vehicleMods, ...(parsed.vehicleMods ?? {}) },
      ownedVehicles: Array.isArray(parsed.ownedVehicles) && parsed.ownedVehicles.length
        ? parsed.ownedVehicles
        : base.ownedVehicles,
      ownedProperties: Array.isArray(parsed.ownedProperties) && parsed.ownedProperties.length
        ? parsed.ownedProperties
        : base.ownedProperties,
    };
  } catch {
    return base;
  }
}

export async function persistSave(data: SaveData): Promise<void> {
  data.timestamp = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // quota fallback
  }
  const db = await openDB();
  if (db) {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(data, 'slot0');
    } catch {
      // ignore IndexedDB error
    }
  }
}

export async function resetSaveData(): Promise<SaveData> {
  const fresh = createDefaultSave();
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
  await persistSave(fresh);
  return fresh;
}
