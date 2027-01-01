import {
  CHAPA_HEIGHT,
  CONTRACANCHA_MAX_X,
  COURT_LENGTH,
  COURT_WIDTH,
  CUADRO_11_Z,
  CUADRO_3_Z,
  CUADRO_5_Z,
  CUADRO_7_Z,
  CUADRO_COUNT,
  CUADRO_SPACING,
  WALL_HEIGHT,
} from '@frontenis/shared';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GpuTier } from '../lib/gpuInfo';
import type { CourtTheme, GraphicsQuality, LightingPreset } from '../lib/storage';
import { createDashTexture, createThemeArt, type ThemeArt } from './CourtThemeArt';
import { createThemeDecor, type ThemeDecor } from './CourtThemeDecor';
import { buildCrowdAndBleachers, type CrowdHandle, type CrowdReactionKind } from './CrowdBuilder';
import {
  createBarkPBR,
  createChapaPBR,
  createContactAoTexture,
  createCourtFloorDetailMaps,
  createCourtFloorPBR,
  createEdgeAoStripTexture,
  createGrassPBR,
  createSoftGlowTexture,
  createStuccoPBR,
  createWoodSlatPBR,
  getMaxTextureAnisotropy,
  type PBRTextureSet,
} from './ProceduralTextures';
import {
  applySubsurfaceScattering,
  createCourtReflectorShader,
  createVolumetricBeamMaterial,
  updateSubsurfaceScattering,
} from './Shaders';

export interface CourtHandle {
  frontisServeZoneMesh: THREE.Mesh;
  leftWall: THREE.Mesh;
  setReflectionsEnabled(enabled: boolean): void;
  setVolumetricsEnabled(enabled: boolean): void;
  setQuality(quality: GraphicsQuality, gpuTier?: GpuTier): void;
  setLightingPreset(preset: LightingPreset, lightDir: THREE.Vector3): void;
  setRearWallCameraZ(cameraZ: number): void;
  triggerCrowdReaction(kind: CrowdReactionKind, intensity?: number, originZ?: number): void;
  setCrowdBallFocus(x: number, y: number, z: number, rallyCount: number): void;
  update(dt: number, elapsedTime: number): void;
  dispose(): void;
}

function makeWallSignMesh(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 512);

  ctx.save();
  ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
  ctx.fillRect(140, 82, 744, 58);
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
  ctx.lineWidth = 5;
  ctx.strokeRect(140, 82, 744, 58);

  ctx.font = '700 36px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CANCHA OFICIAL · 11 CUADROS (40 m)', 512, 112);

  ctx.font = '800 132px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fillText('FRONTENIS', 512, 248);

  ctx.font = '700 44px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = '#facc15';
  ctx.fillText('Online · Solos & Dúos · PC', 512, 355);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = getMaxTextureAnisotropy();
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 5.2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  mesh.rotation.y = Math.PI / 2;
  mesh.position.set(0.03, 5.65, 6.2);
  return mesh;
}

/**
 * Crea un único atlas 512×512 (4×3 celdas) y una sola malla fusionada con los 11 números
 * de cuadro pintados sobre la pared izquierda (1 draw call + 1 textura en vez de 11 sprites/texturas).
 */
function makeCuadroNumbersBatch(color = '#facc15'): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const cols = 4;
  const rows = 3;
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '800 84px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 7;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const geos: THREE.PlaneGeometry[] = [];
  for (let c = 1; c <= CUADRO_COUNT; c++) {
    const idx = c - 1;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = col * cell + cell * 0.5;
    const cy = row * cell + cell * 0.53;
    ctx.strokeText(String(c), cx, cy);
    ctx.fillText(String(c), cx, cy);

    const plane = new THREE.PlaneGeometry(0.58, 0.58);
    // Ajustar UVs a la celda (col, row) del atlas (flipY=true en CanvasTexture)
    const u0 = col / cols;
    const u1 = (col + 1) / cols;
    const vTop = 1 - row / rows;
    const vBot = 1 - (row + 1) / rows;
    const uv = plane.attributes.uv as THREE.BufferAttribute;
    uv.setXY(0, u0, vTop);
    uv.setXY(1, u1, vTop);
    uv.setXY(2, u0, vBot);
    uv.setXY(3, u1, vBot);

    plane.rotateY(Math.PI / 2);
    plane.translate(0.05, 1.15, c * CUADRO_SPACING);
    geos.push(plane);
  }

  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = getMaxTextureAnisotropy();
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.userData.skipGtao = true;
  return { mesh, texture };
}

function makeFenceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(220, 232, 242, 0.56)';
  ctx.lineWidth = 2.6;
  const step = 16;
  for (let i = -128; i <= 256; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 2);
  tex.anisotropy = getMaxTextureAnisotropy();
  return tex;
}

/**
 * Construye todas las bancas clásicas fusionadas en solo 3 draw calls (madera, estructura, AO).
 */
