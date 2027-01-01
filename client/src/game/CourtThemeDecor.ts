import { COURT_LENGTH, COURT_WIDTH, CONTRACANCHA_MAX_X } from '@frontenis/shared';
import * as THREE from 'three';
import type { LightingPreset } from '../lib/storage';
import type { ThemedCourt } from './CourtThemeArt';
import { addScenery } from './CourtThemeScenery';
import { getMaxTextureAnisotropy } from './ProceduralTextures';

/**
 * Decoración 3D de las canchas temáticas: neón, llamas animadas, barriles,
 * ecualizador, sacos de arena, cajas tácticas, redes de camuflaje…
 */
export interface ThemeDecor {
  group: THREE.Group;
  update(dt: number, elapsed: number): void;
  setPreset(preset: LightingPreset): void;
  setPerformanceMode(perf: boolean): void;
  dispose(): void;
}

interface NeonEntry {
  mat: THREE.MeshBasicMaterial;
  base: THREE.Color;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = getMaxTextureAnisotropy();
  return tex;
}

export function createThemeDecor(
  theme: ThemedCourt,
  neonK: Record<LightingPreset, number>,
): ThemeDecor {
  const group = new THREE.Group();
  const neon: NeonEntry[] = [];
  const ownTextures: THREE.Texture[] = [];
  const animators: Array<(dt: number, t: number) => void> = [];
  const presetHooks: Array<(preset: LightingPreset) => void> = [];
  const perfHidden: THREE.Object3D[] = [];
  let perfMode = false;

  const neonBar = (
    w: number,
    h: number,
    d: number,
    color: string,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mat = new THREE.MeshBasicMaterial({ color });
    neon.push({ mat, base: new THREE.Color(color) });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.userData.skipGtao = true;
    group.add(mesh);
    return mesh;
  };

  // ───────────── Pelotari: neón naranja + llamas animadas ─────────────
  if (theme === 'pelotari') {
    const O = '#ff6a00';
    neonBar(0.1, 10, 0.1, O, 0.07, 5, 0.1); // arista vertical esquina
    neonBar(0.08, 0.14, COURT_LENGTH, O, 0.06, 9.75, COURT_LENGTH / 2); // borde superior pared izq.
    neonBar(0.07, 0.1, COURT_LENGTH, O, 0.05, 0.08, COURT_LENGTH / 2); // borde inferior pared izq.
    neonBar(COURT_WIDTH, 0.12, 0.08, O, COURT_WIDTH / 2, 9.75, 0.09); // borde superior frontis

    const fc = document.createElement('canvas');
    fc.width = 128;
    fc.height = 256;
    const fx = fc.getContext('2d')!;
    const g = fx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,200,60,0)');
    g.addColorStop(0.25, 'rgba(255,170,40,0.95)');
    g.addColorStop(0.7, 'rgba(255,90,10,0.95)');
    g.addColorStop(1, 'rgba(200,30,0,0.9)');
    fx.fillStyle = g;
    fx.beginPath();
    fx.moveTo(64, 6);
    fx.bezierCurveTo(78, 60, 124, 90, 110, 170);
    fx.bezierCurveTo(104, 224, 80, 252, 64, 252);
    fx.bezierCurveTo(46, 252, 20, 226, 18, 172);
    fx.bezierCurveTo(16, 120, 52, 84, 56, 40);
    fx.bezierCurveTo(58, 26, 62, 14, 64, 6);
    fx.closePath();
    fx.fill();
    const ig = fx.createLinearGradient(0, 90, 0, 252);
    ig.addColorStop(0, 'rgba(255,250,200,0)');
    ig.addColorStop(1, 'rgba(255,240,160,0.95)');
    fx.fillStyle = ig;
    fx.beginPath();
    fx.moveTo(64, 110);
    fx.bezierCurveTo(88, 150, 96, 190, 84, 226);
    fx.bezierCurveTo(78, 244, 50, 244, 44, 226);
    fx.bezierCurveTo(34, 190, 46, 150, 64, 110);
    fx.fill();
    const flameTex = canvasTexture(fc);
    ownTextures.push(flameTex);

    const flameMat = new THREE.SpriteMaterial({
      map: flameTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.85,
    });
    const flames: Array<{ s: THREE.Sprite; w: number; h: number; ph: number }> = [];
    const addFlame = (x: number, z: number, w: number, h: number, ph: number) => {
      const s = new THREE.Sprite(flameMat);
      s.center.set(0.5, 0);
      s.position.set(x, 0.02, z);
      s.scale.set(w, h, 1);
      s.userData.skipGtao = true;
      group.add(s);
      flames.push({ s, w, h, ph });
      perfHidden.push(s);
    };
    const r = rng(17);
    for (let z = 1.2; z < COURT_LENGTH; z += 2.4) {
      addFlame(CONTRACANCHA_MAX_X - 0.15, z, 0.9 + r() * 0.5, 1.1 + r() * 0.9, r() * 6);
    }
    for (let c = 0; c < 11; c++) {
      addFlame(0.55, 3.5 * c + 1.75, 0.65 + r() * 0.3, 0.85 + r() * 0.5, r() * 6);
    }
    animators.push((_dt, t) => {
      for (const f of flames) {
        f.s.scale.set(
          f.w * (1 + 0.1 * Math.sin(t * 7.3 + f.ph)),
          f.h * (1 + 0.2 * Math.sin(t * 9.1 + f.ph * 1.7)),
          1,
        );
      }
    });
    presetHooks.push((p) => {
      flameMat.opacity =
        p === 'morning'
          ? 0.55
          : p === 'golden'
            ? 0.8
            : p === 'rain'
              ? 0.88
              : p === 'snow'
                ? 0.78
                : 0.95;
    });
  }

  // ───────────── Alba: barriles, neumáticos, bolardos y barreras ─────────────
  if (theme === 'alba') {
    const redMat = new THREE.MeshStandardMaterial({ color: '#9a3b26', roughness: 0.6, metalness: 0.5 });
    const blueMat = new THREE.MeshStandardMaterial({ color: '#2d4a6b', roughness: 0.6, metalness: 0.5 });
    const ringMat = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.5, metalness: 0.7 });
    const addBarrel = (x: number, z: number, mat: THREE.MeshStandardMaterial) => {
      const b = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16), mat);
      body.position.y = 0.45;
      body.castShadow = true;
      body.receiveShadow = true;
      b.add(body);
      for (const y of [0.22, 0.68]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.022, 6, 20), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y;
        b.add(ring);
      }
      b.position.set(x, 0, z);
      group.add(b);
    };
    addBarrel(13.7, 2.6, redMat);
    addBarrel(13.0, 3.4, blueMat);
    addBarrel(13.9, 4.1, redMat);
    addBarrel(13.6, 33.8, blueMat);
    addBarrel(13.1, 34.7, redMat);

    const tireMat = new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.95, metalness: 0.0 });
    for (let i = 0; i < 4; i++) {
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.14, 10, 22), tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.rotation.z = i * 0.4;
      tire.position.set(13.8 + (i % 2) * 0.03, 0.14 + i * 0.27, 38.0);
      tire.castShadow = true;
      group.add(tire);
    }

    const bollardMat = new THREE.MeshStandardMaterial({ color: '#e5b800', roughness: 0.55, metalness: 0.2 });
    const bandMat = new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.6 });
    for (const z of [9, 17, 25, 31]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 12), bollardMat);
      post.position.set(14.1, 0.48, z);
      post.castShadow = true;
      group.add(post);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 12), bandMat);
      band.position.set(14.1, 0.66, z);
      group.add(band);
    }

    const barrierMat = new THREE.MeshStandardMaterial({ color: '#8c8c88', roughness: 0.92, metalness: 0.02 });
    for (const z of [14, 22]) {
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 2.4), barrierMat);
      barrier.position.set(13.7, 0.4, z);
      barrier.castShadow = true;
      barrier.receiveShadow = true;
      group.add(barrier);
    }
  }

  // ───────────── Kai: neón synthwave + ecualizador animado ─────────────
  if (theme === 'kai') {
    const C = '#22d3ee';
    const M = '#ec4899';
    neonBar(0.1, 10, 0.1, M, 0.07, 5, 0.1);
    neonBar(0.08, 0.14, COURT_LENGTH, C, 0.06, 9.75, COURT_LENGTH / 2);
    neonBar(0.07, 0.1, COURT_LENGTH, M, 0.05, 0.08, COURT_LENGTH / 2);
    neonBar(COURT_WIDTH, 0.12, 0.08, C, COURT_WIDTH / 2, 9.75, 0.09);

    const bars: Array<{ x: number; z: number; w: number; d: number }> = [];
    for (let i = 0; i < 18; i++) bars.push({ x: 0.45 + i * 0.54, z: -0.3, w: 0.4, d: 0.36 });
    for (let i = 0; i < 40; i++) bars.push({ x: -0.28, z: 0.9 + i * 0.97, w: 0.36, d: 0.62 });
    const eqMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const eq = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), eqMat, bars.length);
    eq.frustumCulled = false;
    eq.userData.skipGtao = true;
    const cyan = new THREE.Color('#22d3ee');
    const magenta = new THREE.Color('#ec4899');
    const baseColors = bars.map((_, i) => cyan.clone().lerp(magenta, (i % 18) / 17));
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let k = neonK.golden;
    const paintColors = () => {
      baseColors.forEach((c, i) => eq.setColorAt(i, col.copy(c).multiplyScalar(k)));
      if (eq.instanceColor) eq.instanceColor.needsUpdate = true;
    };
    paintColors();
    animators.push((_dt, t) => {
      bars.forEach((b, i) => {
        const wave = Math.abs(Math.sin(t * 3.1 + i * 0.8) * Math.cos(t * 1.7 + i * 0.31));
        const h = 0.3 + 1.9 * Math.pow(wave, 0.8);
        dummy.position.set(b.x, 10.22 + h / 2, b.z);
        dummy.scale.set(b.w, h, b.d);
        dummy.updateMatrix();
        eq.setMatrixAt(i, dummy.matrix);
      });
      eq.instanceMatrix.needsUpdate = true;
    });
    presetHooks.push((p) => {
      k = neonK[p];
      paintColors();
    });
    group.add(eq);
  }

  // ───────────── Bruno: sacos de arena, cajas y redes de camuflaje ─────────────
  if (theme === 'bruno') {
    const r = rng(2024);
    const bagGeo = new THREE.CapsuleGeometry(0.17, 0.62, 4, 8);
    bagGeo.rotateZ(Math.PI / 2); // eje largo sobre X
    const bagMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0 });
    type Bag = { x: number; y: number; z: number; ry: number };
    const bags: Bag[] = [];
    const capY = 10.22;
    for (let layer = 0; layer < 2; layer++) {
      const off = layer * 0.39;
      for (let z = 0.4 + off; z < COURT_LENGTH + 0.4; z += 0.78) {
        bags.push({ x: -0.28, y: capY + 0.14 + layer * 0.26, z, ry: Math.PI / 2 + (r() - 0.5) * 0.12 });
      }
      for (let x = 0.4 + off; x < COURT_WIDTH + 0.2; x += 0.78) {
        bags.push({ x, y: capY + 0.14 + layer * 0.26, z: -0.28, ry: (r() - 0.5) * 0.12 });
      }
    }
    for (const sz of [2.4, 37.6]) {
      for (let row = 0; row < 3; row++) {
        const n = 4 - row;
        for (let i = 0; i < n; i++) {
          bags.push({
            x: 13.95 + (r() - 0.5) * 0.06,
            y: 0.14 + row * 0.27,
            z: sz + (i - (n - 1) / 2) * 0.78,
            ry: Math.PI / 2 + (r() - 0.5) * 0.1,
          });
        }
      }
    }
    const bagMesh = new THREE.InstancedMesh(bagGeo, bagMat, bags.length);
    bagMesh.castShadow = true;
    bagMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    bags.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.ry, 0);
      dummy.scale.set(1, 0.82, 1.15);
      dummy.updateMatrix();
      bagMesh.setMatrixAt(i, dummy.matrix);
      tint.set('#b9a77a').offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.12);
      bagMesh.setColorAt(i, tint);
    });
    group.add(bagMesh);

    // Cajas de munición tácticas
    const cc = document.createElement('canvas');
    cc.width = 128;
    cc.height = 128;
    const cx = cc.getContext('2d')!;
    cx.fillStyle = '#5f6b3a';
    cx.fillRect(0, 0, 128, 128);
    cx.strokeStyle = '#3b4424';
    cx.lineWidth = 6;
    cx.strokeRect(3, 3, 122, 122);
    cx.lineWidth = 3;
    for (let y = 32; y < 128; y += 32) {
      cx.beginPath();
      cx.moveTo(0, y);
      cx.lineTo(128, y);
      cx.stroke();
    }
    cx.fillStyle = '#e2cf72';
    cx.font = '800 26px "Courier New", monospace';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText('AMMO', 64, 64);
    const crateTex = canvasTexture(cc);
    ownTextures.push(crateTex);
    const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.9, metalness: 0.05 });
    const crates: Array<[number, number, number, number, number]> = [
      [13.5, 5.2, 0.3, 1.0, 0],
      [13.6, 5.3, 0.55, 0.8, 0.7],
      [13.7, 12.5, -0.2, 1.0, 0],
      [13.4, 29.5, 0.15, 1.1, 0],
      [13.9, 30.8, 0.5, 0.9, 0],
      [13.6, 35.0, -0.35, 1.0, 0],
    ];
    for (const [x, z, ry, s, yOff] of crates) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.0 * s, 0.7 * s, 0.75 * s), crateMat);
      crate.position.set(x, 0.35 * s + yOff * 0.7, z);
      crate.rotation.y = ry;
      crate.castShadow = true;
      crate.receiveShadow = true;
      group.add(crate);
    }

    // Redes de camuflaje sobre el frontis y la pared izquierda
    const nc = document.createElement('canvas');
    nc.width = 1024;
    nc.height = 192;
    const nx = nc.getContext('2d')!;
    const nr = rng(88);
    const leafPal = ['#4a5c2f', '#3a4a24', '#6f7340', '#7b6a47', '#2d3820'];
    for (let i = 0; i < 520; i++) {
      const lx = nr() * 1024;
      const ly = nr() * 150 + 10;
      const s = 10 + nr() * 26;
      nx.fillStyle = leafPal[Math.floor(nr() * leafPal.length)];
      nx.beginPath();
      nx.moveTo(lx, ly - s);
      nx.lineTo(lx + s * 0.8, ly);
      nx.lineTo(lx, ly + s * 1.2);
      nx.lineTo(lx - s * 0.8, ly + s * 0.1);
      nx.closePath();
      nx.fill();
    }
    for (let x = 0; x < 1024; x += 18) {
      const len = 20 + nr() * 40;
      nx.fillStyle = leafPal[Math.floor(nr() * 3)];
      nx.beginPath();
      nx.moveTo(x - 10, 150);
      nx.lineTo(x + 10, 150);
      nx.lineTo(x, 150 + len);
      nx.closePath();
      nx.fill();
    }
    const netTex = canvasTexture(nc);
    ownTextures.push(netTex);
    const netMat = new THREE.MeshStandardMaterial({
      map: netTex,
      transparent: true,
      alphaTest: 0.4,
      roughness: 1,
      side: THREE.DoubleSide,
    });
    const netFront = new THREE.Mesh(new THREE.PlaneGeometry(COURT_WIDTH + 1, 2.4), netMat);
    netFront.position.set(COURT_WIDTH / 2, 11.0, -0.85);
    netFront.rotation.x = -1.0;
    group.add(netFront);
    const netSideGroup = new THREE.Group();
    netSideGroup.position.set(-0.85, 11.0, COURT_LENGTH / 2);
    netSideGroup.rotation.y = Math.PI / 2;
    const netSide = new THREE.Mesh(new THREE.PlaneGeometry(COURT_LENGTH + 1, 2.4), netMat);
    netSide.rotation.x = -1.0;
    netSideGroup.add(netSide);
    group.add(netSideGroup);
  }

  // Entorno exterior (edificios, torres, árboles, rocas, etc.)
  const scenery = new THREE.Group();
  group.add(scenery);
  perfHidden.push(scenery);
  addScenery(theme, {
    group: scenery,
    reg: (mat) => neon.push({ mat, base: mat.color.clone() }),
    animators,
    textures: ownTextures,
  });

  return {
    group,
    update(dt, elapsed) {
      if (perfMode) return;
      for (const a of animators) a(dt, elapsed);
    },
    setPreset(preset) {
      const k = neonK[preset];
      for (const n of neon) n.mat.color.copy(n.base).multiplyScalar(k);
      for (const h of presetHooks) h(preset);
    },
    setPerformanceMode(perf) {
      perfMode = perf;
      for (const obj of perfHidden) {
        obj.visible = !perf;
      }
    },
    dispose() {
      for (const t of ownTextures) t.dispose();
    },
  };
}
