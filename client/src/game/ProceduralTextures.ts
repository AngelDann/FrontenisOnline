import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.Texture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  /** Cuando existe, comparte la misma textura ORM que roughnessMap (R = AO, G = Roughness). */
  aoMap?: THREE.DataTexture;
}

const sharedTextures = new Set<THREE.Texture>();
let maxTextureAnisotropy = 4;

export function getMaxTextureAnisotropy(): number {
  return maxTextureAnisotropy;
}

export function setMaxTextureAnisotropy(maxAniso: number): void {
  const clamped = Math.max(1, Math.min(16, Math.floor(maxAniso)));
  if (clamped === maxTextureAnisotropy) return;
  maxTextureAnisotropy = clamped;
  for (const tex of sharedTextures) {
    if (tex.anisotropy !== clamped) {
      tex.anisotropy = clamped;
      tex.needsUpdate = true;
    }
  }
}

function trackShared<T extends THREE.Texture>(tex: T): T {
  sharedTextures.add(tex);
  return tex;
}

let cachedSoftGlowTex: THREE.CanvasTexture | null = null;
let cachedContactAoTex: THREE.CanvasTexture | null = null;
let cachedEdgeAoTex: THREE.CanvasTexture | null = null;
let cachedBallRubberPBR: { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } | null = null;
let cachedCarbonFiberPBR: { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } | null = null;

export function disposeProceduralTextures(): void {
  for (const tex of sharedTextures) {
    tex.dispose();
  }
  sharedTextures.clear();
  cachedSoftGlowTex = null;
  cachedContactAoTex = null;
  cachedEdgeAoTex = null;
  cachedBallRubberPBR = null;
  cachedCarbonFiberPBR = null;
}

export function createTextureRegistry() {
  const local: THREE.Texture[] = [];
  return {
    add<T extends THREE.Texture>(tex: T): T {
      local.push(tex);
      return tex;
    },
    dispose() {
      for (const tex of local) tex.dispose();
      local.length = 0;
    },
  };
}

// Deterministic seeded hash & tileable value/FBM noise
export function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

export function valueNoiseTileable2D(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed: number,
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);

  const ix0 = mod(x0, periodX);
  const ix1 = mod(x0 + 1, periodX);
  const iy0 = mod(y0, periodY);
  const iy1 = mod(y0 + 1, periodY);

  const v00 = hash2D(ix0, iy0, seed);
  const v10 = hash2D(ix1, iy0, seed);
  const v01 = hash2D(ix0, iy1, seed);
  const v11 = hash2D(ix1, iy1, seed);

  return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
}

export function fbmTileable2D(
  u: number,
  v: number,
  baseFreqX: number,
  baseFreqY: number,
  octaves: number,
  seed: number,
  persistence = 0.5,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;

  for (let o = 0; o < octaves; o++) {
    sum += valueNoiseTileable2D(u * fx, v * fy, fx, fy, seed + o * 101) * amp;
    norm += amp;
    amp *= persistence;
    fx *= 2;
    fy *= 2;
  }
  return sum / Math.max(norm, 1e-6);
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r * 255, c.g * 255, c.b * 255];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function configureTexture(
  tex: THREE.Texture,
  colorSpace: THREE.ColorSpace,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): void {
  tex.colorSpace = colorSpace;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxTextureAnisotropy;
  tex.needsUpdate = true;
}

