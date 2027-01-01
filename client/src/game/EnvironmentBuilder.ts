import { CONTRACANCHA_MAX_X } from '@frontenis/shared';
import * as THREE from 'three';
import type { GpuTier } from '../lib/gpuInfo';
import type { GraphicsQuality, LightingPreset } from '../lib/storage';
import { createCloudNoiseTexture } from './ProceduralTextures';

export interface EnvironmentHandle {
  sunDirection: THREE.Vector3;
  sunLight: THREE.DirectionalLight;
  update(dt: number): void;
  setShadowQuality(quality: GraphicsQuality, gpuTier?: GpuTier, maxTextureSize?: number): void;
  setPreset(preset: LightingPreset): void;
  getPreset(): LightingPreset;
  dispose(): void;
}

export const SUN_POSITION = new THREE.Vector3(28, 14.5, 14);
export const DEFAULT_SUN_DIRECTION = SUN_POSITION.clone().normalize();

interface PresetConfig {
  background: string;
  fogColor: string;
  fogDensity: number;
  exposure: number;
  envIntensity: number;
  skylineTint: string;
  /** Direction of the sky celestial body (sun or moon) */
  skyBodyPos: [number, number, number];
  /** Position of primary shadow-casting DirectionalLight */
  keyLightPos: [number, number, number];
  keyLightTarget: [number, number, number];
  keyLightColor: string;
  keyLightIntensity: number;
  shadowRadiusHigh: number;
  shadowRadiusLow: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fillPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  floodBouncePos: [number, number, number];
  floodBounceColor: string;
  floodBounceIntensity: number;
  floodBounceDistance: number;
  floodBounceDecay: number;
  stadiumColor: string;
  stadiumIntensity: number;
  stadiumDistance: number;
  stadiumDecay: number;
  // Sky dome shader colors
  zenith: [number, number, number];
  mid: [number, number, number];
  horizon: [number, number, number];
  ground: [number, number, number];
  sunHalo: [number, number, number];
  sunTight: [number, number, number];
  sunCore: [number, number, number];
  sunHaloStrength: number;
  sunTightStrength: number;
  sunCorePower: number;
  sunCoreStrength: number;
  cloudShadow: [number, number, number];
  cloudLit: [number, number, number];
  cloudOpacity: number;
  cloudCover: number;
  cloudSpeed: number;
  starIntensity: number;
  isNight: number;
  // PMREM probe settings
  pmremHorizon: [number, number, number];
  pmremZenith: [number, number, number];
  pmremGroundMid: [number, number, number];
  pmremGroundLow: [number, number, number];
  pmremDiscColor: [number, number, number];
  pmremLampColor: [number, number, number];
  pmremLampEnabled: boolean;
}

