import type { QualityPreset } from '../types';

export interface PresetConfig {
  label: string;
  pixelRatioCap: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  vignetteEnabled: boolean;
  drawDistance: number;
  rainCount: number;
  trafficCount: number;
  pedestrianCount: number;
  puddlesEnabled: boolean;
  treeDetail: number;
  envIntensity: number;
}

export const QUALITY_PRESETS: Record<QualityPreset, PresetConfig> = {
  low: {
    label: 'Low',
    pixelRatioCap: 0.75,
    shadowMapSize: 512,
    shadowsEnabled: false,
    bloomEnabled: false,
    bloomStrength: 0,
    vignetteEnabled: true,
    drawDistance: 360,
    rainCount: 800,
    trafficCount: 14,
    pedestrianCount: 18,
    puddlesEnabled: false,
    treeDetail: 0.6,
    envIntensity: 0.85,
  },
  medium: {
    label: 'Medium',
    pixelRatioCap: 1.0,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.16,
    vignetteEnabled: true,
    drawDistance: 520,
    rainCount: 1800,
    trafficCount: 22,
    pedestrianCount: 28,
    puddlesEnabled: true,
    treeDetail: 0.8,
    envIntensity: 1.0,
  },
  high: {
    label: 'High',
    pixelRatioCap: 1.5,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.24,
    vignetteEnabled: true,
    drawDistance: 680,
    rainCount: 3000,
    trafficCount: 28,
    pedestrianCount: 38,
    puddlesEnabled: true,
    treeDetail: 1.0,
    envIntensity: 1.15,
  },
  ultra: {
    label: 'Ultra',
    pixelRatioCap: 2.0,
    shadowMapSize: 4096,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.28,
    vignetteEnabled: true,
    drawDistance: 850,
    rainCount: 4500,
    trafficCount: 34,
    pedestrianCount: 48,
    puddlesEnabled: true,
    treeDetail: 1.2,
    envIntensity: 1.3,
  },
};