function buildBatchedBenches(
  zPositions: number[],
  xPos: number,
  woodMat: THREE.MeshStandardMaterial,
  legMat: THREE.MeshStandardMaterial,
  aoTex: THREE.Texture,
): THREE.Group {
  const group = new THREE.Group();
  const woodGeos: THREE.BufferGeometry[] = [];
  const legGeos: THREE.BufferGeometry[] = [];
  const aoGeos: THREE.BufferGeometry[] = [];

  for (const bz of zPositions) {
    for (let i = 0; i < 3; i++) {
      const slat = new THREE.BoxGeometry(0.14, 0.048, 1.92);
      slat.translate(xPos - 0.16 + i * 0.16, 0.44, bz);
      woodGeos.push(slat);
    }
    for (let i = 0; i < 2; i++) {
      const backSlat = new THREE.BoxGeometry(0.045, 0.15, 1.92);
      backSlat.rotateZ(-0.15);
      backSlat.translate(xPos + 0.2 + i * 0.03, 0.58 + i * 0.18, bz);
      woodGeos.push(backSlat);
    }
    for (const lz of [-0.76, 0.76]) {
      const leg = new THREE.BoxGeometry(0.44, 0.44, 0.065);
      leg.translate(xPos, 0.22, bz + lz);
      legGeos.push(leg);

      const brace = new THREE.BoxGeometry(0.055, 0.42, 0.055);
      brace.rotateZ(-0.15);
      brace.translate(xPos + 0.22, 0.62, bz + lz);
      legGeos.push(brace);
    }
    const ao = new THREE.PlaneGeometry(0.95, 2.35);
    ao.rotateX(-Math.PI / 2);
    ao.translate(xPos + 0.04, 0.011, bz);
    aoGeos.push(ao);
  }

  const woodMesh = new THREE.Mesh(mergeGeometries(woodGeos, false), woodMat);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  group.add(woodMesh);

  const legMesh = new THREE.Mesh(mergeGeometries(legGeos, false), legMat);
  legMesh.castShadow = true;
  legMesh.receiveShadow = true;
  group.add(legMesh);

  const aoMesh = new THREE.Mesh(
    mergeGeometries(aoGeos, false),
    new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  aoMesh.userData.skipGtao = true;
  group.add(aoMesh);

  for (const g of woodGeos) g.dispose();
  for (const g of legGeos) g.dispose();
  for (const g of aoGeos) g.dispose();

  return group;
}

/**
 * Construye los 15 árboles del parque exterior en 4 InstancedMesh (troncos, pinos, copas, AO)
 * en vez de 105 draw calls + 4 shaders SSS independientes.
 */
function buildInstancedTrees(
  treeCoords: Array<{ x: number; z: number; s: number }>,
  trunkMat: THREE.MeshStandardMaterial,
  foliageMat: THREE.MeshStandardMaterial,
  aoTex: THREE.Texture,
): THREE.Group {
  const group = new THREE.Group();
  const palette = [
    new THREE.Color('#4b7d3b'),
    new THREE.Color('#3f6c32'),
    new THREE.Color('#5b9445'),
    new THREE.Color('#345a2b'),
  ];

  const trunkMatrices: THREE.Matrix4[] = [];
  const aoMatrices: THREE.Matrix4[] = [];
  const coneInstances: Array<{ mat: THREE.Matrix4; color: THREE.Color }> = [];
  const puffInstances: Array<{ mat: THREE.Matrix4; color: THREE.Color }> = [];

  const dummy = new THREE.Object3D();

  treeCoords.forEach((t, idx) => {
    const seed = idx + 1;
    const isConifer = seed % 2 === 0;
    const scale = t.s;
    const trunkH = (isConifer ? 3.4 : 3.0) * scale;

    dummy.position.set(t.x, trunkH * 0.5, t.z);
    dummy.rotation.set(0, seed * 0.7, 0);
    dummy.scale.set(scale, trunkH, scale);
    dummy.updateMatrix();
    trunkMatrices.push(dummy.matrix.clone());

    dummy.position.set(t.x, -0.02, t.z);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.set(2.55 * scale, 2.55 * scale, 1);
    dummy.updateMatrix();
    aoMatrices.push(dummy.matrix.clone());

    const crownY = trunkH * 0.78;
    if (isConifer) {
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const u = i / (tiers - 1);
        const rad = (2.25 - u * 1.35 + ((seed + i) % 3) * 0.08) * scale;
        const h = (2.4 - u * 0.6) * scale;
        dummy.position.set(
          t.x + Math.sin(seed + i * 1.9) * 0.14 * scale,
          crownY + i * 1.08 * scale,
          t.z + Math.cos(seed + i * 1.4) * 0.14 * scale,
        );
        dummy.rotation.set(
          Math.sin(seed + i) * 0.05,
          i * 0.72 + seed * 0.3,
          Math.cos(seed + i) * 0.05,
        );
        dummy.scale.set(rad, h, rad);
        dummy.updateMatrix();
        coneInstances.push({
          mat: dummy.matrix.clone(),
          color: palette[(seed + i) % palette.length],
        });
      }
    } else {
      const puffs = 5;
      for (let i = 0; i < puffs; i++) {
        const rad = (i === 0 ? 1.95 : 1.38 - (i % 3) * 0.16) * scale;
        const ang = (i / (puffs - 1)) * Math.PI * 2 + seed * 0.8;
        dummy.position.set(
          t.x + (i === 0 ? 0 : Math.cos(ang) * 0.95 * scale),
          crownY + (i === 0 ? 1.65 : 0.75 + (i % 2) * 0.75) * scale,
          t.z + (i === 0 ? 0 : Math.sin(ang) * 0.95 * scale),
        );
        dummy.rotation.set(seed * 0.2, i * 0.9, 0.1);
        dummy.scale.set(1.08 * rad, 0.84 * rad, 1.05 * rad);
        dummy.updateMatrix();
        puffInstances.push({
          mat: dummy.matrix.clone(),
          color: palette[(seed + i) % palette.length],
        });
      }
    }
  });

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 1.0, 8);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trunkMatrices.length);
  trunkMatrices.forEach((m, i) => trunks.setMatrixAt(i, m));
  trunks.instanceMatrix.needsUpdate = true;
  trunks.castShadow = true;
  trunks.receiveShadow = false;
  group.add(trunks);

  const coneGeo = new THREE.ConeGeometry(1.0, 1.0, 8);
  const cones = new THREE.InstancedMesh(coneGeo, foliageMat, coneInstances.length);
  coneInstances.forEach((inst, i) => {
    cones.setMatrixAt(i, inst.mat);
    cones.setColorAt(i, inst.color);
  });
  cones.instanceMatrix.needsUpdate = true;
  if (cones.instanceColor) cones.instanceColor.needsUpdate = true;
  cones.castShadow = true;
  cones.receiveShadow = false;
  group.add(cones);

  const puffGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const puffs = new THREE.InstancedMesh(puffGeo, foliageMat, puffInstances.length);
  puffInstances.forEach((inst, i) => {
    puffs.setMatrixAt(i, inst.mat);
    puffs.setColorAt(i, inst.color);
  });
  puffs.instanceMatrix.needsUpdate = true;
  if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
  puffs.castShadow = true;
  puffs.receiveShadow = false;
  group.add(puffs);

  const aoGeo = new THREE.CircleGeometry(1.0, 16);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const aos = new THREE.InstancedMesh(aoGeo, aoMat, aoMatrices.length);
  aoMatrices.forEach((m, i) => aos.setMatrixAt(i, m));
  aos.instanceMatrix.needsUpdate = true;
  aos.userData.skipGtao = true;
  group.add(aos);

  return group;
}