const PRESETS: Record<LightingPreset, PresetConfig> = {
  morning: {
    background: '#4ba3f5',
    fogColor: '#bfe2fb',
    fogDensity: 0.0018,
    exposure: 1.22,
    envIntensity: 1.06,
    skylineTint: '#b4d4ee',
    skyBodyPos: [26, 24, -26],
    keyLightPos: [26, 30, 38],
    keyLightTarget: [5.0, 0.0, 18.0],
    keyLightColor: '#fff9ee',
    keyLightIntensity: 3.55,
    shadowRadiusHigh: 2.5,
    shadowRadiusLow: 1.4,
    hemiSky: '#b6dfff',
    hemiGround: '#889c80',
    hemiIntensity: 1.46,
    fillPos: [-16, 20, 30],
    fillColor: '#d8eeff',
    fillIntensity: 0.86,
    floodBouncePos: [9, 10.5, 18],
    floodBounceColor: '#ffffff',
    floodBounceIntensity: 0.0,
    floodBounceDistance: 40,
    floodBounceDecay: 1.35,
    stadiumColor: '#ffffff',
    stadiumIntensity: 0.0,
    stadiumDistance: 34,
    stadiumDecay: 1.25,
    zenith: [0.04, 0.29, 0.84],
    mid: [0.15, 0.56, 0.96],
    horizon: [0.64, 0.87, 1.0],
    ground: [0.34, 0.42, 0.34],
    sunHalo: [1.0, 0.96, 0.84],
    sunTight: [1.0, 0.99, 0.90],
    sunCore: [1.0, 1.0, 0.95],
    sunHaloStrength: 0.44,
    sunTightStrength: 0.78,
    sunCorePower: 520.0,
    sunCoreStrength: 4.5,
    cloudShadow: [0.68, 0.82, 0.96],
    cloudLit: [1.08, 1.07, 1.05],
    cloudOpacity: 0.42,
    cloudCover: 0.0,
    cloudSpeed: 1.0,
    starIntensity: 0.0,
    isNight: 0.0,
    pmremHorizon: [0.68, 0.89, 1.0],
    pmremZenith: [0.08, 0.38, 0.88],
    pmremGroundMid: [0.48, 0.58, 0.48],
    pmremGroundLow: [0.24, 0.30, 0.24],
    pmremDiscColor: [6.8, 6.4, 5.5],
    pmremLampColor: [0.5, 0.5, 0.5],
    pmremLampEnabled: false,
  },
  golden: {
    background: '#2c4f82',
    fogColor: '#c2a595',
    fogDensity: 0.0045,
    exposure: 1.12,
    envIntensity: 0.82,
    skylineTint: '#ffffff',
    skyBodyPos: [28, 14.5, 14],
    keyLightPos: [28, 14.5, 14],
    keyLightTarget: [5.0, 0.0, 18.0],
    keyLightColor: '#ffd096',
    keyLightIntensity: 2.65,
    shadowRadiusHigh: 3.5,
    shadowRadiusLow: 2.0,
    hemiSky: '#8cb8f0',
    hemiGround: '#5a5046',
    hemiIntensity: 1.12,
    fillPos: [-14, 14, 28],
    fillColor: '#b4d4ff',
    fillIntensity: 0.62,
    floodBouncePos: [9, 10.5, 18],
    floodBounceColor: '#ffe8be',
    floodBounceIntensity: 1.85,
    floodBounceDistance: 46,
    floodBounceDecay: 1.25,
    stadiumColor: '#ffe8be',
    stadiumIntensity: 0.0,
    stadiumDistance: 42,
    stadiumDecay: 1.25,
    zenith: [0.08, 0.21, 0.45],
    mid: [0.29, 0.51, 0.77],
    horizon: [0.95, 0.66, 0.43],
    ground: [0.22, 0.18, 0.15],
    sunHalo: [1.0, 0.72, 0.42],
    sunTight: [1.0, 0.86, 0.62],
    sunCore: [1.0, 0.94, 0.82],
    sunHaloStrength: 0.58,
    sunTightStrength: 0.85,
    sunCorePower: 420.0,
    sunCoreStrength: 3.8,
    cloudShadow: [0.32, 0.34, 0.48],
    cloudLit: [1.08, 0.84, 0.62],
    cloudOpacity: 0.78,
    cloudCover: 0.0,
    cloudSpeed: 1.0,
    starIntensity: 0.0,
    isNight: 0.0,
    pmremHorizon: [0.96, 0.68, 0.44],
    pmremZenith: [0.16, 0.34, 0.66],
    pmremGroundMid: [0.55, 0.42, 0.32],
    pmremGroundLow: [0.14, 0.16, 0.13],
    pmremDiscColor: [5.5, 4.2, 2.8],
    pmremLampColor: [3.2, 2.8, 2.1],
    pmremLampEnabled: true,
  },
  night: {
    background: '#060c1a',
    fogColor: '#0b1528',
    fogDensity: 0.0052,
    exposure: 1.12,
    envIntensity: 0.72,
    skylineTint: '#1f2e4c',
    skyBodyPos: [4, 20, -48],
    keyLightPos: [22, 18.5, 25],
    keyLightTarget: [4.5, 0.0, 16.0],
    keyLightColor: '#ecf5ff',
    keyLightIntensity: 1.92,
    shadowRadiusHigh: 4.0,
    shadowRadiusLow: 2.3,
    hemiSky: '#2c4878',
    hemiGround: '#111a2a',
    hemiIntensity: 0.58,
    fillPos: [-14, 16, 22],
    fillColor: '#7ea8e8',
    fillIntensity: 0.54,
    floodBouncePos: [5.0, 9.6, 5.6],
    floodBounceColor: '#f2f8ff',
    floodBounceIntensity: 19.0,
    floodBounceDistance: 32,
    floodBounceDecay: 1.25,
    stadiumColor: '#f0f7ff',
    stadiumIntensity: 34.0,
    stadiumDistance: 42,
    stadiumDecay: 1.2,
    zenith: [0.012, 0.024, 0.072],
    mid: [0.032, 0.060, 0.142],
    horizon: [0.088, 0.138, 0.245],
    ground: [0.020, 0.032, 0.056],
    sunHalo: [0.36, 0.52, 0.88],
    sunTight: [0.68, 0.82, 1.0],
    sunCore: [0.92, 0.96, 1.0],
    sunHaloStrength: 0.22,
    sunTightStrength: 0.36,
    sunCorePower: 900.0,
    sunCoreStrength: 2.6,
    cloudShadow: [0.022, 0.038, 0.085],
    cloudLit: [0.16, 0.25, 0.42],
    cloudOpacity: 0.46,
    cloudCover: 0.0,
    cloudSpeed: 1.0,
    starIntensity: 1.0,
    isNight: 1.0,
    pmremHorizon: [0.10, 0.16, 0.28],
    pmremZenith: [0.02, 0.04, 0.10],
    pmremGroundMid: [0.06, 0.09, 0.14],
    pmremGroundLow: [0.03, 0.04, 0.07],
    pmremDiscColor: [1.8, 2.2, 3.0],
    pmremLampColor: [7.6, 7.5, 6.9],
    pmremLampEnabled: true,
  },
  rain: {
    background: '#253244',
    fogColor: '#4a5c72',
    fogDensity: 0.0066,
    exposure: 1.08,
    envIntensity: 0.86,
    skylineTint: '#40536b',
    skyBodyPos: [18, 26, -18],
    keyLightPos: [20, 24, 24],
    keyLightTarget: [5.0, 0.0, 18.0],
    keyLightColor: '#c6ddf5',
    keyLightIntensity: 1.62,
    shadowRadiusHigh: 4.6,
    shadowRadiusLow: 2.6,
    hemiSky: '#6e88a6',
    hemiGround: '#293545',
    hemiIntensity: 1.02,
    fillPos: [-16, 18, 26],
    fillColor: '#8eb4db',
    fillIntensity: 0.62,
    floodBouncePos: [6.0, 9.8, 9.0],
    floodBounceColor: '#e2f1ff',
    floodBounceIntensity: 10.5,
    floodBounceDistance: 36,
    floodBounceDecay: 1.25,
    stadiumColor: '#dceeff',
    stadiumIntensity: 20.0,
    stadiumDistance: 42,
    stadiumDecay: 1.22,
    zenith: [0.10, 0.15, 0.24],
    mid: [0.19, 0.25, 0.35],
    horizon: [0.33, 0.40, 0.49],
    ground: [0.11, 0.14, 0.19],
    sunHalo: [0.55, 0.66, 0.78],
    sunTight: [0.72, 0.80, 0.90],
    sunCore: [0.85, 0.90, 0.96],
    sunHaloStrength: 0.16,
    sunTightStrength: 0.12,
    sunCorePower: 260.0,
    sunCoreStrength: 0.0,
    cloudShadow: [0.12, 0.16, 0.23],
    cloudLit: [0.38, 0.46, 0.57],
    cloudOpacity: 0.94,
    cloudCover: 0.28,
    cloudSpeed: 2.4,
    starIntensity: 0.0,
    isNight: 0.0,
    pmremHorizon: [0.36, 0.44, 0.54],
    pmremZenith: [0.14, 0.20, 0.30],
    pmremGroundMid: [0.16, 0.20, 0.27],
    pmremGroundLow: [0.08, 0.10, 0.14],
    pmremDiscColor: [1.6, 1.9, 2.3],
    pmremLampColor: [6.4, 7.0, 7.6],
    pmremLampEnabled: true,
  },
  snow: {
    background: '#9bb5cc',
    fogColor: '#cde0ef',
    fogDensity: 0.0054,
    exposure: 1.12,
    envIntensity: 1.0,
    skylineTint: '#d6e5f2',
    skyBodyPos: [22, 22, -20],
    keyLightPos: [24, 26, 30],
    keyLightTarget: [5.0, 0.0, 18.0],
    keyLightColor: '#f0f7ff',
    keyLightIntensity: 2.35,
    shadowRadiusHigh: 3.8,
    shadowRadiusLow: 2.2,
    hemiSky: '#d4e8ff',
    hemiGround: '#b6cce0',
    hemiIntensity: 1.46,
    fillPos: [-16, 18, 28],
    fillColor: '#cde4ff',
    fillIntensity: 0.78,
    floodBouncePos: [9, 10.5, 18],
    floodBounceColor: '#eaf4ff',
    floodBounceIntensity: 2.2,
    floodBounceDistance: 44,
    floodBounceDecay: 1.3,
    stadiumColor: '#eaf4ff',
    stadiumIntensity: 0.0,
    stadiumDistance: 40,
    stadiumDecay: 1.25,
    zenith: [0.33, 0.48, 0.67],
    mid: [0.55, 0.68, 0.82],
    horizon: [0.81, 0.88, 0.96],
    ground: [0.76, 0.83, 0.90],
    sunHalo: [0.95, 0.98, 1.0],
    sunTight: [0.98, 0.99, 1.0],
    sunCore: [1.0, 1.0, 1.0],
    sunHaloStrength: 0.30,
    sunTightStrength: 0.38,
    sunCorePower: 340.0,
    sunCoreStrength: 1.1,
    cloudShadow: [0.56, 0.66, 0.78],
    cloudLit: [0.96, 0.99, 1.04],
    cloudOpacity: 0.86,
    cloudCover: 0.22,
    cloudSpeed: 1.4,
    starIntensity: 0.0,
    isNight: 0.0,
    pmremHorizon: [0.82, 0.89, 0.96],
    pmremZenith: [0.38, 0.54, 0.74],
    pmremGroundMid: [0.74, 0.82, 0.90],
    pmremGroundLow: [0.60, 0.68, 0.76],
    pmremDiscColor: [3.8, 4.1, 4.5],
    pmremLampColor: [1.4, 1.6, 1.9],
    pmremLampEnabled: false,
  },
};

function makeSkylineTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Distant mountain range silhouette
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 4) {
    const t = (x / w) * Math.PI * 2;
    const ridge =
      Math.sin(t * 3 + 0.5) * 28 +
      Math.sin(t * 7 + 1.8) * 14 +
      Math.sin(t * 13 + 3.1) * 7 +
      Math.cos(t * 23) * 3;
    const y = h * 0.62 - Math.abs(ridge) - 18;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  const mGrad = ctx.createLinearGradient(0, h * 0.32, 0, h);
  mGrad.addColorStop(0, 'rgba(92, 98, 126, 0.72)');
  mGrad.addColorStop(0.65, 'rgba(72, 74, 92, 0.88)');
  mGrad.addColorStop(1, 'rgba(56, 56, 62, 1.0)');
  ctx.fillStyle = mGrad;
  ctx.fill();

  // Closer rolling hills & distant cypress/pine treeline silhouette
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 2) {
    const t = (x / w) * Math.PI * 2;
    const hill = Math.sin(t * 5 + 2.2) * 12 + Math.cos(t * 11) * 6;
    const spire = Math.abs(Math.sin(t * 68)) * Math.abs(Math.cos(t * 29)) * 22;
    const y = h * 0.78 - hill - spire;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  const tGrad = ctx.createLinearGradient(0, h * 0.6, 0, h);
  tGrad.addColorStop(0, 'rgba(42, 62, 48, 0.92)');
  tGrad.addColorStop(1, 'rgba(28, 38, 30, 1.0)');
  ctx.fillStyle = tGrad;
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function generatePresetPMREM(
  renderer: THREE.WebGLRenderer,
  cfg: PresetConfig,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();

  const skyBodyDir = new THREE.Vector3(...cfg.skyBodyPos).normalize();

  const envSkyGeo = new THREE.SphereGeometry(20, 24, 16);
  const envSkyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: skyBodyDir },
      uHorizon: { value: new THREE.Vector3(...cfg.pmremHorizon) },
      uZenith: { value: new THREE.Vector3(...cfg.pmremZenith) },
      uGroundMid: { value: new THREE.Vector3(...cfg.pmremGroundMid) },
      uGroundLow: { value: new THREE.Vector3(...cfg.pmremGroundLow) },
      uHalo: { value: new THREE.Vector3(...cfg.sunHalo) },
      uHaloAmt: { value: cfg.sunHaloStrength * 1.4 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      uniform vec3 uGroundMid;
      uniform vec3 uGroundLow;
      uniform vec3 uHalo;
      uniform float uHaloAmt;
      varying vec3 vDir;
      void main() {
        float y = clamp(vDir.y, -1.0, 1.0);
        vec3 col = y >= 0.0
          ? mix(uHorizon, uZenith, pow(y, 0.6))
          : mix(uGroundMid, uGroundLow, pow(-y, 0.65));
        float sd = max(dot(vDir, normalize(uSunDir)), 0.0);
        col += uHalo * pow(sd, 10.0) * uHaloAmt;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
  });
  const envSkyMesh = new THREE.Mesh(envSkyGeo, envSkyMat);
  envScene.add(envSkyMesh);

  // HDR celestial disc for crisp specular reflections
  const discGeo = new THREE.SphereGeometry(1.6, 12, 10);
  const discMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(...cfg.pmremDiscColor),
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.copy(skyBodyDir).multiplyScalar(15);
  envScene.add(disc);

  // Overhead stadium floodlight bounce cards
  const lampCardGeo = new THREE.PlaneGeometry(3.4, 1.6);
  const lampCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(...cfg.pmremLampColor),
    side: THREE.DoubleSide,
  });
  if (cfg.pmremLampEnabled) {
    for (const lz of [-8, -2, 4, 10]) {
      const card = new THREE.Mesh(lampCardGeo, lampCardMat);
      card.position.set(10, 7.2, lz);
      card.lookAt(0, 0, lz);
      envScene.add(card);
    }
  }

  const envRT = pmrem.fromScene(envScene, 0.04);

  envSkyGeo.dispose();
  envSkyMat.dispose();
  discGeo.dispose();
  discMat.dispose();
  lampCardGeo.dispose();
  lampCardMat.dispose();
  pmrem.dispose();

  return envRT;
}

