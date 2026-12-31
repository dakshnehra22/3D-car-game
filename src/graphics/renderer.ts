import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadHDR } from '../core/assets';
import { QUALITY_PRESETS } from '../core/settings';
import type { QualityPreset, WeatherMode } from '../types';

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.04 },
    uVignette: { value: 0.28 },
    uTint: { value: new THREE.Vector3(1.0, 1.0, 1.02) },
    uSpeedBlur: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    uniform vec3 uTint;
    uniform float uSpeedBlur;
    varying vec2 vUv;
    void main() {
      vec2 center = vUv - 0.5;
      float dist = length(center);
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (uSpeedBlur > 0.002 && dist > 0.18) {
        vec2 dir = center * uSpeedBlur * (dist - 0.18) * 0.032;
        col = col * 0.5
            + texture2D(tDiffuse, vUv - dir).rgb * 0.28
            + texture2D(tDiffuse, vUv - dir * 2.0).rgb * 0.22;
      }
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      col *= uTint;
      float vig = smoothstep(0.95, 0.32, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class GraphicsEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly gradePass: ShaderPass;
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly moon: THREE.DirectionalLight;
  readonly pmrem: THREE.PMREMGenerator;

  private envTextures: Partial<Record<'night' | 'sunset' | 'day', THREE.Texture>> = {};
  private currentPreset: QualityPreset = 'high';
  private activeEnvKey = '';

  constructor(fov = 68) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    document.body.prepend(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1222);
    this.scene.fog = new THREE.FogExp2(0x0b1222, 0.0042);

    this.camera = new THREE.PerspectiveCamera(fov, window.innerWidth / window.innerHeight, 0.12, 720);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    const fallbackEnv = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = fallbackEnv;

    this.hemi = new THREE.HemisphereLight(0x88b4f8, 0x262030, 0.9);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, {
      left: -65,
      right: 65,
      top: 65,
      bottom: -65,
      near: 1,
      far: 200,
    });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    this.moon = new THREE.DirectionalLight(0x8eb8ff, 0.9);
    this.moon.position.set(-40, 60, -35);
    this.scene.add(this.moon);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.22,
      0.42,
      1.25,
    );
    this.composer.addPass(this.bloom);
    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(new OutputPass());

    void this.preloadHDRIs();
  }

  private async preloadHDRIs(): Promise<void> {
    const entries: Array<['night' | 'sunset' | 'day', string]> = [
      ['night', './hdri/night.hdr'],
      ['sunset', './hdri/sunset.hdr'],
      ['day', './hdri/day.hdr'],
    ];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const hdr = await loadHDR(url);
          hdr.mapping = THREE.EquirectangularReflectionMapping;
          this.envTextures[key] = this.pmrem.fromEquirectangular(hdr).texture;
          hdr.dispose();
          if (this.activeEnvKey === key) {
            this.scene.environment = this.envTextures[key]!;
          }
        } catch {
          // keep RoomEnvironment fallback
        }
      }),
    );
  }

  applyPreset(preset: QualityPreset): void {
    this.currentPreset = preset;
    const cfg = QUALITY_PRESETS[preset];
    const dpr = Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap);
    this.renderer.setPixelRatio(dpr);
    this.composer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = cfg.shadowsEnabled;
    if (this.sun.shadow.mapSize.x !== cfg.shadowMapSize) {
      this.sun.shadow.mapSize.set(cfg.shadowMapSize, cfg.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.bloom.enabled = cfg.bloomEnabled;
    this.bloom.strength = cfg.bloomStrength;
    this.camera.far = cfg.drawDistance;
    this.camera.updateProjectionMatrix();
    this.scene.environmentIntensity = cfg.envIntensity;
  }

  updateAtmosphere(
    weather: WeatherMode,
    timeOfDay: number,
    focusPos: THREE.Vector3,
    inInterior: boolean,
    lightningFlash = 0,
  ): number {
    const hour = ((timeOfDay % 24) + 24) % 24;
    let envKey: 'night' | 'sunset' | 'day' = 'night';
    let dayFactor = 0;

    if (weather === 'day') {
      envKey = 'day';
      dayFactor = 1;
    } else if (weather === 'sunset') {
      envKey = 'sunset';
      dayFactor = 0.55;
    } else if (weather === 'night' || weather === 'rain') {
      envKey = 'night';
      dayFactor = 0.08;
    } else if (weather === 'fog') {
      envKey = hour >= 6 && hour <= 18 ? 'day' : 'night';
      dayFactor = hour >= 6 && hour <= 18 ? 0.5 : 0.12;
    } else {
      if (hour >= 7 && hour <= 17) {
        envKey = 'day';
        dayFactor = 1;
      } else if ((hour >= 5.5 && hour < 7) || (hour > 17 && hour <= 19.5)) {
        envKey = 'sunset';
        dayFactor = 0.55;
      } else {
        envKey = 'night';
        dayFactor = 0.08;
      }
    }

    if (this.activeEnvKey !== envKey) {
      this.activeEnvKey = envKey;
      const tex = this.envTextures[envKey];
      if (tex) this.scene.environment = tex;
    }

    const skyColor = new THREE.Color();
    if (inInterior) {
      skyColor.setHex(0x10131a);
    } else if (weather === 'day') {
      skyColor.setHex(0x7caad4);
    } else if (weather === 'sunset') {
      skyColor.setHex(0xd97d54);
    } else if (weather === 'fog') {
      skyColor.setHex(hour >= 6 && hour <= 18 ? 0x6b7c8e : 0x162133);
    } else if (weather === 'rain') {
      skyColor.setHex(0x0d1526);
    } else {
      skyColor.setHex(0x091122);
    }

    if (lightningFlash > 0) {
      skyColor.lerp(new THREE.Color(0xdbe8ff), lightningFlash * 0.65);
    }

    this.scene.background = skyColor;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(skyColor);
    fog.density = inInterior
      ? 0.008
      : weather === 'fog'
        ? 0.017
        : weather === 'rain'
          ? 0.0068
          : weather === 'day'
            ? 0.0018
            : 0.0036;

    const sunAngle = ((hour - 6) / 12) * Math.PI;
    const sx = Math.cos(sunAngle) * 70;
    const sy = Math.max(18, Math.sin(sunAngle) * 80);
    this.sun.position.set(focusPos.x + sx, focusPos.y + sy, focusPos.z + 32);
    this.sun.target.position.copy(focusPos);

    if (inInterior) {
      this.sun.intensity = 0.2;
      this.moon.intensity = 0.1;
      this.hemi.intensity = 0.45;
      this.renderer.toneMappingExposure = 1.0;
    } else if (weather === 'day') {
      this.sun.color.setHex(0xfff4dc);
      this.sun.intensity = 2.6;
      this.moon.intensity = 0.15;
      this.hemi.color.setHex(0xb4d7ff);
      this.hemi.groundColor.setHex(0x4f473e);
      this.hemi.intensity = 1.25;
      this.renderer.toneMappingExposure = 0.96;
    } else if (weather === 'sunset') {
      this.sun.color.setHex(0xff9b5e);
      this.sun.intensity = 2.2;
      this.moon.intensity = 0.35;
      this.hemi.color.setHex(0xffc394);
      this.hemi.groundColor.setHex(0x3a2835);
      this.hemi.intensity = 1.05;
      this.renderer.toneMappingExposure = 1.04;
    } else {
      this.sun.color.setHex(0x9abfff);
      this.sun.intensity = 1.15 + lightningFlash * 4.5;
      this.moon.intensity = 0.85;
      this.hemi.color.setHex(0x7ca2df);
      this.hemi.groundColor.setHex(0x1f1928);
      this.hemi.intensity = weather === 'fog' ? 1.15 : 0.92;
      this.renderer.toneMappingExposure = 1.12;
    }

    // Color grading tint by weather/time
    if (weather === 'sunset') {
      this.gradePass.uniforms.uTint.value.set(1.06, 0.98, 0.92);
      this.gradePass.uniforms.uSaturation.value = 1.15;
    } else if (weather === 'day') {
      this.gradePass.uniforms.uTint.value.set(1.02, 1.01, 0.99);
      this.gradePass.uniforms.uSaturation.value = 1.04;
    } else {
      this.gradePass.uniforms.uTint.value.set(0.96, 0.99, 1.06);
      this.gradePass.uniforms.uSaturation.value = 1.1;
    }

    const cfg = QUALITY_PRESETS[this.currentPreset];
    this.gradePass.uniforms.uVignette.value = cfg.vignetteEnabled ? 0.28 : 0.0;
    return dayFactor;
  }

  setSpeedBlur(ratio: number): void {
    this.gradePass.uniforms.uSpeedBlur.value = Math.max(0, Math.min(1, ratio));
  }

  resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  render(): void {
    this.composer.render();
  }
}
