import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import * as T from 'three';
export async function loadCar(url){const gltf=await new GLTFLoader().loadAsync(url);return gltf.scene}
export async function loadEnvironment(scene,url){const texture=await new RGBELoader().loadAsync(url);texture.mapping=T.EquirectangularReflectionMapping;scene.environment=texture;return texture}
