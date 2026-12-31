export type WeatherMode = 'rain' | 'night' | 'sunset' | 'fog' | 'day';
export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';
export type VehicleClass = 'supercar' | 'sports' | 'suv' | 'sedan' | 'truck' | 'motorcycle' | 'police' | 'taxi' | 'emergency' | 'bus';
export type InteriorId = 'house' | 'garage' | 'dealership' | 'police' | 'restaurant' | 'mall' | 'hotel';
export type MissionType = 'delivery' | 'race' | 'taxi' | 'parking' | 'arena' | 'pursuit';

export interface VehicleMods {
  color: string;
  finish: 'metallic' | 'matte' | 'gloss';
  rimColor: string;
  tireStyle: 'street' | 'sport' | 'offroad';
  spoiler: 'none' | 'lip' | 'gt' | 'wing';
  bumper: 'stock' | 'sport' | 'aero';
  bodyKit: 'stock' | 'wide' | 'carbon';
  tint: number; // 0..0.9
  neonColor: string; // '' for off
  suspension: number; // -0.12 .. +0.16
  engineLevel: number; // 0..3
  brakesLevel: number; // 0..3
  handlingLevel: number; // 0..3
}

export interface VehicleSpec {
  id: string;
  name: string;
  vehicleClass: VehicleClass;
  modelUrl: string;
  aoUrl?: string;
  price: number;
  defaultColor: string;
  targetLength: number;
  rotationY: number;
  accel: number;
  maxSpeed: number; // m/s
  braking: number;
  handling: number;
  mass: number;
  enginePitch: number;
  wheelRadius: number;
  hasInteriorCamera?: boolean;
  cameraHeight?: number;
  cameraLength?: number;
  siren?: boolean;
}

export interface CharacterCustomization {
  model: 'xbot' | 'michelle';
  outfitColor: string;
  accentColor: string;
  skinTone: string;
  hairColor: string;
  heightScale: number;
  styleName: string;
}

export interface GraphicsSettings {
  preset: QualityPreset;
  weather: WeatherMode;
  timeOfDay: number; // 0..24 hours
  autoCycle: boolean;
  fov: number; // 50..90
  mouseSensitivity: number; // 0.3..2.5
  volume: number; // 0..1
  muted: boolean;
  musicEnabled: boolean;
  invertY: boolean;
  showHints: boolean;
}

export interface MissionProgress {
  completedCount: number;
  completedIds: string[];
  discoveredPOIs: string[];
  bestRaceTime: number | null;
  arenaHighScore: number;
}

export interface SaveData {
  version: number;
  timestamp: number;
  money: number;
  health: number;
  position: { x: number; y: number; z: number; yaw: number };
  inVehicleId: string;
  ownedVehicles: string[];
  vehicleMods: Record<string, VehicleMods>;
  ownedProperties: string[];
  houseFurnitureStyle: 'modern' | 'warm' | 'minimal';
  character: CharacterCustomization;
  settings: GraphicsSettings;
  missions: MissionProgress;
}

export interface ColliderBox {
  x: number;
  z: number;
  hw: number; // half width X
  hd: number; // half depth Z
  maxY?: number;
  minY?: number;
  tag?: string;
}

export interface POIMarker {
  id: string;
  name: string;
  type: InteriorId | 'park' | 'beach' | 'arena' | 'hospital' | 'garage_ext' | 'house_ext';
  x: number;
  z: number;
  color: string;
  enterable?: InteriorId;
  prompt?: string;
}

export interface ActiveMission {
  id: string;
  type: MissionType;
  title: string;
  description: string;
  reward: number;
  timer: number;
  maxTimer: number;
  target: { x: number; z: number; radius: number };
  checkpoints?: Array<{ x: number; z: number }>;
  checkpointIndex?: number;
  progress?: number;
  goal?: number;
}

export interface DoorTrigger {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  action: () => void;
}
