import * as THREE from 'three';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface PBRSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function finalizeTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormal(height: Float32Array, size: number, strength = 2.0): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const idx = (x: number, y: number) => ((y + size) % size) * size + ((x + size) % size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = height[idx(x - 1, y)];
      const hR = height[idx(x + 1, y)];
      const hD = height[idx(x, y - 1)];
      const hU = height[idx(x, y + 1)];
      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const p = (y * size + x) * 4;
      img.data[p] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      img.data[p + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      img.data[p + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createAsphaltPBR(repeatX = 2, repeatY = 24): PBRSet {
  const size = 512;
  const rng = makeRng(4207);
  const colorC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  colorC.width = colorC.height = size;
  roughC.width = roughC.height = size;
  const cCtx = colorC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const fine = (rng() - 0.5) * 28;
      const patch = Math.sin(x * 0.045) * Math.cos(y * 0.038) * 9 + Math.sin((x + y) * 0.025) * 6;
      const tireWear = Math.exp(-Math.pow((x / size - 0.3) * 7, 2)) + Math.exp(-Math.pow((x / size - 0.7) * 7, 2));
      const base = 44 + patch + fine - tireWear * 6;
      const p = i * 4;
      cImg.data[p] = Math.max(20, Math.min(95, base + 1));
      cImg.data[p + 1] = Math.max(20, Math.min(95, base + 1));
      cImg.data[p + 2] = Math.max(22, Math.min(102, base + 4));
      cImg.data[p + 3] = 255;

      // Rough matte asphalt (0.80 - 0.96), slightly smoother in tire tracks
      const rough = Math.max(185, Math.min(248, 224 + (rng() - 0.5) * 26 - tireWear * 26));
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rough;
      rImg.data[p + 3] = 255;
      height[i] = (base - 44) / 30;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle weathered hairline cracks
  cCtx.strokeStyle = 'rgba(20, 22, 26, 0.45)';
  cCtx.lineWidth = 1.2;
  for (let c = 0; c < 6; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    cCtx.beginPath();
    cCtx.moveTo(cx, cy);
    for (let s = 0; s < 14; s++) {
      cx += (rng() - 0.5) * 34;
      cy += (rng() - 0.5) * 34;
      cCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
  }

  const normalC = heightToNormal(height, size, 2.2);
  return {
    map: finalizeTexture(colorC, repeatX, repeatY, true),
    normalMap: finalizeTexture(normalC, repeatX, repeatY, false),
    roughnessMap: finalizeTexture(roughC, repeatX, repeatY, false),
  };
}

export function createSidewalkPBR(repeatX = 6, repeatY = 6): PBRSet {
  const size = 256;
  const rng = makeRng(881);
  const colorC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  colorC.width = colorC.height = size;
  roughC.width = roughC.height = size;
  const cCtx = colorC.getContext('2d')!;
  const rCtx = roughC.getContext('2d')!;
  const height = new Float32Array(size * size);

  cCtx.fillStyle = '#7e838c';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const shade = 116 + Math.floor((rng() - 0.5) * 18);
      cCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
      cCtx.fillRect(tx * step + 2, ty * step + 2, step - 4, step - 4);
      const rVal = 200 + Math.floor((rng() - 0.5) * 28);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(tx * step + 2, ty * step + 2, step - 4, step - 4);
    }
  }
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    const d = Math.floor(rng() * 18);
    cCtx.fillStyle = `rgba(${100 + d},${102 + d},${108 + d},0.35)`;
    cCtx.fillRect(x, y, 2, 2);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const seam = (x % step < 3 || y % step < 3) ? -0.6 : 0.0;
      height[y * size + x] = seam + (rng() - 0.5) * 0.14;
    }
  }
  return {
    map: finalizeTexture(colorC, repeatX, repeatY, true),
    normalMap: finalizeTexture(heightToNormal(height, size, 2.0), repeatX, repeatY, false),
    roughnessMap: finalizeTexture(roughC, repeatX, repeatY, false),
  };
}