export function heightToNormalMap(
  heights: Float32Array,
  width: number,
  height: number,
  strength: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  const sample = (x: number, y: number): number => {
    const sx = wrap ? mod(x, width) : Math.max(0, Math.min(width - 1, x));
    const sy = wrap ? mod(y, height) : Math.max(0, Math.min(height - 1, y));
    return heights[sy * width + sx];
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Sobel filter
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = dy;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const idx = (y * width + x) * 4;
      data[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.flipY = false;
  configureTexture(tex, THREE.NoColorSpace, repeatX, repeatY, wrap);
  return tex;
}

/**
 * Empaqueta AO (canal R) y Roughness (canal G) en una sola DataTexture ORM.
 * Three.js MeshStandardMaterial lee aoMap desde R y roughnessMap desde G,
 * ahorrando 50 % de VRAM y 1 sampler por material sin pérdida visual.
 */
function makeOrmDataTexture(
  aoValues: Float32Array | null,
  roughValues: Float32Array,
  width: number,
  height: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const r = aoValues ? clampByte(aoValues[i] * 255) : 255;
    const g = clampByte(roughValues[i] * 255);
    const idx = i * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = g;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.flipY = false;
  tex.channel = 0;
  configureTexture(tex, THREE.NoColorSpace, repeatX, repeatY, wrap);
  return tex;
}

export function createStuccoPBR(
  baseHex: string,
  darkHex: string,
  seed: number,
  withStrikeZoneScuffs = true,
): PBRTextureSet {
  const size = 512;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const baseRgb = hexToRgb(baseHex);
  const darkRgb = hexToRgb(darkHex);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const bottomAo = Math.min(1, 0.58 + Math.pow(Math.min(1, (1 - v) / 0.22), 0.75) * 0.42);
    const topAo = Math.min(1, 0.8 + Math.pow(Math.min(1, v / 0.1), 0.8) * 0.2);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable2D(u, v, 4, 4, 4, seed, 0.55);
      const grain = fbmTileable2D(u, v, 24, 24, 3, seed + 37, 0.58);
      const streak = fbmTileable2D(u, v * 0.35, 16, 4, 3, seed + 91, 0.5);
      const micro = hash2D(x, y, seed + 211);

      const seamX = Math.abs(((u * 4) % 1) - 0.5) > 0.494 ? 1 : 0;
      const seamY = Math.abs(((v * 3) % 1) - 0.5) > 0.495 ? 1 : 0;
      const seam = Math.max(seamX, seamY);

      const h = macro * 0.42 + grain * 0.42 + micro * 0.16 - seam * 0.32;
      const i = y * size + x;
      heights[i] = h;

      const streakZone = Math.pow(1 - Math.abs(v - 0.5) * 1.4, 2.2);
      const weather = (1 - Math.max(0, Math.min(1, streakZone))) * streak * 0.26;

      const gMix = Math.min(1, Math.max(0, v * 0.78 + (1 - macro) * 0.24));
      let r = lerp(baseRgb[0], darkRgb[0], gMix);
      let g = lerp(baseRgb[1], darkRgb[1], gMix);
      let b = lerp(baseRgb[2], darkRgb[2], gMix);

      const tone = 0.88 + grain * 0.18 + (macro - 0.5) * 0.12 - weather * 0.25 - seam * 0.14;
      r *= tone;
      g *= tone;
      b *= tone;

      const idx = i * 4;
      img.data[idx] = clampByte(r);
      img.data[idx + 1] = clampByte(g);
      img.data[idx + 2] = clampByte(b);
      img.data[idx + 3] = 255;

      rough[i] = Math.min(0.96, Math.max(0.68, 0.86 + (grain - 0.5) * 0.16 - weather * 0.08));
      const panelAo = seam ? 0.72 : 1.0;
      ao[i] = Math.min(1, Math.max(0.45, bottomAo * topAo * panelAo * (0.9 + macro * 0.12)));
    }
  }
  ctx.putImageData(img, 0, 0);

  if (withStrikeZoneScuffs) {
    for (let s = 0; s < 38; s++) {
      const sx = hash2D(s, 1, seed + 503) * size;
      const sy = (0.36 + hash2D(s, 2, seed + 503) * 0.42) * size;
      const rad = 3.5 + hash2D(s, 3, seed + 503) * 7.5;
      const grad = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, rad);
      grad.addColorStop(0, 'rgba(218, 240, 175, 0.14)');
      grad.addColorStop(0.6, 'rgba(218, 240, 175, 0.06)');
      grad.addColorStop(1, 'rgba(218, 240, 175, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rad * 1.15, rad * 0.85, hash2D(s, 4, seed + 503) * Math.PI, 0, Math.PI * 2);
      ctx.fill();

      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      if (ix >= 0 && ix < size && iy >= 0 && iy < size) {
        rough[iy * size + ix] = Math.max(0.54, rough[iy * size + ix] - 0.22);
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  configureTexture(map, THREE.SRGBColorSpace, 1, 1, true);
  const orm = makeOrmDataTexture(ao, rough, size, size, 1, 1, true);

  return {
    map,
    normalMap: heightToNormalMap(heights, size, size, 2.2, 1, 1, true),
    roughnessMap: orm,
    aoMap: orm,
  };
}

export function createCourtFloorPBR(repeatX = 3, repeatY = 8): PBRTextureSet {
  const size = 512;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable2D(u, v, 4, 4, 4, 17, 0.55);
      const grit = fbmTileable2D(u, v, 32, 32, 3, 73, 0.6);
      const micro = hash2D(x, y, 131);

      const jointU = Math.abs(((u * 2) % 1) - 0.5) > 0.495 ? 1 : 0;
      const jointV = Math.abs(((v * 2) % 1) - 0.5) > 0.495 ? 1 : 0;
      const joint = Math.max(jointU, jointV);

      const i = y * size + x;
      heights[i] = grit * 0.55 + micro * 0.25 + macro * 0.2 - joint * 0.48;

      const baseR = lerp(21, 34, macro);
      const baseG = lerp(74, 102, macro);
      const baseB = lerp(146, 186, macro);
      const tone = 0.92 + (grit - 0.5) * 0.12 - joint * 0.22;

      const idx = i * 4;
      img.data[idx] = clampByte(baseR * tone);
      img.data[idx + 1] = clampByte(baseG * tone);
      img.data[idx + 2] = clampByte(baseB * tone);
      img.data[idx + 3] = 255;

      const worn = smoothstep(0.32, 0.72, macro);
      rough[i] = Math.min(0.76, Math.max(0.28, lerp(0.70, 0.30, worn) + (grit - 0.5) * 0.12 + joint * 0.2));
      ao[i] = joint ? 0.66 : 0.9 + macro * 0.1;
    }
  }
  ctx.putImageData(img, 0, 0);

  ctx.save();
  for (let s = 0; s < 26; s++) {
    const x1 = hash2D(s, 1, 907) * size;
    const y1 = hash2D(s, 2, 907) * size;
    const len = 18 + hash2D(s, 3, 907) * 52;
    const ang = (hash2D(s, 4, 907) - 0.5) * 1.4;
    ctx.strokeStyle =
      s % 3 === 0 ? 'rgba(186, 224, 255, 0.09)' : 'rgba(8, 22, 48, 0.11)';
    ctx.lineWidth = 1.5 + hash2D(s, 5, 907) * 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();

  const map = new THREE.CanvasTexture(canvas);
  configureTexture(map, THREE.SRGBColorSpace, repeatX, repeatY, true);
  const orm = makeOrmDataTexture(ao, rough, size, size, repeatX, repeatY, true);

  return {
    map,
    normalMap: heightToNormalMap(heights, size, size, 1.35, repeatX, repeatY, true),
    roughnessMap: orm,
    aoMap: orm,
  };
}

/**
 * Crea solo mapas normal + ORM del piso acrílico (sin canvas albedo) para canchas temáticas
 * que reemplazan el color del piso pero conservan micro-relieve y reflejo.
 */
export function createCourtFloorDetailMaps(repeatX = 3, repeatY = 8): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
} {
  const size = 256;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable2D(u, v, 4, 4, 3, 17, 0.55);
      const grit = fbmTileable2D(u, v, 24, 24, 2, 73, 0.6);
      const micro = hash2D(x, y, 131);
      const i = y * size + x;
      heights[i] = grit * 0.55 + micro * 0.25 + macro * 0.2;
      const worn = smoothstep(0.32, 0.72, macro);
      rough[i] = Math.min(0.76, Math.max(0.28, lerp(0.70, 0.30, worn) + (grit - 0.5) * 0.12));
      ao[i] = 0.9 + macro * 0.1;
    }
  }

  const orm = makeOrmDataTexture(ao, rough, size, size, repeatX, repeatY, true);
  return {
    normalMap: heightToNormalMap(heights, size, size, 1.35, repeatX, repeatY, true),
    roughnessMap: orm,
    aoMap: orm,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createChapaPBR(): PBRTextureSet {
  const w = 512;
  const h = 128;
  const heights = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const brushLine = fbmTileable2D(0.1, v, 2, 24, 2, 313, 0.5);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const brush = fbmTileable2D(u * 0.4, v, 4, 32, 2, 317, 0.5);
      const grime = fbmTileable2D(u, v, 8, 4, 3, 331, 0.55);
      const seam = Math.abs(((u * 4) % 1) - 0.5) > 0.493 ? 1 : 0;

      let rivet = 0;
      const localU = (u * 4) % 1;
      if (localU < 0.03 || localU > 0.97) {
        const rv = ((v * 3) % 1) - 0.5;
        const ru = localU < 0.03 ? localU - 0.015 : localU - 0.985;
        const d = Math.hypot(ru * 18, rv * 4.5);
        if (d < 0.25) rivet = 1 - d / 0.25;
      }

      const i = y * w + x;
      heights[i] = brush * 0.35 + brushLine * 0.25 - seam * 0.6 + rivet * 0.95;

      const edgeWear = v < 0.08 ? 1.12 : v > 0.9 ? 0.78 : 1.0;
      const shade = (0.86 + grime * 0.18 + brush * 0.08 - seam * 0.28 + rivet * 0.14) * edgeWear;
      const idx = i * 4;
      img.data[idx] = clampByte(236 * shade);
      img.data[idx + 1] = clampByte(184 * shade);
      img.data[idx + 2] = clampByte(22 * shade);
      img.data[idx + 3] = 255;

      rough[i] = Math.min(0.58, Math.max(0.22, 0.34 + grime * 0.18 - rivet * 0.08));
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  configureTexture(map, THREE.SRGBColorSpace, 1, 1, true);

  return {
    map,
    normalMap: heightToNormalMap(heights, w, h, 2.4, 1, 1, true),
    roughnessMap: makeOrmDataTexture(null, rough, w, h, 1, 1, true),
  };
}

export function createGrassPBR(repeatX = 18, repeatY = 18): PBRTextureSet {
  const size = 256;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable2D(u, v, 4, 4, 3, 409, 0.55);
      const blades = fbmTileable2D(u, v, 24, 24, 3, 421, 0.6);
      const soil = Math.max(0, 0.42 - macro) * 2.2;
      const micro = hash2D(x, y, 439);

      const i = y * size + x;
      heights[i] = blades * 0.65 + micro * 0.35 - soil * 0.25;

      let r = lerp(74, 108, blades);
      let g = lerp(104, 142, macro * 0.55 + blades * 0.45);
      let b = lerp(48, 72, blades);

      r = lerp(r, 98, soil * 0.55);
      g = lerp(g, 82, soil * 0.55);
      b = lerp(b, 56, soil * 0.55);

      const idx = i * 4;
      img.data[idx] = clampByte(r);
      img.data[idx + 1] = clampByte(g);
      img.data[idx + 2] = clampByte(b);
      img.data[idx + 3] = 255;

      rough[i] = Math.min(0.98, Math.max(0.78, 0.88 + (blades - 0.5) * 0.14));
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  configureTexture(map, THREE.SRGBColorSpace, repeatX, repeatY, true);

  return {
    map,
    normalMap: heightToNormalMap(heights, size, size, 2.0, repeatX, repeatY, true),
    roughnessMap: makeOrmDataTexture(null, rough, size, size, repeatX, repeatY, true),
  };
}

export function createBarkPBR(): PBRTextureSet {
  const size = 128;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const ridge = fbmTileable2D(u, v, 16, 4, 3, 601, 0.58);
      const detail = hash2D(x, y, 613);
      const i = y * size + x;
      heights[i] = ridge * 0.8 + detail * 0.2;
      const shade = 0.65 + ridge * 0.55;
      const idx = i * 4;
      img.data[idx] = clampByte(102 * shade);
      img.data[idx + 1] = clampByte(74 * shade);
      img.data[idx + 2] = clampByte(52 * shade);
      img.data[idx + 3] = 255;
      rough[i] = 0.85 + (1 - ridge) * 0.12;
    }
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  configureTexture(map, THREE.SRGBColorSpace, 2, 3, true);
  return {
    map,
    normalMap: heightToNormalMap(heights, size, size, 3.0, 2, 3, true),
    roughnessMap: makeOrmDataTexture(null, rough, size, size, 2, 3, true),
  };
}