export function buildFrontenisCourt(
  scene: THREE.Scene,
  sunDirection: THREE.Vector3,
  theme: CourtTheme = 'clasica',
): CourtHandle {
  const courtGroup = new THREE.Group();
  const ownedTextures: THREE.Texture[] = [];
  const volumetricMaterials: THREE.ShaderMaterial[] = [];
  const floodBeamMaterials: THREE.ShaderMaterial[] = [];
  const floodBeamMeshes: THREE.Object3D[] = [];
  const glareSprites: THREE.Sprite[] = [];
  const sunShaftMaterials: THREE.ShaderMaterial[] = [];
  const sunShaftMeshes: THREE.Mesh[] = [];
  const reflectSkipObjects: THREE.Object3D[] = [];
  const perfHiddenExtras: THREE.Object3D[] = [];
  const pbrSimplifiable: Array<{
    mat: THREE.MeshStandardMaterial;
    normalMap: THREE.Texture | null;
    roughnessMap: THREE.Texture | null;
    aoMap: THREE.Texture | null;
    normalRoughness: number;
    perfRoughness: number;
  }> = [];

  const registerPerfPbr = (mat: THREE.MeshStandardMaterial, perfRoughness: number) => {
    pbrSimplifiable.push({
      mat,
      normalMap: mat.normalMap,
      roughnessMap: mat.roughnessMap,
      aoMap: mat.aoMap,
      normalRoughness: mat.roughness,
      perfRoughness,
    });
  };

  let volumetricsEnabled = true;
  let activeLightingPreset: LightingPreset = 'golden';
  let activeQuality: GraphicsQuality = 'high';
  let activeGpuTier: GpuTier = 'unknown';
  let reflectorFrameParity = 0;

  // Cancha temática (Pelotari / Alba / Kai / Bruno): murales, piso, neón y decoración propia
  const art: ThemeArt | null = theme === 'clasica' ? null : createThemeArt(theme);
  const decor: ThemeDecor | null =
    art && theme !== 'clasica' ? createThemeDecor(theme, art.neonK) : null;
  const crowd: CrowdHandle = buildCrowdAndBleachers(theme);
  const glowMats: THREE.MeshStandardMaterial[] = [];
  const lineMats: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color; neon: boolean }> = [];

  const trackPBR = (set: PBRTextureSet | null) => {
    if (!set) return;
    ownedTextures.push(set.map, set.normalMap, set.roughnessMap);
    if (set.aoMap && set.aoMap !== set.roughnessMap) {
      ownedTextures.push(set.aoMap);
    }
  };

  const applyThemeWall = (
    mat: THREE.MeshStandardMaterial,
    map: THREE.Texture,
    glow: THREE.Texture | null,
    glowScale = 1,
    tint = '#ffffff',
  ) => {
    if (!art) return;
    mat.map = map;
    if (!art.useStucco) {
      mat.normalMap = null;
      mat.roughnessMap = null;
      mat.aoMap = null;
      mat.roughness = 0.78;
      mat.metalness = 0.08;
    }
    if (glow) {
      mat.emissive.set('#ffffff');
      mat.emissiveMap = glow;
      mat.emissiveIntensity = art.neonK.golden * glowScale;
      mat.userData.glowScale = glowScale;
      mat.color.set(tint);
      glowMats.push(mat);
    }
    mat.needsUpdate = true;
  };

  const makeLineMat = (color: string, dashVertical: boolean | null): THREE.MeshBasicMaterial => {
    const mat = new THREE.MeshBasicMaterial({ color });
    if (art?.dashedLines && dashVertical !== null) {
      const dash = createDashTexture(dashVertical);
      if (dashVertical) dash.repeat.set(1, (COURT_LENGTH + 0.3) / 0.9);
      else dash.repeat.set(COURT_WIDTH / 0.9, 1);
      mat.map = dash;
      mat.alphaTest = 0.5;
      ownedTextures.push(dash);
    }
    lineMats.push({ mat, base: new THREE.Color(color), neon: Boolean(art?.chapaEmissive) });
    return mat;
  };

  // Generación CONDICIONAL de PBR: no desperdiciar RAM/CPU creando texturas clásicas que el tema no usa
  const needStucco = !art || art.useStucco;
  const floorClassicPBR = !art ? createCourtFloorPBR(3, 8) : null;
  const floorThemeDetails = art ? createCourtFloorDetailMaps(3, 8) : null;
  const frontisPBR = needStucco ? createStuccoPBR('#3f9e7a', '#246c51', 11, true) : null;
  const leftWallPBR = needStucco ? createStuccoPBR('#38906e', '#216149', 23, true) : null;
  const chapaPBR = createChapaPBR();
  const grassPBR = !art ? createGrassPBR(18, 18) : null;
  const barkPBR = !art ? createBarkPBR() : null;
  const woodPBR = !art ? createWoodSlatPBR() : null;

  trackPBR(floorClassicPBR);
  if (floorThemeDetails) {
    ownedTextures.push(floorThemeDetails.normalMap, floorThemeDetails.roughnessMap);
  }
  trackPBR(frontisPBR);
  trackPBR(leftWallPBR);
  trackPBR(chapaPBR);
  trackPBR(grassPBR);
  trackPBR(barkPBR);
  trackPBR(woodPBR);

  // Texturas compartidas cacheadas (no se liberan al cambiar de tema, las libera disposeProceduralTextures)
  const contactAoTex = createContactAoTexture(128);
  const edgeAoTex = createEdgeAoStripTexture();
  const glareTex = createSoftGlowTexture(128);

  const floorNormalMap = floorClassicPBR ? floorClassicPBR.normalMap : floorThemeDetails!.normalMap;
  const floorRoughMap = floorClassicPBR ? floorClassicPBR.roughnessMap : floorThemeDetails!.roughnessMap;
  const floorAoMap = floorClassicPBR ? floorClassicPBR.aoMap : floorThemeDetails!.aoMap;

  // Exterior park turf
  const grassMat = art
    ? new THREE.MeshStandardMaterial({ map: art.groundMap, color: art.groundColor, roughness: 0.96, metalness: 0 })
    : new THREE.MeshStandardMaterial({
        map: grassPBR!.map,
        normalMap: grassPBR!.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: grassPBR!.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
      });
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(210, 210), grassMat);
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(10, -0.05, 16);
  grass.receiveShadow = true;
  courtGroup.add(grass);
  registerPerfPbr(grassMat, 0.94);

  // Concrete perimeter curb edging along contracancha & front apron
  const concreteMat = new THREE.MeshStandardMaterial({
    color: art?.curbColor ?? '#9ca3af',
    roughness: 0.86,
    metalness: 0.04,
  });
  const sideCurb = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.14, COURT_LENGTH + 2.4),
    concreteMat,
  );
  sideCurb.position.set(CONTRACANCHA_MAX_X + 0.18, 0.02, COURT_LENGTH / 2 + 0.5);
  sideCurb.receiveShadow = true;
  sideCurb.castShadow = true;
  courtGroup.add(sideCurb);

  // Tournament blue acrylic court floor
  const floorWidth = CONTRACANCHA_MAX_X + 0.6;
  const floorLength = COURT_LENGTH + 2.0;
  const floorMat = new THREE.MeshStandardMaterial({
    map: art ? art.floorMap : floorClassicPBR!.map,
    normalMap: floorNormalMap,
    normalScale: new THREE.Vector2(art ? 0.2 : 0.45, art ? 0.2 : 0.45),
    roughnessMap: floorRoughMap,
    aoMap: floorAoMap,
    aoMapIntensity: 0.65,
    roughness: 1.0,
    metalness: 0.05,
  });
  if (art?.floorGlow) {
    floorMat.emissive.set('#ffffff');
    floorMat.emissiveMap = art.floorGlow;
    floorMat.emissiveIntensity = art.neonK.golden * 0.55;
    floorMat.userData.glowScale = 0.55;
    glowMats.push(floorMat);
  }
  const courtFloor = new THREE.Mesh(new THREE.PlaneGeometry(floorWidth, floorLength), floorMat);
  courtFloor.rotation.x = -Math.PI / 2;
  courtFloor.position.set(floorWidth / 2 - 0.1, 0, COURT_LENGTH / 2 + 0.5);
  courtFloor.receiveShadow = true;
  courtGroup.add(courtFloor);
  registerPerfPbr(floorMat, 0.82);

  // Planar Fresnel + roughness-masked reflection (multisample 0 + selective culling saves ~40% GPU)
  const reflectorGeo = new THREE.PlaneGeometry(floorWidth, floorLength);
  const reflectorShader = createCourtReflectorShader(
    floorRoughMap,
    new THREE.Vector2(3, 8),
  );
  const reflector = new Reflector(reflectorGeo, {
    clipBias: 0.004,
    textureWidth: 512,
    textureHeight: 512,
    color: 0xffffff,
    multisample: 0,
    shader: reflectorShader,
  });
  const reflMat = reflector.material as THREE.ShaderMaterial;
  reflMat.transparent = true;
  reflMat.depthWrite = false;
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(floorWidth / 2 - 0.1, 0.004, COURT_LENGTH / 2 + 0.5);

  const origOnBeforeRender = reflector.onBeforeRender;
  const hiddenForReflect: THREE.Object3D[] = [];
  reflector.onBeforeRender = function (renderer, sc, cam, geo, mat, grp) {
    if (sc.overrideMaterial !== null) return;
    // En calidad 'high' con GPU integrada/desconocida, refrescar el reflejo en frames alternos (30 Hz)
    if (activeQuality === 'high' && activeGpuTier !== 'dedicated') {
      reflectorFrameParity = (reflectorFrameParity + 1) & 1;
      if (reflectorFrameParity === 1) return;
    }
    hiddenForReflect.length = 0;
    for (let i = 0; i < reflectSkipObjects.length; i++) {
      const obj = reflectSkipObjects[i];
      if (obj.visible) {
        hiddenForReflect.push(obj);
        obj.visible = false;
      }
    }
    origOnBeforeRender.call(this, renderer, sc, cam, geo, mat, grp);
    for (let i = 0; i < hiddenForReflect.length; i++) {
      hiddenForReflect[i].visible = true;
    }
    hiddenForReflect.length = 0;
  };
  courtGroup.add(reflector);

  // Frontis (z = 0, width 10m, height 10m)
  const frontisMat = new THREE.MeshStandardMaterial({
    map: frontisPBR?.map ?? null,
    normalMap: frontisPBR?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: frontisPBR?.roughnessMap ?? null,
    aoMap: frontisPBR?.aoMap ?? null,
    aoMapIntensity: 0.48,
    roughness: 1.0,
    metalness: 0.02,
  });
  if (art) applyThemeWall(frontisMat, art.frontisMap, art.frontisGlow, 0.22, '#8c8c8c');
  const frontis = new THREE.Mesh(
    new THREE.BoxGeometry(COURT_WIDTH + 0.6, WALL_HEIGHT, 0.55),
    frontisMat,
  );
  frontis.position.set(COURT_WIDTH / 2 - 0.05, WALL_HEIGHT / 2, -0.275);
  frontis.receiveShadow = true;
  frontis.castShadow = true;
  courtGroup.add(frontis);
  registerPerfPbr(frontisMat, 0.85);

  // Top concrete coping cap trim & rear structural buttress pilasters fused into 1 draw call
  const concreteParts: THREE.BoxGeometry[] = [];
  const pushConcrete = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    concreteParts.push(b);
  };
  pushConcrete(COURT_WIDTH + 0.9, 0.24, 0.78, COURT_WIDTH / 2 - 0.05, WALL_HEIGHT + 0.1, -0.28);
  pushConcrete(0.76, 0.24, COURT_LENGTH + 0.8, -0.28, WALL_HEIGHT + 0.1, COURT_LENGTH / 2);
  for (const bx of [0.5, 3.6, 6.8, 9.8]) {
    pushConcrete(0.45, WALL_HEIGHT, 0.65, bx, WALL_HEIGHT / 2, -0.82);
  }
  const capsAndButtresses = new THREE.Mesh(mergeGeometries(concreteParts, false), concreteMat);
  for (const b of concreteParts) b.dispose();
  capsAndButtresses.castShadow = true;
  capsAndButtresses.receiveShadow = true;
  courtGroup.add(capsAndButtresses);

  // Brushed yellow metallic chapa (1.0 m official height)
  const chapaMat = new THREE.MeshStandardMaterial({
    map: chapaPBR.map,
    normalMap: chapaPBR.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: chapaPBR.roughnessMap,
    roughness: 1.0,
    metalness: 0.42,
  });
  if (art) {
    chapaMat.color.set(art.chapaTint);
    if (art.chapaEmissive) {
      chapaMat.emissive.set(art.chapaEmissive);
      chapaMat.emissiveIntensity = art.neonK.golden * 0.35;
      chapaMat.userData.glowScale = 0.35;
      glowMats.push(chapaMat);
    }
  }
  const chapa = new THREE.Mesh(
    new THREE.BoxGeometry(COURT_WIDTH + 0.15, CHAPA_HEIGHT, 0.09),
    chapaMat,
  );
  chapa.position.set(COURT_WIDTH / 2, CHAPA_HEIGHT / 2, 0.025);
  chapa.receiveShadow = true;
  chapa.castShadow = true;
  courtGroup.add(chapa);
  registerPerfPbr(chapaMat, 0.48);

  // Red official boundary lines on frontis (fused)
  const redMat = new THREE.MeshStandardMaterial({
    color: art?.boundaryColor ?? '#dc2626',
    roughness: 0.42,
    metalness: 0.08,
  });
  if (art?.chapaEmissive) {
    redMat.emissive.set(art.boundaryColor);
    redMat.emissiveIntensity = art.neonK.golden;
    glowMats.push(redMat);
  }
  const r1 = new THREE.BoxGeometry(0.18, WALL_HEIGHT, 0.09);
  r1.translate(COURT_WIDTH + 0.06, WALL_HEIGHT / 2, 0.02);
  const r2 = new THREE.BoxGeometry(COURT_WIDTH + 0.3, 0.16, 0.09);
  r2.translate(COURT_WIDTH / 2, WALL_HEIGHT - 0.06, 0.02);
  courtGroup.add(new THREE.Mesh(mergeGeometries([r1, r2], false), redMat));
  r1.dispose();
  r2.dispose();

  // Left wall (x = 0, length 40m, height 10m)
  const leftWallMat = new THREE.MeshStandardMaterial({
    map: leftWallPBR?.map ?? null,
    normalMap: leftWallPBR?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: leftWallPBR?.roughnessMap ?? null,
    aoMap: leftWallPBR?.aoMap ?? null,
    aoMapIntensity: 0.48,
    roughness: 1.0,
    metalness: 0.02,
  });
  if (art) applyThemeWall(leftWallMat, art.leftMap, art.leftGlow, 0.45, '#b4b4b4');
  const leftWall = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, WALL_HEIGHT, COURT_LENGTH + 0.6),
    leftWallMat,
  );
  leftWall.position.set(-0.275, WALL_HEIGHT / 2, COURT_LENGTH / 2);
  leftWall.receiveShadow = true;
  leftWall.castShadow = true;
  courtGroup.add(leftWall);
  registerPerfPbr(leftWallMat, 0.85);

  // Crisp left wall signage
  if (!art) {
    const signMesh = makeWallSignMesh();
    const signTex = (signMesh.material as THREE.MeshBasicMaterial).map;
    if (signTex) ownedTextures.push(signTex);
    courtGroup.add(signMesh);
  }

  // Baked crease AO decals fused into 1 draw call
  const edgeAoMat = new THREE.MeshBasicMaterial({
    map: edgeAoTex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const ao1 = new THREE.PlaneGeometry(COURT_WIDTH + 0.3, 0.95);
  ao1.rotateX(-Math.PI / 2);
  ao1.translate(COURT_WIDTH / 2, 0.008, 0.47);

  const ao2 = new THREE.PlaneGeometry(COURT_LENGTH + 0.2, 0.95);
  ao2.rotateX(-Math.PI / 2);
  ao2.rotateY(Math.PI / 2);
  ao2.translate(0.47, 0.008, COURT_LENGTH / 2);

  const ao3 = new THREE.PlaneGeometry(WALL_HEIGHT, 0.7);
  ao3.rotateZ(-Math.PI / 2);
  ao3.translate(0.35, WALL_HEIGHT / 2, 0.02);

  const ao4 = new THREE.PlaneGeometry(WALL_HEIGHT, 0.7);
  ao4.rotateZ(Math.PI / 2);
  ao4.rotateY(Math.PI / 2);
  ao4.translate(0.02, WALL_HEIGHT / 2, 0.35);

  const edgeAoMesh = new THREE.Mesh(mergeGeometries([ao1, ao2, ao3, ao4], false), edgeAoMat);
  edgeAoMesh.userData.skipGtao = true;
  ao1.dispose();
  ao2.dispose();
  ao3.dispose();
  ao4.dispose();
  courtGroup.add(edgeAoMesh);

  // Rear rebound wall (z = 40m) — inner face (-Z) solid-ish, outer face (+Z) translucent ghost wall
  // so the trailing 3P camera passes freely behind the wall and still reads its bounds & ball bounce
  const backWallMat = new THREE.MeshStandardMaterial({
    map: art ? art.frontisMap : frontisPBR!.map,
    normalMap: needStucco ? frontisPBR!.normalMap : null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: needStucco ? frontisPBR!.roughnessMap : null,
    roughness: needStucco ? 1.0 : 0.78,
    side: THREE.FrontSide,
    transparent: true,
    opacity: 0.72,
  });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(COURT_WIDTH, WALL_HEIGHT), backWallMat);
  backWall.position.set(COURT_WIDTH / 2, WALL_HEIGHT / 2, COURT_LENGTH);
  backWall.rotation.y = Math.PI;
  courtGroup.add(backWall);
  registerPerfPbr(backWallMat, 0.85);

  const BACK_WALL_OUTER_OPACITY = 0.22;
  const BACK_WALL_BORDER_OPACITY = 0.48;
  const backWallOuterMat = new THREE.MeshBasicMaterial({
    map: art ? art.frontisMap : frontisPBR!.map,
    color: '#fde6c4',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const backWallOuter = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_WIDTH, WALL_HEIGHT),
    backWallOuterMat,
  );
  backWallOuter.position.set(COURT_WIDTH / 2, WALL_HEIGHT / 2, COURT_LENGTH);
  backWallOuter.visible = false;
  backWallOuter.userData.skipGtao = true;
  courtGroup.add(backWallOuter);
  reflectSkipObjects.push(backWallOuter);

  const bwT = 0.1;
  const bwTop = new THREE.PlaneGeometry(COURT_WIDTH, bwT);
  bwTop.translate(COURT_WIDTH / 2, WALL_HEIGHT - bwT / 2, COURT_LENGTH + 0.004);
  const bwBot = new THREE.PlaneGeometry(COURT_WIDTH, bwT);
  bwBot.translate(COURT_WIDTH / 2, bwT / 2, COURT_LENGTH + 0.004);
  const bwLeft = new THREE.PlaneGeometry(bwT, WALL_HEIGHT);
  bwLeft.translate(bwT / 2, WALL_HEIGHT / 2, COURT_LENGTH + 0.004);
  const bwRight = new THREE.PlaneGeometry(bwT, WALL_HEIGHT);
  bwRight.translate(COURT_WIDTH - bwT / 2, WALL_HEIGHT / 2, COURT_LENGTH + 0.004);
  const backWallOuterBorderMat = new THREE.MeshBasicMaterial({
    color: art?.lineColor ?? '#f1f5f9',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const backWallOuterBorder = new THREE.Mesh(
    mergeGeometries([bwTop, bwBot, bwLeft, bwRight], false),
    backWallOuterBorderMat,
  );
  bwTop.dispose();
  bwBot.dispose();
  bwLeft.dispose();
  bwRight.dispose();
  backWallOuterBorder.visible = false;
  backWallOuterBorder.userData.skipGtao = true;
  courtGroup.add(backWallOuterBorder);
  reflectSkipObjects.push(backWallOuterBorder);

  // Painted court lines kept ABOVE reflector (y = 0.012..0.015)
  const lineRedFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, COURT_LENGTH + 0.3),
    makeLineMat(art?.boundaryColor ?? '#ef4444', true),
  );
  lineRedFloor.rotation.x = -Math.PI / 2;
  lineRedFloor.position.set(COURT_WIDTH, 0.014, COURT_LENGTH / 2);
  courtGroup.add(lineRedFloor);

  // Fuse the 5 horizontal white floor lines into 1 draw call
  const whiteLineMat = makeLineMat(art?.lineColor ?? '#f1f5f9', false);
  const whiteLineGeos: THREE.PlaneGeometry[] = [];
  const linePositions = [
    { z: CUADRO_3_Z, width: 0.11, y: 0.012 },
    { z: CUADRO_5_Z, width: 0.11, y: 0.012 },
    { z: CUADRO_7_Z, width: 0.08, y: 0.012 },
    { z: CUADRO_11_Z, width: 0.09, y: 0.012 },
    { z: COURT_LENGTH, width: 0.12, y: 0.013 },
  ];
  for (const lp of linePositions) {
    const lg = new THREE.PlaneGeometry(COURT_WIDTH, lp.width);
    lg.rotateX(-Math.PI / 2);
    lg.translate(COURT_WIDTH / 2, lp.y, lp.z);
    whiteLineGeos.push(lg);
  }
  courtGroup.add(new THREE.Mesh(mergeGeometries(whiteLineGeos, false), whiteLineMat));
  for (const g of whiteLineGeos) g.dispose();

  // Serve target zone highlight above reflector
  const frontisServeZoneMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_WIDTH - 0.1, CUADRO_5_Z - CUADRO_3_Z),
    new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    }),
  );
  frontisServeZoneMesh.rotation.x = -Math.PI / 2;
  frontisServeZoneMesh.position.set(COURT_WIDTH / 2, 0.009, (CUADRO_3_Z + CUADRO_5_Z) / 2);
  frontisServeZoneMesh.userData.skipGtao = true;
  courtGroup.add(frontisServeZoneMesh);

  // Cuadro marks fused into 1 draw call + numbers atlas in 1 draw call (was 33 draw calls + 11 textures!)
  const yellowTickMat = new THREE.MeshBasicMaterial({ color: art?.numberColor ?? '#facc15' });
  const tickGeos: THREE.BufferGeometry[] = [];
  for (let c = 1; c <= CUADRO_COUNT; c++) {
    const z = c * CUADRO_SPACING;
    const vTick = new THREE.BoxGeometry(0.06, 0.85, 0.08);
    vTick.translate(0.03, 0.425, z);
    tickGeos.push(vTick);

    const floorTick = new THREE.PlaneGeometry(0.8, 0.09);
    floorTick.rotateX(-Math.PI / 2);
    floorTick.translate(0.4, 0.015, z);
    tickGeos.push(floorTick);
  }
  const ticksMesh = new THREE.Mesh(mergeGeometries(tickGeos, false), yellowTickMat);
  for (const g of tickGeos) g.dispose();
  courtGroup.add(ticksMesh);

  const cuadroNumbers = makeCuadroNumbersBatch(art?.numberColor ?? '#facc15');
  ownedTextures.push(cuadroNumbers.texture);
  courtGroup.add(cuadroNumbers.mesh);
  reflectSkipObjects.push(cuadroNumbers.mesh);

  // Metallic chain-link fence with instanced posts + fused rails
  const fenceX = CONTRACANCHA_MAX_X + 0.15;
  const fenceTex = makeFenceTexture();
  ownedTextures.push(fenceTex);
  const fenceMat = new THREE.MeshBasicMaterial({
    map: fenceTex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fence = new THREE.Mesh(new THREE.PlaneGeometry(COURT_LENGTH + 1.5, 3.4), fenceMat);
  fence.rotation.y = -Math.PI / 2;
  fence.position.set(fenceX, 1.7, COURT_LENGTH / 2 + 0.5);
  fence.userData.skipGtao = true;
  courtGroup.add(fence);
  reflectSkipObjects.push(fence);

  const postMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.34,
    metalness: 0.72,
  });
  const fencePostZs: number[] = [];
  for (let z = 0; z <= COURT_LENGTH + 1; z += 4.3) fencePostZs.push(z);
  const fencePosts = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.055, 0.058, 3.45, 8),
    postMat,
    fencePostZs.length,
  );
  const postDummy = new THREE.Object3D();
  fencePostZs.forEach((z, i) => {
    postDummy.position.set(fenceX, 1.72, z);
    postDummy.updateMatrix();
    fencePosts.setMatrixAt(i, postDummy.matrix);
  });
  fencePosts.instanceMatrix.needsUpdate = true;
  fencePosts.castShadow = true;
  courtGroup.add(fencePosts);

  const railTop = new THREE.BoxGeometry(0.08, 0.08, COURT_LENGTH + 1.6);
  railTop.translate(fenceX, 3.42, COURT_LENGTH / 2 + 0.5);
  const railMid = new THREE.BoxGeometry(0.05, 0.05, COURT_LENGTH + 1.6);
  railMid.translate(fenceX, 1.7, COURT_LENGTH / 2 + 0.5);
  const railsMesh = new THREE.Mesh(mergeGeometries([railTop, railMid], false), postMat);
  railTop.dispose();
  railMid.dispose();
  railsMesh.castShadow = true;
  courtGroup.add(railsMesh);

  // Slatted wooden benches (3 draw calls total instead of 50)
  if (!art) {
    const benchWoodMat = new THREE.MeshStandardMaterial({
      map: woodPBR!.map,
      normalMap: woodPBR!.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: woodPBR!.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });
    const benchLegMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.35,
      metalness: 0.65,
    });
    const benches = buildBatchedBenches(
      [7.5, 15.0, 22.5, 30.0, 36.5],
      CONTRACANCHA_MAX_X - 0.68,
      benchWoodMat,
      benchLegMat,
      contactAoTex,
    );
    courtGroup.add(benches);
    reflectSkipObjects.push(benches);
    perfHiddenExtras.push(benches);
  }

  // Stadium floodlight towers (batched poles/arms/heads/LEDs + volumetric cones)
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.36,
    metalness: 0.72,
  });
  const lampLedMat = new THREE.MeshStandardMaterial({
    color: '#fff9eb',
    emissive: '#ffe9b8',
    emissiveIntensity: 3.4,
    roughness: 0.2,
  });
  const glareMat = new THREE.SpriteMaterial({
    map: glareTex,
    color: '#ffe8b8',
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const towerZs = [5.5, 16.5, 27.5, 37.0];
  const towerPoleGeos: THREE.BufferGeometry[] = [];
  const towerHeadGeos: THREE.BufferGeometry[] = [];
  const towerLedGeos: THREE.BufferGeometry[] = [];

  // Shared volumetric beam geometry + material across all 4 floodlight cones (saves 3 shader compilations!)
  const sharedBeamGeo = new THREE.ConeGeometry(4.1, 13.5, 20, 1, true);
  const sharedBeamMat = createVolumetricBeamMaterial('#ffe8b8', 0.13);
  volumetricMaterials.push(sharedBeamMat);
  floodBeamMaterials.push(sharedBeamMat);

  for (const lz of towerZs) {
    const tx = fenceX + 0.35;
    const pole = new THREE.CylinderGeometry(0.09, 0.16, 11.2, 8);
    pole.translate(tx, 5.6, lz);
    towerPoleGeos.push(pole);

    const crossArm = new THREE.BoxGeometry(0.18, 0.18, 2.2);
    crossArm.translate(tx - 0.1, 11.1, lz);
    towerPoleGeos.push(crossArm);

    for (const headOffsetZ of [-0.62, 0.62]) {
      const head = new THREE.BoxGeometry(0.95, 0.56, 0.92);
      head.rotateZ(0.48);
      head.translate(tx - 0.34, 11.1, lz + headOffsetZ);
      towerHeadGeos.push(head);

      const ledFace = new THREE.PlaneGeometry(0.82, 0.44);
      ledFace.rotateX(0.48);
      ledFace.rotateY(-Math.PI / 2);
      ledFace.translate(tx - 0.62, 10.92, lz + headOffsetZ);
      towerLedGeos.push(ledFace);
    }

    const glare = new THREE.Sprite(glareMat);
    glare.scale.set(4.8, 4.8, 1);
    glare.position.set(tx - 0.72, 10.85, lz);
    glare.userData.skipGtao = true;
    courtGroup.add(glare);
    glareSprites.push(glare);
    reflectSkipObjects.push(glare);

    const beam = new THREE.Mesh(sharedBeamGeo, sharedBeamMat);
    beam.userData.skipGtao = true;
    beam.position.set(tx - 3.9, 6.2, lz);
    beam.rotation.z = -0.52;
    courtGroup.add(beam);
    floodBeamMeshes.push(beam);
    reflectSkipObjects.push(beam);
  }

  const towerPolesMesh = new THREE.Mesh(mergeGeometries(towerPoleGeos, false), postMat);
  towerPolesMesh.castShadow = true;
  courtGroup.add(towerPolesMesh);
  for (const g of towerPoleGeos) g.dispose();

  courtGroup.add(new THREE.Mesh(mergeGeometries(towerHeadGeos, false), lampHeadMat));
  for (const g of towerHeadGeos) g.dispose();

  courtGroup.add(new THREE.Mesh(mergeGeometries(towerLedGeos, false), lampLedMat));
  for (const g of towerLedGeos) g.dispose();

  // Subtle volumetric sun shafts slanting over the right trees (shared geometry & material)
  if (!art) {
    const shaftMat = createVolumetricBeamMaterial('#ffd28e', 0.055);
    volumetricMaterials.push(shaftMat);
    sunShaftMaterials.push(shaftMat);
    const shaftGeo = new THREE.CylinderGeometry(1.1, 4.6, 28, 14, 1, true);
    for (let i = 0; i < 3; i++) {
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.userData.skipGtao = true;
      shaft.position.set(11.5, 9.2, 7.5 + i * 11.0);
      shaft.rotation.z = -0.92;
      shaft.rotation.x = 0.22;
      courtGroup.add(shaft);
      sunShaftMeshes.push(shaft);
      reflectSkipObjects.push(shaft);
    }
  }

  // Instanced park trees + bushes (4 draw calls + 1 SSS shader instead of 105 draw calls + 5 SSS shaders!)
  let foliageMat: THREE.MeshStandardMaterial | null = null;
  let bushMat: THREE.MeshStandardMaterial | null = null;
  if (!art) {
    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkPBR!.map,
      normalMap: barkPBR!.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: barkPBR!.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
    });

    foliageMat = applySubsurfaceScattering(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.84,
        metalness: 0.0,
      }),
      {
        cacheKey: 'foliage_shared',
        color: '#8fd14f',
        sunDir: sunDirection,
        power: 2.8,
        scale: 0.62,
        distortion: 0.42,
        wrap: 0.24,
        ambient: 0.08,
      },
    );

    const treeCoords = [
      { x: 18.2, z: 1.5, s: 1.15 },
      { x: 22.8, z: 5.8, s: 1.32 },
      { x: 22.6, z: 10.6, s: 1.08 },
      { x: 23.4, z: 15.8, s: 1.4 },
      { x: 22.4, z: 20.6, s: 1.2 },
      { x: 23.4, z: 25.0, s: 1.35 },
      { x: 22.8, z: 30.2, s: 1.1 },
      { x: 23.0, z: 35.0, s: 1.32 },
      { x: 21.8, z: 39.2, s: 1.18 },
      { x: 16.4, z: 42.2, s: 1.25 },
      { x: 14.5, z: -3.2, s: 1.2 },
      { x: 22.0, z: -2.0, s: 1.45 },
      { x: 25.8, z: 10.0, s: 1.5 },
      { x: 26.2, z: 19.5, s: 1.45 },
      { x: 25.6, z: 31.5, s: 1.48 },
    ];
    const treesGroup = buildInstancedTrees(treeCoords, trunkMat, foliageMat, contactAoTex);
    courtGroup.add(treesGroup);
    reflectSkipObjects.push(treesGroup);
    perfHiddenExtras.push(treesGroup);

    bushMat = applySubsurfaceScattering(
      new THREE.MeshStandardMaterial({
        color: '#3c6e34',
        roughness: 0.88,
        metalness: 0.0,
      }),
      {
        cacheKey: 'bush',
        color: '#82c846',
        sunDir: sunDirection,
        power: 2.5,
        scale: 0.45,
        distortion: 0.35,
        wrap: 0.22,
        ambient: 0.08,
      },
    );
    const bushPositions: Array<{ bz: number; s: number }> = [];
    for (let i = 0; i < 9; i++) {
      const bz = 1.5 + i * 4.8;
      if (bz > 3.2 && bz < 38.8) continue;
      bushPositions.push({ bz, s: 1.15 + (i % 2) * 0.32 });
    }
    if (bushPositions.length > 0) {
      const bushes = new THREE.InstancedMesh(
        new THREE.DodecahedronGeometry(1.0, 1),
        bushMat,
        bushPositions.length,
      );
      const bd = new THREE.Object3D();
      bushPositions.forEach((b, i) => {
        bd.position.set(16.6, 0.72, b.bz);
        bd.scale.set(1.2 * b.s, 0.82 * b.s, 1.75 * b.s);
        bd.updateMatrix();
        bushes.setMatrixAt(i, bd.matrix);
      });
      bushes.instanceMatrix.needsUpdate = true;
      bushes.castShadow = true;
      bushes.receiveShadow = false;
      courtGroup.add(bushes);
      reflectSkipObjects.push(bushes);
      perfHiddenExtras.push(bushes);
    }
  }

  if (decor) {
    courtGroup.add(decor.group);
    reflectSkipObjects.push(decor.group);
  }
  courtGroup.add(crowd.group);
  reflectSkipObjects.push(crowd.group);
  scene.add(courtGroup);

  const syncPerformanceMaterials = () => {
    const isPerf = activeQuality === 'performance';
    for (const entry of pbrSimplifiable) {
      const targetNormal = isPerf ? null : entry.normalMap;
      const targetRoughMap = isPerf ? null : entry.roughnessMap;
      const targetAoMap = isPerf ? null : entry.aoMap;
      const changed =
        entry.mat.normalMap !== targetNormal ||
        entry.mat.roughnessMap !== targetRoughMap ||
        entry.mat.aoMap !== targetAoMap;
      if (changed) {
        entry.mat.normalMap = targetNormal;
        entry.mat.roughnessMap = targetRoughMap;
        entry.mat.aoMap = targetAoMap;
        entry.mat.needsUpdate = true;
      }
      if (isPerf) {
        entry.mat.roughness =
          entry.mat === floorMat && activeLightingPreset === 'rain' ? 0.52 : entry.perfRoughness;
      } else if (changed && entry.mat !== floorMat && entry.mat !== grassMat) {
        entry.mat.roughness = entry.normalRoughness;
      }
    }
  };

  const syncVolumetricsVisibility = () => {
    const showFlood =
      volumetricsEnabled && activeLightingPreset !== 'morning' && activeLightingPreset !== 'snow';
    const showShafts =
      volumetricsEnabled &&
      (activeLightingPreset === 'morning' || activeLightingPreset === 'golden');
    for (const s of glareSprites) s.visible = showFlood;
    for (const b of floodBeamMeshes) b.visible = showFlood;
    for (const sh of sunShaftMeshes) sh.visible = showShafts;
  };

  const baseGrassColor = new THREE.Color(art ? art.groundColor : '#ffffff');
  const baseGrassRoughness = art ? 0.96 : 1.0;
  const baseCurbColor = new THREE.Color(art?.curbColor ?? '#9ca3af');
  const snowGroundTint = new THREE.Color('#dceeff');

  const applyLightingPreset = (preset: LightingPreset, lightDir: THREE.Vector3) => {
    activeLightingPreset = preset;

    // Reset weather-reactive material properties before applying preset specifics
    floorMat.color.set('#ffffff');
    floorMat.roughness = 1.0;
    floorMat.metalness = 0.05;
    grassMat.color.copy(baseGrassColor);
    grassMat.emissive.set('#000000');
    grassMat.emissiveIntensity = 0;
    grassMat.roughness = baseGrassRoughness;
    concreteMat.color.copy(baseCurbColor);
    concreteMat.roughness = 0.86;
    if (foliageMat) {
      foliageMat.color.set('#ffffff');
      foliageMat.emissive.set('#000000');
      foliageMat.emissiveIntensity = 0;
    }
    if (bushMat) {
      bushMat.color.set('#3c6e34');
      bushMat.emissive.set('#000000');
      bushMat.emissiveIntensity = 0;
    }

    if (preset === 'morning') {
      lampLedMat.color.set('#dce6f0');
      lampLedMat.emissive.set('#94a3b8');
      lampLedMat.emissiveIntensity = 0.08;

      glareMat.opacity = 0;

      for (const bm of floodBeamMaterials) {
        bm.uniforms.uOpacity.value = 0;
      }
      for (const sm of sunShaftMaterials) {
        sm.uniforms.uColor.value.set('#eef7ff');
        sm.uniforms.uOpacity.value = 0.036;
      }
      for (const sh of sunShaftMeshes) {
        sh.rotation.z = -0.52;
        sh.rotation.x = 0.14;
      }

      reflMat.uniforms.uReflectStrength.value = 0.80;
      reflMat.uniforms.uTint.value.set('#d8ecff');
      fenceMat.color.set('#ffffff');
      backWallOuterMat.color.set('#e2e8f0');

      if (foliageMat) {
        updateSubsurfaceScattering(foliageMat, {
          sunDir: lightDir,
          color: '#a3e65c',
          scale: 0.72,
          wrap: 0.28,
          ambient: 0.1,
        });
      }
      if (bushMat) {
        updateSubsurfaceScattering(bushMat, {
          sunDir: lightDir,
          color: '#93d950',
          scale: 0.54,
          wrap: 0.26,
          ambient: 0.1,
        });
      }
    } else if (preset === 'night') {
      lampLedMat.color.set('#ffffff');
      lampLedMat.emissive.set('#e8f4ff');
      lampLedMat.emissiveIntensity = 6.2;

      glareMat.color.set('#dceeff');
      glareMat.opacity = 0.94;
      for (const s of glareSprites) s.scale.set(6.4, 6.4, 1);

      for (const bm of floodBeamMaterials) {
        bm.uniforms.uColor.value.set('#d6ebff');
        bm.uniforms.uOpacity.value = 0.24;
      }
      for (const sm of sunShaftMaterials) {
        sm.uniforms.uOpacity.value = 0;
      }

      reflMat.uniforms.uReflectStrength.value = 1.06;
      reflMat.uniforms.uTint.value.set('#9bc2f2');
      fenceMat.color.set('#6f88a8');
      backWallOuterMat.color.set('#94a3b8');

      if (foliageMat) {
        updateSubsurfaceScattering(foliageMat, {
          sunDir: lightDir,
          color: '#2b5246',
          scale: 0.14,
          wrap: 0.08,
          ambient: 0.04,
        });
      }
      if (bushMat) {
        updateSubsurfaceScattering(bushMat, {
          sunDir: lightDir,
          color: '#274c3f',
          scale: 0.12,
          wrap: 0.08,
          ambient: 0.04,
        });
      }
    } else if (preset === 'rain') {
      lampLedMat.color.set('#eef6ff');
      lampLedMat.emissive.set('#d6ecff');
      lampLedMat.emissiveIntensity = 4.8;

      glareMat.color.set('#cfe6ff');
      glareMat.opacity = 0.74;
      for (const s of glareSprites) s.scale.set(5.4, 5.4, 1);

      for (const bm of floodBeamMaterials) {
        bm.uniforms.uColor.value.set('#c6dff7');
        bm.uniforms.uOpacity.value = 0.19;
      }
      for (const sm of sunShaftMaterials) {
        sm.uniforms.uOpacity.value = 0;
      }

      // Piso mojado con reflejo especular intenso y concreto húmedo
      floorMat.color.set('#d6e2ee');
      floorMat.roughness = 0.52;
      floorMat.metalness = 0.16;
      grassMat.roughness = 0.58;
      concreteMat.color.copy(baseCurbColor).multiplyScalar(0.76);
      concreteMat.roughness = 0.48;

      reflMat.uniforms.uReflectStrength.value = 1.52;
      reflMat.uniforms.uTint.value.set('#b2cde8');
      fenceMat.color.set('#96adc7');
      backWallOuterMat.color.set('#cbd5e1');

      if (foliageMat) {
        updateSubsurfaceScattering(foliageMat, {
          sunDir: lightDir,
          color: '#3b7352',
          scale: 0.24,
          wrap: 0.14,
          ambient: 0.06,
        });
      }
      if (bushMat) {
        updateSubsurfaceScattering(bushMat, {
          sunDir: lightDir,
          color: '#326347',
          scale: 0.20,
          wrap: 0.14,
          ambient: 0.06,
        });
      }
    } else if (preset === 'snow') {
      lampLedMat.color.set('#e2eef8');
      lampLedMat.emissive.set('#bcd6ee');
      lampLedMat.emissiveIntensity = 0.65;

      glareMat.opacity = 0;

      for (const bm of floodBeamMaterials) {
        bm.uniforms.uOpacity.value = 0;
      }
      for (const sm of sunShaftMaterials) {
        sm.uniforms.uOpacity.value = 0;
      }

      // Escarcha invernal y suelo exterior nevado manteniendo la cancha 100 % legible
      floorMat.color.set('#f4f9ff');
      floorMat.roughness = 0.90;
      floorMat.metalness = 0.07;
      if (art) {
        grassMat.color.copy(baseGrassColor).lerp(snowGroundTint, 0.46);
        grassMat.emissive.set('#8ab6dc');
        grassMat.emissiveIntensity = 0.14;
      } else {
        grassMat.color.set('#e6f2fc');
        grassMat.emissive.set('#9dc4e4');
        grassMat.emissiveIntensity = 0.44;
      }
      grassMat.roughness = 0.84;
      concreteMat.color.set('#dbeafe');
      concreteMat.roughness = 0.78;

      reflMat.uniforms.uReflectStrength.value = 0.88;
      reflMat.uniforms.uTint.value.set('#dceeff');
      fenceMat.color.set('#e6f2ff');
      backWallOuterMat.color.set('#e8f1fa');

      if (foliageMat) {
        foliageMat.color.set('#d8ecff');
        foliageMat.emissive.set('#8ab6db');
        foliageMat.emissiveIntensity = 0.26;
        updateSubsurfaceScattering(foliageMat, {
          sunDir: lightDir,
          color: '#b8ddf5',
          scale: 0.36,
          wrap: 0.24,
          ambient: 0.14,
        });
      }
      if (bushMat) {
        bushMat.color.set('#b8d6ea');
        bushMat.emissive.set('#7fa8cc');
        bushMat.emissiveIntensity = 0.22;
        updateSubsurfaceScattering(bushMat, {
          sunDir: lightDir,
          color: '#b2d6f0',
          scale: 0.30,
          wrap: 0.22,
          ambient: 0.12,
        });
      }
    } else {
      // golden hour
      lampLedMat.color.set('#fff9eb');
      lampLedMat.emissive.set('#ffe9b8');
      lampLedMat.emissiveIntensity = 3.4;

      glareMat.color.set('#ffe8b8');
      glareMat.opacity = 0.78;
      for (const s of glareSprites) s.scale.set(4.8, 4.8, 1);

      for (const bm of floodBeamMaterials) {
        bm.uniforms.uColor.value.set('#ffe8b8');
        bm.uniforms.uOpacity.value = 0.13;
      }
      for (const sm of sunShaftMaterials) {
        sm.uniforms.uColor.value.set('#ffd28e');
        sm.uniforms.uOpacity.value = 0.055;
      }
      for (const sh of sunShaftMeshes) {
        sh.rotation.z = -0.92;
        sh.rotation.x = 0.22;
      }

      reflMat.uniforms.uReflectStrength.value = 0.92;
      reflMat.uniforms.uTint.value.set('#c8dff8');
      fenceMat.color.set('#ffffff');
      backWallOuterMat.color.set('#fde6c4');

      if (foliageMat) {
        updateSubsurfaceScattering(foliageMat, {
          sunDir: lightDir,
          color: '#8fd14f',
          scale: 0.62,
          wrap: 0.24,
          ambient: 0.08,
        });
      }
      if (bushMat) {
        updateSubsurfaceScattering(bushMat, {
          sunDir: lightDir,
          color: '#82c846',
          scale: 0.45,
          wrap: 0.22,
          ambient: 0.08,
        });
      }
    }

    if (art) {
      const k = art.neonK[preset];
      for (const gm of glowMats) {
        gm.emissiveIntensity = k * ((gm.userData.glowScale as number | undefined) ?? 1);
      }
      for (const l of lineMats) {
        if (l.neon) l.mat.color.copy(l.base).multiplyScalar(k);
      }
      fenceMat.color.multiply(new THREE.Color(art.fenceTint));
      if (art.floodColor && preset !== 'morning' && preset !== 'snow') {
        lampLedMat.emissive.set(art.floodColor);
        glareMat.color.set(art.floodColor);
        for (const bm of floodBeamMaterials) bm.uniforms.uColor.value.set(art.floodColor);
      }
      decor?.setPreset(preset);
    }
    crowd.setPreset(preset);

    syncVolumetricsVisibility();
    syncPerformanceMaterials();
  };

  return {
    frontisServeZoneMesh,
    leftWall,
    setReflectionsEnabled(enabled: boolean) {
      reflector.visible = enabled;
    },
    setVolumetricsEnabled(enabled: boolean) {
      volumetricsEnabled = enabled;
      syncVolumetricsVisibility();
    },
    setQuality(quality: GraphicsQuality, gpuTier: GpuTier = 'unknown') {
      activeQuality = quality;
      activeGpuTier = gpuTier;
      const isPerf = quality === 'performance';
      reflector.visible = quality !== 'medium' && !isPerf;
      if (reflector.visible) {
        const targetRes = quality === 'ultra' && gpuTier === 'dedicated' ? 1024 : 512;
        const rt = reflector.getRenderTarget?.();
        if (rt && (rt.width !== targetRes || rt.height !== targetRes)) {
          rt.setSize(targetRes, targetRes);
        }
      }
      volumetricsEnabled = quality !== 'medium' && !isPerf;
      for (const obj of perfHiddenExtras) {
        obj.visible = !isPerf;
      }
      decor?.setPerformanceMode(isPerf);
      crowd.setQuality(quality);
      const targetAniso = getMaxTextureAnisotropy();
      for (const t of ownedTextures) {
        if (t.anisotropy !== targetAniso) {
          t.anisotropy = targetAniso;
          t.needsUpdate = true;
        }
      }
      if (art) {
        for (const t of art.textures) {
          if (t.anisotropy !== targetAniso) {
            t.anisotropy = targetAniso;
            t.needsUpdate = true;
          }
        }
      }
      syncVolumetricsVisibility();
      syncPerformanceMaterials();
    },
    setLightingPreset: applyLightingPreset,
    setRearWallCameraZ(cameraZ: number) {
      const t = THREE.MathUtils.clamp((cameraZ - (COURT_LENGTH + 0.05)) / 1.35, 0, 1);
      const fade = t * t * (3 - 2 * t);
      const visible = fade > 0.01;
      backWallOuter.visible = visible;
      backWallOuterBorder.visible = visible;
      if (visible) {
        backWallOuterMat.opacity = BACK_WALL_OUTER_OPACITY * fade;
        backWallOuterBorderMat.opacity = BACK_WALL_BORDER_OPACITY * fade;
      }
    },
    triggerCrowdReaction(kind: CrowdReactionKind, intensity?: number, originZ?: number) {
      crowd.triggerReaction(kind, intensity, originZ);
    },
    setCrowdBallFocus(x: number, y: number, z: number, rallyCount: number) {
      crowd.setBallFocus(x, y, z, rallyCount);
    },
    update(dt: number, elapsedTime: number) {
      decor?.update(dt, elapsedTime);
      crowd.update(dt, elapsedTime);
      if (volumetricsEnabled) {
        for (const mat of volumetricMaterials) {
          mat.uniforms.uTime.value = elapsedTime;
        }
      }
    },
    dispose() {
      scene.remove(courtGroup);
      reflector.getRenderTarget?.().dispose();
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      courtGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const m = obj.material;
          if (Array.isArray(m)) {
            m.forEach((mm) => {
              if (!disposedMats.has(mm)) {
                disposedMats.add(mm);
                mm.dispose();
              }
            });
          } else if (m && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      });
      for (const t of ownedTextures) t.dispose();
      art?.textures.forEach((t) => t.dispose());
      decor?.dispose();
      crowd.dispose();
    },
  };
}