export function createGrassPBR(repeatX = 12, repeatY = 12): PBRSet {
  const size = 256;
  const rng = makeRng(1337);
  const cC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  cC.width = cC.height = size;
  rC.width = rC.height = size;
  const cCtx = cC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  cCtx.fillStyle = '#2d4b2d';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ececec';
  rCtx.fillRect(0, 0, size, size);
  const height = new Float32Array(size * size);
  for (let i = 0; i < 16000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const g = 65 + Math.floor(rng() * 58);
    const r = 34 + Math.floor(rng() * 34);
    const b = 26 + Math.floor(rng() * 24);
    cCtx.fillStyle = `rgb(${r},${g},${b})`;
    cCtx.fillRect(x, y, 2, 3);
    height[Math.floor(y) * size + Math.floor(x)] = rng() * 0.8;
  }
  return {
    map: finalizeTexture(cC, repeatX, repeatY, true),
    normalMap: finalizeTexture(heightToNormal(height, size, 1.5), repeatX, repeatY, false),
    roughnessMap: finalizeTexture(rC, repeatX, repeatY, false),
  };
}

export function createSandPBR(repeatX = 10, repeatY = 6): PBRSet {
  const size = 256;
  const rng = makeRng(993);
  const cC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  cC.width = cC.height = size;
  rC.width = rC.height = size;
  const cCtx = cC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  const img = cCtx.createImageData(size, size);
  const height = new Float32Array(size * size);
  rCtx.fillStyle = '#ebebeb';
  rCtx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const ripple = Math.sin(y * 0.14 + Math.sin(x * 0.05) * 1.4) * 8;
      const grain = (rng() - 0.5) * 18;
      const p = i * 4;
      img.data[p] = Math.min(240, 198 + ripple + grain);
      img.data[p + 1] = Math.min(228, 178 + ripple + grain);
      img.data[p + 2] = Math.min(200, 138 + ripple * 0.7 + grain);
      img.data[p + 3] = 255;
      height[i] = ripple * 0.08 + (rng() - 0.5) * 0.12;
    }
  }
  cCtx.putImageData(img, 0, 0);
  return {
    map: finalizeTexture(cC, repeatX, repeatY, true),
    normalMap: finalizeTexture(heightToNormal(height, size, 1.8), repeatX, repeatY, false),
    roughnessMap: finalizeTexture(rC, repeatX, repeatY, false),
  };
}

export function createBuildingFacadeTexture(
  variant: 'glass' | 'brick' | 'modern' | 'concrete' | 'hotel' | 'residential',
  seed = 11,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const rng = makeRng(seed);
  const cC = document.createElement('canvas');
  const eC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  cC.width = eC.width = rC.width = w;
  cC.height = eC.height = rC.height = h;
  const cCtx = cC.getContext('2d')!;
  const eCtx = eC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;

  const wallColors: Record<typeof variant, string> = {
    glass: '#1a2736',
    brick: '#6e4537',
    modern: '#343b46',
    concrete: '#5d626a',
    hotel: '#2c2f3b',
    residential: '#b8aa98',
  };
  cCtx.fillStyle = wallColors[variant];
  cCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = variant === 'glass' ? '#3a3a3a' : '#d2d2d2';
  rCtx.fillRect(0, 0, w, h);

  // Subtle surface noise
  for (let i = 0; i < 4500; i++) {
    const x = rng() * w;
    const y = rng() * h;
    cCtx.fillStyle = `rgba(${rng() > 0.5 ? 255 : 0},${rng() > 0.5 ? 255 : 0},${rng() > 0.5 ? 255 : 0},0.035)`;
    cCtx.fillRect(x, y, 4, 2);
  }

  const cols = variant === 'glass' ? 8 : variant === 'residential' ? 4 : 6;
  const rows = variant === 'glass' ? 12 : variant === 'residential' ? 5 : 9;
  const cw = w / cols;
  const rh = h / rows;

  // Floor slab trim lines
  for (let r = 0; r < rows; r++) {
    cCtx.fillStyle = variant === 'glass' ? '#2c3d52' : 'rgba(20,22,28,0.32)';
    cCtx.fillRect(0, r * rh, w, variant === 'glass' ? 6 : 4);
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const padX = variant === 'glass' ? 4 : variant === 'residential' ? 18 : 10;
      const padY = variant === 'glass' ? 8 : 10;
      const wx = c * cw + padX;
      const wy = r * rh + padY;
      const ww = cw - padX * 2;
      const wh = rh - padY * 1.8;

      const litProb = variant === 'hotel' ? 0.58 : variant === 'glass' ? 0.48 : 0.42;
      const lit = rng() < litProb;
      const warm = rng() < 0.62;
      const winCol = lit
        ? (warm ? '#f4c98f' : '#8ed0f7')
        : (variant === 'glass' ? '#20354d' : '#1b2633');

      cCtx.fillStyle = winCol;
      cCtx.fillRect(wx, wy, ww, wh);
      rCtx.fillStyle = '#1c1c1c';
      rCtx.fillRect(wx, wy, ww, wh);

      // Curtain/mullion hint
      cCtx.fillStyle = 'rgba(0,0,0,0.22)';
      cCtx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      if (variant === 'residential') {
        cCtx.fillStyle = '#ddd3c4';
        cCtx.fillRect(wx - 3, wy + wh, ww + 6, 5);
      }

      if (lit) {
        const alpha = 0.45 + rng() * 0.5;
        eCtx.fillStyle = warm
          ? `rgba(255, 200, 130, ${alpha})`
          : `rgba(130, 205, 255, ${alpha})`;
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        // Interior blind silhouette
        if (rng() < 0.45) {
          eCtx.fillStyle = 'rgba(0,0,0,0.45)';
          eCtx.fillRect(wx, wy, ww, wh * (0.25 + rng() * 0.35));
        }
      }
    }
  }

  return {
    map: finalizeTexture(cC, 1, 1, true),
    emissiveMap: finalizeTexture(eC, 1, 1, true),
    roughnessMap: finalizeTexture(rC, 1, 1, false),
  };
}