export function createWoodSlatPBR(): PBRTextureSet {
  const size = 128;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const slatGap = Math.abs(((v * 4) % 1) - 0.5) > 0.45 ? 1 : 0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = fbmTileable2D(u, v, 4, 24, 3, 709, 0.52);
      const i = y * size + x;
      heights[i] = grain * 0.45 - slatGap * 0.7;
      const shade = (0.78 + grain * 0.28) * (slatGap ? 0.52 : 1.0);
      const idx = i * 4;
      img.data[idx] = clampByte(192 * shade);
      img.data[idx + 1] = clampByte(152 * shade);
      img.data[idx + 2] = clampByte(112 * shade);
      img.data[idx + 3] = 255;
      rough[i] = 0.56 + (1 - grain) * 0.22;
    }
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  configureTexture(map, THREE.SRGBColorSpace, 1, 2, true);
  return {
    map,
    normalMap: heightToNormalMap(heights, size, size, 1.8, 1, 2, true),
    roughnessMap: makeOrmDataTexture(null, rough, size, size, 1, 2, true),
  };
}

export function createJerseyPBR(): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  const size = 128;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave =
        Math.sin((x / size) * Math.PI * 64) * 0.5 + Math.cos((y / size) * Math.PI * 64) * 0.5;
      const i = y * size + x;
      heights[i] = weave * 0.3 + hash2D(x, y, 809) * 0.2;
      rough[i] = 0.72 + weave * 0.08;
    }
  }
  return {
    normalMap: heightToNormalMap(heights, size, size, 1.1, 3, 3, true),
    roughnessMap: makeOrmDataTexture(null, rough, size, size, 3, 3, true),
  };
}

