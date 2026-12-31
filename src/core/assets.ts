import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./models/draco/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const rgbeLoader = new RGBELoader();
const texLoader = new THREE.TextureLoader();

const gltfCache = new Map<string, Promise<GLTF>>();
const hdrCache = new Map<string, Promise<THREE.DataTexture>>();
const texCache = new Map<string, Promise<THREE.Texture>>();

export function loadGLTF(url: string): Promise<GLTF> {
  let p = gltfCache.get(url);
  if (!p) {
    p = gltfLoader.loadAsync(url);
    gltfCache.set(url, p);
  }
  return p;
}

export function loadHDR(url: string): Promise<THREE.DataTexture> {
  let p = hdrCache.get(url);
  if (!p) {
    p = rgbeLoader.loadAsync(url);
    hdrCache.set(url, p);
  }
  return p;
}

export function loadTexture(url: string): Promise<THREE.Texture> {
  let p = texCache.get(url);
  if (!p) {
    p = texLoader.loadAsync(url);
    texCache.set(url, p);
  }
  return p;
}