export function createWoodTexture(repeatX = 3, repeatY = 3, dark = false): THREE.CanvasTexture {
  const size = 256;
  const rng = makeRng(dark ? 512 : 256);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const baseR = dark ? 74 : 138;
  const baseG = dark ? 52 : 98;
  const baseB = dark ? 38 : 66;
  ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6; i++) {
    const py = i * (size / 6);
    ctx.fillStyle = `rgba(0,0,0,0.22)`;
    ctx.fillRect(0, py, size, 2);
    for (let s = 0; s < 32; s++) {
      const shade = Math.floor((rng() - 0.5) * 24);
      ctx.fillStyle = `rgb(${baseR + shade},${baseG + shade},${baseB + shade})`;
      ctx.fillRect(0, py + 2 + rng() * (size / 6 - 3), size, 2);
    }
  }
  return finalizeTexture(c, repeatX, repeatY, true);
}

export function createGarageFloorTexture(repeatX = 4, repeatY = 4): PBRSet {
  const size = 256;
  const rng = makeRng(701);
  const cC = document.createElement('canvas');
  const rC = document.createElement('canvas');
  cC.width = cC.height = size;
  rC.width = rC.height = size;
  const cCtx = cC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;
  cCtx.fillStyle = '#262c36';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5f5f5f';
  rCtx.fillRect(0, 0, size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      cCtx.strokeStyle = '#3d4756';
      cCtx.lineWidth = 3;
      cCtx.strokeRect(x * 128, y * 128, 128, 128);
    }
  }
  for (let i = 0; i < 5000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const d = Math.floor(rng() * 14);
    cCtx.fillStyle = `rgba(${40 + d},${46 + d},${56 + d},0.35)`;
    cCtx.fillRect(x, y, 2, 2);
    height[Math.floor(y) * size + Math.floor(x)] = (rng() - 0.5) * 0.25;
  }
  return {
    map: finalizeTexture(cC, repeatX, repeatY, true),
    normalMap: finalizeTexture(heightToNormal(height, size, 1.4), repeatX, repeatY, false),
    roughnessMap: finalizeTexture(rC, repeatX, repeatY, false),
  };
}

export function createSignTexture(title: string, subtitle: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText(title, c.width / 2, 82);
  ctx.fillStyle = accent;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(subtitle, c.width / 2, 126);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPuddleAlphaTexture(): THREE.CanvasTexture {
  const size = 256;
  const rng = makeRng(31415);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6; i++) {
    const cx = 128 + (rng() - 0.5) * 70;
    const cy = 128 + (rng() - 0.5) * 70;
    const r = 42 + rng() * 55;
    const g = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.65, 'rgba(210,210,210,0.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
