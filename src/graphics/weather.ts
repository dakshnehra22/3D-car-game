import * as THREE from 'three';
import type { WeatherMode } from '../types';

export class WeatherSystem {
  readonly rain: THREE.Points;
  readonly clouds: THREE.Group;
  readonly stars: THREE.Points;
  readonly ocean: THREE.Mesh;
  private oceanMat: THREE.ShaderMaterial;
  private rainData: Float32Array;
  private thunderTimer = 11;
  lightningFlash = 0;

  constructor(scene: THREE.Scene, maxRain = 4500) {
    // Rain particles
    this.rainData = new Float32Array(maxRain * 3);
    for (let i = 0; i < maxRain; i++) {
      this.rainData[i * 3] = (Math.random() - 0.5) * 90;
      this.rainData[i * 3 + 1] = Math.random() * 36;
      this.rainData[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainData, 3));
    const rm = new THREE.PointsMaterial({
      color: 0xaad0f5,
      size: 0.14,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.rain = new THREE.Points(rg, rm);
    this.rain.frustumCulled = false;
    scene.add(this.rain);

    // Night starfield
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const r = 460;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xe6eeff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.78 }),
    );
    scene.add(this.stars);

    // Layered drifting clouds
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const puffGeo = new THREE.SphereGeometry(18, 8, 6);
    for (let i = 0; i < 28; i++) {
      const cluster = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.scale.set(1.8 + Math.random(), 0.35 + Math.random() * 0.18, 1.3 + Math.random());
        puff.position.set((p - 1) * 16, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 10);
        cluster.add(puff);
      }
      cluster.position.set(
        (Math.random() - 0.5) * 680,
        130 + Math.random() * 45,
        (Math.random() - 0.5) * 680,
      );
      this.clouds.add(cluster);
    }
    scene.add(this.clouds);

    // Animated GLSL coastal ocean south of beach (z > 224)
    this.oceanMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uDeepColor: { value: new THREE.Color(0x09243d) },
        uShallowColor: { value: new THREE.Color(0x1b6d8c) },
        uSunColor: { value: new THREE.Color(0xdbe8ff) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying float vWave;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec3 p = position;
          float w = sin(p.x * 0.08 + uTime * 1.4) * 0.32 + cos(p.y * 0.11 + uTime * 1.1) * 0.24;
          p.z += w;
          vWave = w;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying float vWave;
        varying vec3 vWorld;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float nx = cos(vWorld.x * 0.18 + uTime * 1.7) * 0.14;
          float nz = sin(vWorld.z * 0.21 + uTime * 1.3) * 0.16;
          vec3 n = normalize(vec3(nx, 1.0, nz));
          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
          float shore = smoothstep(0.0, 0.09, vUv.y);
          vec3 water = mix(uShallowColor, uDeepColor, shore);
          float spec = pow(max(dot(reflect(-uSunDir, n), viewDir), 0.0), 48.0);
          float foam = smoothstep(0.055, 0.0, vUv.y + sin(vWorld.x * 0.16 + uTime * 2.1) * 0.014) * 0.55;
          vec3 col = water + uSunColor * (fresnel * 0.25 + spec * 0.6) + vec3(foam * 0.85);
          gl_FragColor = vec4(col, 0.9);
        }
      `,
    });
    const oceanGeo = new THREE.PlaneGeometry(1000, 320, 80, 32);
    this.ocean = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.ocean.rotation.x = -Math.PI / 2;
    this.ocean.position.set(0, -0.35, 384);
    scene.add(this.ocean);
  }

  update(
    dt: number,
    elapsed: number,
    weather: WeatherMode,
    focus: THREE.Vector3,
    inInterior: boolean,
    dayFactor: number,
    onThunder?: () => void,
  ): void {
    const isRain = weather === 'rain' && !inInterior;
    this.rain.visible = isRain;
    if (isRain) {
      this.rain.position.set(focus.x, 0, focus.z);
      const pos = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = this.rainData[i * 3 + 1] - dt * 26;
        if (y < 0) y = 36;
        this.rainData[i * 3 + 1] = y;
      }
      pos.needsUpdate = true;

      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 14 + Math.random() * 18;
        this.lightningFlash = 1.0;
        onThunder?.();
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.4);
    }

    this.stars.visible = !inInterior && dayFactor < 0.3 && weather !== 'fog';
    this.stars.position.set(focus.x, 0, focus.z);

    this.clouds.visible = !inInterior;
    this.clouds.children.forEach((c, idx) => {
      c.position.x += dt * (1.2 + (idx % 4) * 0.45);
      if (c.position.x > 360) c.position.x = -360;
    });

    this.oceanMat.uniforms.uTime.value = elapsed;
    if (weather === 'day') {
      this.oceanMat.uniforms.uDeepColor.value.setHex(0x0c4a6e);
      this.oceanMat.uniforms.uShallowColor.value.setHex(0x229cb8);
      this.oceanMat.uniforms.uSunColor.value.setHex(0xfff1cc);
    } else if (weather === 'sunset') {
      this.oceanMat.uniforms.uDeepColor.value.setHex(0x1f2847);
      this.oceanMat.uniforms.uShallowColor.value.setHex(0x7d4c5c);
      this.oceanMat.uniforms.uSunColor.value.setHex(0xffa76b);
    } else {
      this.oceanMat.uniforms.uDeepColor.value.setHex(0x071a2d);
      this.oceanMat.uniforms.uShallowColor.value.setHex(0x13445e);
      this.oceanMat.uniforms.uSunColor.value.setHex(0x9bc4f7);
    }
  }
}