export function createCarbonFiberPBR(): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  if (cachedCarbonFiberPBR) return cachedCarbonFiberPBR;
  const size = 128;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const diag = ((x + y) % 8 < 4 ? 1 : 0) ^ ((y >> 2) & 1);
      const cell = ((x % 4) / 4) * Math.PI;
      const i = y * size + x;
      heights[i] = diag * 0.5 + Math.sin(cell) * 0.25;
      rough[i] = diag ? 0.22 : 0.42;
    }
  }
  cachedCarbonFiberPBR = {
    normalMap: trackShared(heightToNormalMap(heights, size, size, 1.5, 4, 4, true)),
    roughnessMap: trackShared(makeOrmDataTexture(null, rough, size, size, 4, 4, true)),
  };
  return cachedCarbonFiberPBR;
}

export function createBallRubberPBR(): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  if (cachedBallRubberPBR) return cachedBallRubberPBR;
  const size = 128;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const seamCurve = Math.abs(Math.sin(u * Math.PI * 2) * 0.26 + 0.5 - v);
      const seam = seamCurve < 0.03 ? 1 - seamCurve / 0.03 : 0;
      const pore = fbmTileable2D(u, v, 16, 16, 2, 911, 0.55);
      const i = y * size + x;
      heights[i] = pore * 0.35 - seam * 0.65;
      rough[i] = 0.28 + pore * 0.14 + seam * 0.28;
    }
  }
  cachedBallRubberPBR = {
    normalMap: trackShared(heightToNormalMap(heights, size, size, 1.4, 1, 1, true)),
    roughnessMap: trackShared(makeOrmDataTexture(null, rough, size, size, 1, 1, true)),
  };
  return cachedBallRubberPBR;
}