export function buildCourtEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  initialPreset: LightingPreset = 'golden',
  initialQuality: GraphicsQuality = 'high',
): EnvironmentHandle {
  const disposables: Array<{ dispose(): void }> = [];
  const envCache = new Map<LightingPreset, THREE.WebGLRenderTarget>();
  const sunDirection = DEFAULT_SUN_DIRECTION.clone();
  let currentPreset: LightingPreset = initialPreset;
  let currentQuality: GraphicsQuality = initialQuality;
  let highShadows = initialQuality === 'ultra' || initialQuality === 'high';

  const bgColor = new THREE.Color();
  const fog = new THREE.FogExp2('#c2a595', 0.0045);
  scene.background = bgColor;
  scene.fog = fog;

  // 1) Procedural atmospheric sky dome supporting Morning, Golden Hour, and Starlit Night
  const cloudNoiseTex = createCloudNoiseTexture(256);
  disposables.push(cloudNoiseTex);
  const skyGeo = new THREE.SphereGeometry(165, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: sunDirection.clone() },
      uTime: { value: 0 },
      uCloudNoise: { value: cloudNoiseTex },
      uZenithColor: { value: new THREE.Vector3(0.08, 0.21, 0.45) },
      uMidColor: { value: new THREE.Vector3(0.29, 0.51, 0.77) },
      uHorizonColor: { value: new THREE.Vector3(0.95, 0.66, 0.43) },
      uGroundColor: { value: new THREE.Vector3(0.22, 0.18, 0.15) },
      uSunHaloColor: { value: new THREE.Vector3(1.0, 0.72, 0.42) },
      uSunTightColor: { value: new THREE.Vector3(1.0, 0.86, 0.62) },
      uSunCoreColor: { value: new THREE.Vector3(1.0, 0.94, 0.82) },
      uSunHaloStrength: { value: 0.58 },
      uSunTightStrength: { value: 0.85 },
      uSunCorePower: { value: 420.0 },
      uSunCoreStrength: { value: 3.8 },
      uCloudShadowColor: { value: new THREE.Vector3(0.32, 0.34, 0.48) },
      uCloudLitColor: { value: new THREE.Vector3(1.08, 0.84, 0.62) },
      uCloudOpacity: { value: 0.78 },
      uCloudCover: { value: 0.0 },
      uCloudSpeed: { value: 1.0 },
      uStarIntensity: { value: 0.0 },
      uIsNight: { value: 0.0 },
      uLowQuality: { value: initialQuality === 'performance' ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform sampler2D uCloudNoise;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunHaloColor;
      uniform vec3 uSunTightColor;
      uniform vec3 uSunCoreColor;
      uniform float uSunHaloStrength;
      uniform float uSunTightStrength;
      uniform float uSunCorePower;
      uniform float uSunCoreStrength;
      uniform vec3 uCloudShadowColor;
      uniform vec3 uCloudLitColor;
      uniform float uCloudOpacity;
      uniform float uCloudCover;
      uniform float uCloudSpeed;
      uniform float uStarIntensity;
      uniform float uIsNight;
      uniform float uLowQuality;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      vec2 hash2(vec2 p) {
        return vec2(
          fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453),
          fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453)
        );
      }

      float starLayer(vec2 uv, float density, float size, float time) {
        vec2 gv = floor(uv);
        vec2 fv = fract(uv);
        vec2 rnd = hash2(gv);
        float exists = step(density, rnd.x);
        vec2 pos = 0.18 + rnd * 0.64;
        float d = length(fv - pos);
        float star = smoothstep(size, 0.0, d) * exists;
        float twinkle = 0.68 + 0.32 * sin(time * (1.4 + rnd.y * 3.2) + rnd.x * 62.0);
        return star * twinkle;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, -1.0, 1.0);

        vec3 sky;
        if (elev >= 0.0) {
          float h1 = pow(1.0 - elev, 2.3);
          float h2 = pow(1.0 - elev, 7.5);
          sky = mix(uZenithColor, uMidColor, smoothstep(0.0, 0.65, h1));
          sky = mix(sky, uHorizonColor, h2);
        } else {
          sky = mix(uHorizonColor * 0.62, uGroundColor, smoothstep(0.0, -0.25, elev));
        }

        // Celestial disc & scattering halo (sun during day/golden, silver moon at night)
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        vec3 sunHalo = uSunHaloColor * pow(sunDot, 12.0) * uSunHaloStrength;
        vec3 sunTight = uSunTightColor * pow(sunDot, 72.0) * uSunTightStrength;
        vec3 sunCore = uSunCoreColor * pow(sunDot, uSunCorePower) * uSunCoreStrength;
        if (uIsNight > 0.5) {
          float moonDisc = smoothstep(0.9988, 0.99935, sunDot);
          sunCore = uSunCoreColor * moonDisc * 2.4;
        }
        sky += (sunHalo + sunTight + sunCore) * smoothstep(-0.08, 0.06, elev);

        // Precomputed tileable FBM noise texture lookup (1 fetch in performance mode, 2 normally)
        float cloudMask = 0.0;
        if (elev > 0.02) {
          vec2 cloudUv = dir.xz / (elev + 0.18) * 0.36;
          cloudUv += vec2(uTime * 0.003 * uCloudSpeed, uTime * 0.001 * uCloudSpeed);
          float c1 = texture2D(uCloudNoise, cloudUv).r;
          float cBlend = uLowQuality > 0.5
            ? c1
            : c1 * 0.72 + texture2D(uCloudNoise, cloudUv * 1.95 - vec2(uTime * 0.002 * uCloudSpeed, 0.0)).g * 0.28;
          float cloudLo = max(0.08, 0.45 - uCloudCover);
          float cloudHi = max(cloudLo + 0.18, 0.74 - uCloudCover * 0.65);
          float cloudDensity = smoothstep(cloudLo, cloudHi, cBlend);
          cloudDensity *= smoothstep(0.02, 0.18, elev) * smoothstep(0.95, 0.35, elev);
          cloudMask = cloudDensity;

          if (uStarIntensity > 0.01 && uLowQuality < 0.5) {
            vec2 skyAng = vec2(atan(dir.z, dir.x), asin(clamp(elev, 0.0, 1.0)));
            float s1 = starLayer(skyAng * 58.0, 0.88, 0.14, uTime);
            float s2 = starLayer(skyAng * 105.0 + vec2(19.3, 7.1), 0.91, 0.11, uTime * 1.3);
            float horizonFade = smoothstep(0.05, 0.26, elev);
            float moonClear = 1.0 - smoothstep(0.97, 0.997, sunDot);
            vec3 starCol = mix(vec3(0.76, 0.87, 1.0), vec3(1.0, 0.95, 0.84), hash(floor(skyAng * 58.0)));
            sky += starCol * (s1 * 1.35 + s2 * 0.85) * uStarIntensity * horizonFade * moonClear * (1.0 - cloudMask * 0.85);
          }

          float sunEdge = pow(sunDot, 3.0) * 0.65 + (1.0 - smoothstep(0.45, 0.8, c1)) * 0.45;
          vec3 cloudCol = mix(uCloudShadowColor, uCloudLitColor, clamp(sunEdge + 0.22, 0.0, 1.0));
          sky = mix(sky, cloudCol, cloudDensity * uCloudOpacity);
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.userData.skipGtao = true;
  scene.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // 2) Distant mountain & treeline skyline ring
  const skylineTex = makeSkylineTexture();
  const skylineGeo = new THREE.CylinderGeometry(125, 125, 28, 64, 1, true);
  const skylineMat = new THREE.MeshBasicMaterial({
    map: skylineTex,
    color: new THREE.Color('#ffffff'),
    transparent: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: true,
  });
  const skyline = new THREE.Mesh(skylineGeo, skylineMat);
  skyline.userData.skipGtao = true;
  skyline.position.set(8, 9.5, 18);
  scene.add(skyline);
  disposables.push(skylineTex, skylineGeo, skylineMat);

  // 3) Lighting rig (key shadow caster + hemisphere + sky/moon fill + flood bounce + 2 wide stadium pools)
  const sunLight = new THREE.DirectionalLight('#ffd096', 2.65);
  sunLight.position.copy(SUN_POSITION);
  sunLight.target.position.set(5.0, 0.0, 18.0);
  sunLight.castShadow = true;
  // Tighter shadow frustum focused on court + bleachers yields ~1.8x sharper texel density at 1024/2048
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.radius = 3.5;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.032;
  sunLight.shadow.camera.near = 6;
  sunLight.shadow.camera.far = 85;
  sunLight.shadow.camera.left = -20;
  sunLight.shadow.camera.right = 21;
  sunLight.shadow.camera.top = 26;
  sunLight.shadow.camera.bottom = -24;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight('#8cb8f0', '#5a5046', 1.12);
  scene.add(hemiLight);

  const coolFill = new THREE.DirectionalLight('#b4d4ff', 0.62);
  coolFill.position.set(-14, 14, 28);
  scene.add(coolFill);

  const floodBounce = new THREE.PointLight('#ffe8be', 1.85, 46, 1.25);
  floodBounce.position.set(9, 10.5, 18);
  scene.add(floodBounce);

  // 2 wide stadium floodlight pools (covers full court evenly at half the per-pixel PBR light cost of 4)
  const stadiumLights: THREE.PointLight[] = [];
  const towerZPositions = [11.0, 30.0];
  for (const lz of towerZPositions) {
    const pt = new THREE.PointLight('#f0f7ff', 0, 42, 1.2);
    pt.position.set(CONTRACANCHA_MAX_X - 0.6, 10.5, lz);
    pt.visible = false;
    scene.add(pt);
    stadiumLights.push(pt);
  }

  const PERF_LIGHT_COMP: Record<
    LightingPreset,
    { sun: number; hemi: number; hemiSky?: string; hemiGround?: string }
  > = {
    morning: { sun: 3.9, hemi: 2.15 },
    golden: { sun: 3.15, hemi: 1.78 },
    night: { sun: 3.05, hemi: 1.42, hemiSky: '#6388be', hemiGround: '#24344f' },
    rain: { sun: 2.55, hemi: 1.78 },
    snow: { sun: 2.85, hemi: 2.15 },
  };

  const applyPreset = (preset: LightingPreset) => {
    currentPreset = preset;
    const cfg = PRESETS[preset];
    const isPerf = currentQuality === 'performance';

    bgColor.set(cfg.background);
    fog.color.set(cfg.fogColor);
    fog.density = cfg.fogDensity;
    renderer.toneMappingExposure = cfg.exposure;
    skylineMat.color.set(cfg.skylineTint);
    skyline.visible = !isPerf;

    // Update sky dome uniforms
    const skyBodyDir = new THREE.Vector3(...cfg.skyBodyPos).normalize();
    const keyLightDir = new THREE.Vector3(...cfg.keyLightPos).normalize();
    sunDirection.copy(keyLightDir);

    skyMat.uniforms.uSunDir.value.copy(skyBodyDir);
    skyMat.uniforms.uZenithColor.value.set(...cfg.zenith);
    skyMat.uniforms.uMidColor.value.set(...cfg.mid);
    skyMat.uniforms.uHorizonColor.value.set(...cfg.horizon);
    skyMat.uniforms.uGroundColor.value.set(...cfg.ground);
    skyMat.uniforms.uSunHaloColor.value.set(...cfg.sunHalo);
    skyMat.uniforms.uSunTightColor.value.set(...cfg.sunTight);
    skyMat.uniforms.uSunCoreColor.value.set(...cfg.sunCore);
    skyMat.uniforms.uSunHaloStrength.value = cfg.sunHaloStrength;
    skyMat.uniforms.uSunTightStrength.value = cfg.sunTightStrength;
    skyMat.uniforms.uSunCorePower.value = cfg.sunCorePower;
    skyMat.uniforms.uSunCoreStrength.value = cfg.sunCoreStrength;
    skyMat.uniforms.uCloudShadowColor.value.set(...cfg.cloudShadow);
    skyMat.uniforms.uCloudLitColor.value.set(...cfg.cloudLit);
    skyMat.uniforms.uCloudOpacity.value = cfg.cloudOpacity;
    skyMat.uniforms.uCloudCover.value = cfg.cloudCover;
    skyMat.uniforms.uCloudSpeed.value = cfg.cloudSpeed;
    skyMat.uniforms.uStarIntensity.value = cfg.starIntensity;
    skyMat.uniforms.uIsNight.value = cfg.isNight;
    skyMat.uniforms.uLowQuality.value = isPerf ? 1.0 : 0.0;

    // Lazy-cached PMREM HDRI environment (disabled in performance mode to eliminate per-pixel IBL cubeUV sampling)
    if (isPerf) {
      scene.environment = null;
      scene.environmentIntensity = 0;
    } else {
      let envRT = envCache.get(preset);
      if (!envRT) {
        envRT = generatePresetPMREM(renderer, cfg);
        envCache.set(preset, envRT);
      }
      scene.environment = envRT.texture;
      scene.environmentIntensity = cfg.envIntensity;
    }

    // Update lights (in performance mode: 1 DirectionalLight + 1 HemisphereLight only, compensated cleanly)
    sunLight.position.set(...cfg.keyLightPos);
    sunLight.target.position.set(...cfg.keyLightTarget);
    sunLight.target.updateMatrixWorld();
    sunLight.color.set(cfg.keyLightColor);
    sunLight.castShadow = !isPerf;
    sunLight.shadow.radius = highShadows ? cfg.shadowRadiusHigh : cfg.shadowRadiusLow;

    if (isPerf) {
      const comp = PERF_LIGHT_COMP[preset];
      sunLight.intensity = comp.sun;
      hemiLight.color.set(comp.hemiSky ?? cfg.hemiSky);
      hemiLight.groundColor.set(comp.hemiGround ?? cfg.hemiGround);
      hemiLight.intensity = comp.hemi;
      coolFill.visible = false;
      floodBounce.visible = false;
      for (const pt of stadiumLights) pt.visible = false;
    } else {
      sunLight.intensity = cfg.keyLightIntensity;
      hemiLight.color.set(cfg.hemiSky);
      hemiLight.groundColor.set(cfg.hemiGround);
      hemiLight.intensity = cfg.hemiIntensity;

      coolFill.visible = true;
      coolFill.position.set(...cfg.fillPos);
      coolFill.color.set(cfg.fillColor);
      coolFill.intensity = cfg.fillIntensity;

      floodBounce.position.set(...cfg.floodBouncePos);
      floodBounce.color.set(cfg.floodBounceColor);
      floodBounce.intensity = cfg.floodBounceIntensity;
      floodBounce.distance = cfg.floodBounceDistance;
      floodBounce.decay = cfg.floodBounceDecay;
      floodBounce.visible = cfg.floodBounceIntensity > 0.01;

      for (const pt of stadiumLights) {
        pt.color.set(cfg.stadiumColor);
        pt.intensity = cfg.stadiumIntensity;
        pt.distance = cfg.stadiumDecay > 0 ? cfg.stadiumDistance : 42;
        pt.decay = cfg.stadiumDecay;
        pt.visible = cfg.stadiumIntensity > 0.01;
      }
    }
  };

  applyPreset(initialPreset);

  let elapsed = 0;

  return {
    sunDirection,
    sunLight,
    update(dt: number) {
      elapsed += dt;
      skyMat.uniforms.uTime.value = elapsed;
    },
    setShadowQuality(quality: GraphicsQuality, gpuTier: GpuTier = 'unknown', maxTextureSize = 2048) {
      currentQuality = quality;
      const isPerf = quality === 'performance';
      const isDedicated = gpuTier === 'dedicated';
      highShadows = quality === 'ultra' || quality === 'high';
      if (isPerf) {
        sunLight.castShadow = false;
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose();
          sunLight.shadow.map = null;
        }
      } else {
        sunLight.castShadow = true;
        let targetSize = 1024;
        if (quality === 'ultra') {
          targetSize = isDedicated && maxTextureSize >= 4096 ? 4096 : 2048;
        } else if (quality === 'high' && isDedicated && maxTextureSize >= 2048) {
          targetSize = 2048;
        }
        if (sunLight.shadow.mapSize.x !== targetSize) {
          sunLight.shadow.mapSize.set(targetSize, targetSize);
          sunLight.shadow.map?.dispose();
          sunLight.shadow.map = null;
        }
      }
      applyPreset(currentPreset);
    },
    setPreset(preset: LightingPreset) {
      applyPreset(preset);
    },
    getPreset() {
      return currentPreset;
    },
    dispose() {
      scene.environment = null;
      for (const rt of envCache.values()) rt.dispose();
      envCache.clear();
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildGoldenHourEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): EnvironmentHandle {
  return buildCourtEnvironment(scene, renderer, 'golden');
}