/**
 * Textura tileable FBM precalculada para nubes del cielo (reemplaza 8 octavas
 * de FBM por píxel en el fragment shader del skyDome por 2 texture fetches).
 */
export function createCloudNoiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const c1 = fbmTileable2D(u, v, 4, 4, 4, 193, 0.52);
      const c2 = fbmTileable2D(u, v, 8, 8, 3, 419, 0.5);
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(c1 * 255);
      data[idx + 1] = clampByte(c2 * 255);
      data[idx + 2] = 0;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function createSoftGlowTexture(size = 128): THREE.CanvasTexture {
  if (size === 128 && cachedSoftGlowTex) return cachedSoftGlowTex;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.24)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (size === 128) {
    cachedSoftGlowTex = trackShared(tex);
    return cachedSoftGlowTex;
  }
  return tex;
}

export function createContactAoTexture(size = 128): THREE.CanvasTexture {
  if (size === 128 && cachedContactAoTex) return cachedContactAoTex;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.08, half, half, half);
  grad.addColorStop(0.0, 'rgba(4, 10, 22, 0.68)');
  grad.addColorStop(0.52, 'rgba(4, 10, 22, 0.34)');
  grad.addColorStop(1.0, 'rgba(4, 10, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (size === 128) {
    cachedContactAoTex = trackShared(tex);
    return cachedContactAoTex;
  }
  return tex;
}

export function createEdgeAoStripTexture(): THREE.CanvasTexture {
  if (cachedEdgeAoTex) return cachedEdgeAoTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(5, 12, 22, 0.58)');
  grad.addColorStop(0.35, 'rgba(5, 12, 22, 0.24)');
  grad.addColorStop(1.0, 'rgba(5, 12, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  cachedEdgeAoTex = trackShared(tex);
  return cachedEdgeAoTex;
}
