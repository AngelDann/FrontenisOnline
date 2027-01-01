import * as THREE from 'three';
import type { ThemedCourt } from './CourtThemeArt';
import { getMaxTextureAnisotropy } from './ProceduralTextures';

/**
 * Entorno que rodea cada cancha temática (fuera de la reja y detrás de las paredes)
 * para que el escenario no se vea vacío. Todo procedural e instanciado cuando es posible.
 */
export interface SceneryCtx {
  group: THREE.Group;
  /** Registra un material de neón para que escale con el momento del día */
  reg: (mat: THREE.MeshBasicMaterial) => void;
  animators: Array<(dt: number, t: number) => void>;
  textures: THREE.Texture[];
}

interface Item {
  x: number;
  y: number;
  z: number;
  sx?: number;
  sy?: number;
  sz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  color?: string;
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

function tex(canvas: HTMLCanvasElement, ctx: SceneryCtx): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = getMaxTextureAnisotropy();
  ctx.textures.push(t);
  return t;
}

function instanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: Item[],
  castShadow = false,
): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const d = new THREE.Object3D();
  const c = new THREE.Color();
  items.forEach((it, i) => {
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0);
    d.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
    if (it.color) m.setColorAt(i, c.set(it.color));
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.frustumCulled = false;
  m.castShadow = castShadow;
  return m;
}

function glowTexture(ctx: SceneryCtx, rgb: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.3, `rgba(${rgb},0.4)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return tex(c, ctx);
}

function flameTexture(ctx: SceneryCtx): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const f = c.getContext('2d')!;
  const g = f.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,200,60,0)');
  g.addColorStop(0.25, 'rgba(255,170,40,0.95)');
  g.addColorStop(0.7, 'rgba(255,90,10,0.95)');
  g.addColorStop(1, 'rgba(200,30,0,0.9)');
  f.fillStyle = g;
  f.beginPath();
  f.moveTo(64, 6);
  f.bezierCurveTo(78, 60, 124, 90, 110, 170);
  f.bezierCurveTo(104, 224, 80, 252, 64, 252);
  f.bezierCurveTo(46, 252, 20, 226, 18, 172);
  f.bezierCurveTo(16, 120, 52, 84, 56, 40);
  f.bezierCurveTo(58, 26, 62, 14, 64, 6);
  f.fill();
  return tex(c, ctx);
}

function neonMat(ctx: SceneryCtx, color: string, extra?: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, ...extra });
  ctx.reg(m);
  return m;
}

function std(color: string, rough = 0.9, metal = 0.05, flat = false): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: flat });
}

// ───────────────────────────── PELOTARI ─────────────────────────────
function sceneryPelotari(ctx: SceneryCtx): void {
  const r = rng(311);
  const g = ctx.group;

  // Rocas volcánicas oscuras
  const rocks: Item[] = [];
  const tones = ['#2a201b', '#1e1815', '#33261f'];
  for (let i = 0; i < 64; i++) {
    const behind = i >= 46;
    const x = behind ? -8 + r() * 32 : 17.5 + r() * 28;
    const z = behind ? -22 + r() * 16 : -14 + r() * 68;
    const s = 0.6 + r() * 2.3;
    rocks.push({
      x,
      y: s * 0.35,
      z,
      sx: s * (0.8 + r() * 0.7),
      sy: s * (0.6 + r() * 0.9),
      sz: s * (0.8 + r() * 0.7),
      ry: r() * 6.28,
      rx: r() * 0.3,
      color: tones[i % 3],
    });
  }
  g.add(instanced(new THREE.DodecahedronGeometry(1, 0), std('#ffffff', 0.92, 0.05, true), rocks, true));

  // Cristales de brasa incandescentes
  const embers: Item[] = [];
  for (let i = 0; i < 34; i++) {
    const h = 0.9 + r() * 2.8;
    embers.push({
      x: 17 + r() * 26,
      y: h / 2,
      z: -10 + r() * 62,
      sx: 0.35 + r() * 0.35,
      sy: h,
      sz: 0.35 + r() * 0.35,
      rz: (r() - 0.5) * 0.4,
      ry: r() * 3,
    });
  }
  g.add(instanced(new THREE.ConeGeometry(0.5, 1, 5), neonMat(ctx, '#ff6a00'), embers));

  // Pilones de neón naranja (altos: se ven por encima de las paredes)
  const pylonPos: Array<[number, number, number]> = [
    [22.5, 4, 10],
    [22.5, 21, 12],
    [22.5, 37, 10],
    [27, -4, 15],
    [27, 12, 13],
    [27, 29, 16],
    [27, 45, 12],
    [36, 6, 18],
    [36, 25, 14],
    [36, 42, 17],
    [3, -10, 17],
    [10, -10, 21],
    [17, -12, 15],
    [-5, -10, 14],
    [-11, 8, 18],
    [-11, 30, 16],
  ];
  const bodies: Item[] = [];
  const stripes: Item[] = [];
  const caps: Item[] = [];
  for (const [x, z, h] of pylonPos) {
    bodies.push({ x, y: h / 2, z, sx: 0.8, sy: h, sz: 0.8 });
    stripes.push({ x: x - 0.22, y: h / 2, z: z + 0.42, sx: 0.1, sy: h, sz: 0.06 });
    stripes.push({ x: x + 0.22, y: h / 2, z: z + 0.42, sx: 0.1, sy: h, sz: 0.06 });
    stripes.push({ x: x + 0.42, y: h / 2, z: z + 0.22, sx: 0.06, sy: h, sz: 0.1 });
    caps.push({ x, y: h + 0.15, z, sx: 1.0, sy: 0.3, sz: 1.0 });
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  g.add(instanced(box, std('#14110f', 0.55, 0.5), bodies, true));
  g.add(instanced(box, neonMat(ctx, '#ff6a00'), stripes));
  g.add(instanced(box, neonMat(ctx, '#ff9a3c'), caps));

  // Braseros con llama animada
  const flameMat = new THREE.SpriteMaterial({
    map: flameTexture(ctx),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.92,
  });
  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture(ctx, '255,120,30'),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.55,
  });
  const poleMat = std('#1b1b1f', 0.4, 0.7);
  const flames: Array<{ s: THREE.Sprite; w: number; h: number; p: number }> = [];
  for (const [x, z] of [
    [16.7, 1.5],
    [16.7, 20.8],
    [16.7, 41],
    [23, -6],
    [-3, -7],
    [9, -7],
  ] as const) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.5, 8), poleMat);
    pole.position.set(x, 0.75, z);
    g.add(pole);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.32, 12), poleMat);
    bowl.position.set(x, 1.62, z);
    g.add(bowl);
    const fl = new THREE.Sprite(flameMat);
    fl.center.set(0.5, 0);
    fl.position.set(x, 1.72, z);
    fl.scale.set(1.2, 2.2, 1);
    g.add(fl);
    flames.push({ s: fl, w: 1.2, h: 2.2, p: r() * 6 });
    const gl = new THREE.Sprite(glowMat);
    gl.position.set(x, 2.2, z);
    gl.scale.set(5, 5, 1);
    g.add(gl);
  }
  ctx.animators.push((_dt, t) => {
    for (const f of flames) {
      f.s.scale.set(f.w * (1 + 0.12 * Math.sin(t * 8 + f.p)), f.h * (1 + 0.22 * Math.sin(t * 10.3 + f.p * 1.6)), 1);
    }
  });
}

// ───────────────────────────── ALBA ─────────────────────────────
function windowsCanvas(
  w: number,
  h: number,
  wall: string,
  seed: number,
  layer: 'base' | 'glow',
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  const r = rng(seed);
  x.fillStyle = layer === 'base' ? wall : '#000';
  x.fillRect(0, 0, w, h);
  const cols = 5;
  const rows = 10;
  const cw = w / cols;
  const ch = h / rows;
  if (layer === 'base') {
    x.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i < 60; i++) x.fillRect(r() * w, r() * h, 6 + r() * 30, 2 + r() * 10);
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const lit = r() < 0.32;
      const px = i * cw + cw * 0.22;
      const py = j * ch + ch * 0.2;
      const pw = cw * 0.56;
      const ph = ch * 0.6;
      if (layer === 'base') {
        x.fillStyle = lit ? '#ffd68a' : '#161a22';
        x.fillRect(px, py, pw, ph);
      } else if (lit) {
        x.fillStyle = r() < 0.2 ? '#ff7ab8' : '#ffc46b';
        x.fillRect(px, py, pw, ph);
      }
    }
  }
  return c;
}

function sceneryAlba(ctx: SceneryCtx): void {
  const r = rng(77);
  const g = ctx.group;
  const tones = ['#5a4a44', '#4b5058', '#6a5b4b'];

  // Edificios con ventanas encendidas (3 variaciones de textura compartidas en vez de 24 texturas separadas)
  const facadeMats = tones.map((wall, idx) => {
    const map = tex(windowsCanvas(160, 320, wall, 40 + idx, 'base'), ctx);
    const glow = tex(windowsCanvas(160, 320, wall, 40 + idx, 'glow'), ctx);
    for (const t of [map, glow]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 1);
    }
    return new THREE.MeshStandardMaterial({
      map,
      emissiveMap: glow,
      emissive: '#ffffff',
      emissiveIntensity: 0.9,
      roughness: 0.9,
    });
  });

  const buildings: Array<[number, number, number, number, number]> = [
    [24, -9, 8, 8, 15],
    [27, 6, 9, 8, 19],
    [29, 22, 10, 9, 14],
    [25, 38, 8, 9, 22],
    [28, 54, 9, 9, 16],
    [-3, -16, 10, 8, 17],
    [13, -18, 12, 8, 22],
    [31, -18, 11, 8, 18],
    [-13, 8, 8, 11, 18],
    [-14, 29, 8, 10, 23],
    [38, 12, 9, 9, 24],
    [39, 36, 9, 9, 20],
  ];
  const buildingItemsByTone: Item[][] = [[], [], []];
  const roofTanks: Item[] = [];
  buildings.forEach(([x, z, w, d, h], i) => {
    buildingItemsByTone[i % 3].push({ x, y: h / 2, z, sx: w, sy: h, sz: d });
    if (i % 2 === 0) {
      roofTanks.push({ x: x + w * 0.2, y: h + 0.8, z });
    }
  });
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  facadeMats.forEach((mat, idx) => {
    g.add(instanced(unitBox, mat, buildingItemsByTone[idx], false));
  });
  g.add(instanced(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 10), std('#3b3b3f', 0.8, 0.3), roofTanks, false));

  // Contenedores de carga apilados
  const colors = ['#9a3b26', '#2d4a6b', '#3f6b45', '#b87a1e', '#6b3b6b'];
  const conts: Item[] = [];
  for (const [x, z, n] of [
    [22.5, 2, 2],
    [23.2, 9, 1],
    [23.2, 30, 2],
    [22.5, 39.5, 1],
    [25.5, 16, 2],
    [23.5, 46, 2],
  ] as const) {
    for (let k = 0; k < n; k++) {
      conts.push({ x, y: 1.3 + k * 2.62, z, sx: 2.4, sy: 2.6, sz: 6, ry: (r() - 0.5) * 0.08, color: colors[Math.floor(r() * 5)] });
    }
  }
  g.add(instanced(new THREE.BoxGeometry(1, 1, 1), std('#ffffff', 0.55, 0.45), conts, true));

  // Postes de luz con halo cálido
  const lampGlow = new THREE.SpriteMaterial({
    map: glowTexture(ctx, '255,200,120'),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.8,
  });
  const poleMat = std('#2a2a2e', 0.5, 0.6);
  for (const z of [3, 13, 25, 35, 45]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 6.4, 8), poleMat);
    pole.position.set(16.4, 3.2, z);
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.1), poleMat);
    arm.position.set(15.8, 6.35, z);
    g.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.3), neonMat(ctx, '#ffe2a0'));
    head.position.set(15.2, 6.28, z);
    g.add(head);
    const gl = new THREE.Sprite(lampGlow);
    gl.position.set(15.2, 6.1, z);
    gl.scale.set(4.2, 4.2, 1);
    g.add(gl);
  }

  // Contenedores de basura
  const dump: Item[] = [];
  for (const [x, z, ry] of [
    [17.3, 1.8, 0.1],
    [17.6, 20.8, -0.2],
    [17, 41, 0.15],
  ] as const) {
    dump.push({ x, y: 0.6, z, sx: 1.1, sy: 1.2, sz: 2.0, ry, color: '#2f5a3a' });
  }
  g.add(instanced(new THREE.BoxGeometry(1, 1, 1), std('#ffffff', 0.6, 0.3), dump, true));

  // Torre de agua
  const wx = 34;
  const wz = -2;
  const legMat = std('#3a3a3e', 0.6, 0.5);
  for (const [dx, dz] of [
    [-1.4, -1.4],
    [1.4, -1.4],
    [-1.4, 1.4],
    [1.4, 1.4],
  ] as const) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 12, 0.22), legMat);
    leg.position.set(wx + dx, 6, wz + dz);
    g.add(leg);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3.6, 14), std('#6b4a35', 0.85, 0.2));
  tank.position.set(wx, 13.8, wz);
  g.add(tank);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.4, 14), std('#3a2c24', 0.8, 0.2));
  roof.position.set(wx, 16.3, wz);
  g.add(roof);
}

// ───────────────────────────── KAI ─────────────────────────────
function sceneryKai(ctx: SceneryCtx): void {
  const r = rng(909);
  const g = ctx.group;

  // Sol retro con franjas
  const sc = document.createElement('canvas');
  sc.width = 512;
  sc.height = 512;
  const sx = sc.getContext('2d')!;
  const sg = sx.createLinearGradient(0, 40, 0, 480);
  sg.addColorStop(0, '#fde047');
  sg.addColorStop(0.5, '#fb7185');
  sg.addColorStop(1, '#c026d3');
  sx.fillStyle = sg;
  sx.beginPath();
  sx.arc(256, 256, 220, 0, Math.PI * 2);
  sx.fill();
  sx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) {
    const y = 270 + i * 26;
    sx.fillRect(0, y, 512, 4 + i * 2.6);
  }
  const sunMat = new THREE.MeshBasicMaterial({ map: tex(sc, ctx), transparent: true, fog: false, depthWrite: false });
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), sunMat);
  sun.position.set(8, 30, -110);
  sun.userData.skipGtao = true;
  g.add(sun);
  const sunHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(ctx, '236,72,153'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.55,
      fog: false,
    }),
  );
  sunHalo.position.set(8, 30, -112);
  sunHalo.scale.set(190, 190, 1);
  g.add(sunHalo);

  // Montañas de rejilla de neón
  const mtnPos: Item[] = [];
  for (let i = 0; i < 12; i++) {
    const s = 0.8 + r() * 1.1;
    mtnPos.push({ x: -70 + i * 14 + r() * 6, y: 7 * s, z: -70 - r() * 18, sx: s, sy: s, sz: s, ry: Math.PI / 4 });
  }
  for (let i = 0; i < 8; i++) {
    const s = 0.8 + r() * 1.0;
    mtnPos.push({ x: 62 + r() * 16, y: 7 * s, z: -20 + i * 11, sx: s, sy: s, sz: s, ry: Math.PI / 4 });
  }
  const mtnGeo = new THREE.ConeGeometry(14, 14, 4, 4, true);
  const core = instanced(
    mtnGeo,
    new THREE.MeshBasicMaterial({ color: '#0d0626', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    mtnPos,
  );
  core.userData.skipGtao = true;
  g.add(core);
  g.add(instanced(mtnGeo, neonMat(ctx, '#ec4899', { wireframe: true }), mtnPos));

  // Torres de altavoces
  const spk = document.createElement('canvas');
  spk.width = 128;
  spk.height = 192;
  const px = spk.getContext('2d')!;
  px.fillStyle = '#120a2a';
  px.fillRect(0, 0, 128, 192);
  px.strokeStyle = '#22d3ee';
  px.lineWidth = 4;
  px.strokeRect(4, 4, 120, 184);
  for (const [cy, rr] of [
    [58, 42],
    [138, 34],
  ] as const) {
    for (const [k, col] of [
      [1, '#22d3ee'],
      [0.6, '#a78bfa'],
      [0.25, '#ec4899'],
    ] as const) {
      px.strokeStyle = col;
      px.beginPath();
      px.arc(64, cy, rr * k, 0, Math.PI * 2);
      px.stroke();
    }
  }
  const spkTex = tex(spk, ctx);
  const spkMat = new THREE.MeshStandardMaterial({
    map: spkTex,
    emissiveMap: spkTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.7,
    roughness: 0.6,
  });
  const spkItems: Item[] = [];
  for (const z of [1, 20.8, 43]) {
    for (let k = 0; k < 2; k++) {
      spkItems.push({ x: 16.8, y: 0.9 + k * 1.8, z, ry: (r() - 0.5) * 0.25 });
    }
  }
  g.add(instanced(new THREE.BoxGeometry(1.5, 1.8, 1.4), spkMat, spkItems, false));

  // Arcos de neón instanciados (32 segmentos en vez de 56, 2 draw calls en vez de 10)
  const archOuterGeo = new THREE.TorusGeometry(4.2, 0.1, 8, 32, Math.PI);
  const archInnerGeo = new THREE.TorusGeometry(3.4, 0.07, 8, 32, Math.PI);
  const cyanMat = neonMat(ctx, '#22d3ee');
  const magentaMat = neonMat(ctx, '#ec4899');
  const archZs = [6, 16, 26, 36, 46];
  g.add(instanced(archOuterGeo, cyanMat, archZs.filter((_, i) => i % 2 === 1).map((z) => ({ x: 24.5, y: 0, z }))));
  g.add(instanced(archOuterGeo, magentaMat, archZs.filter((_, i) => i % 2 === 0).map((z) => ({ x: 24.5, y: 0, z }))));
  g.add(instanced(archInnerGeo, magentaMat, archZs.filter((_, i) => i % 2 === 1).map((z) => ({ x: 24.5, y: 0, z }))));
  g.add(instanced(archInnerGeo, cyanMat, archZs.filter((_, i) => i % 2 === 0).map((z) => ({ x: 24.5, y: 0, z }))));

  // Palmeras silueta instanciadas (2 draw calls en vez de 72)
  const trunkMat = std('#2a1442', 0.8, 0.1);
  const leafMat = std('#12404f', 0.7, 0.1);
  const leafGeo = new THREE.ConeGeometry(0.3, 3.2, 4);
  leafGeo.translate(0, 1.6, 0);
  leafGeo.rotateZ(-Math.PI / 2);
  const palmTrunkItems: Item[] = [];
  const palmLeafMatrices: THREE.Matrix4[] = [];
  const palmObj = new THREE.Object3D();
  const armObj = new THREE.Object3D();
  const leafObj = new THREE.Object3D();
  leafObj.scale.set(1, 1, 3);
  leafObj.rotation.z = -0.5;
  armObj.add(leafObj);
  palmObj.add(armObj);

  for (const [x, z] of [
    [18.2, -1],
    [22.4, 11],
    [21.8, 19.5],
    [22.6, 31],
    [21.2, 40],
    [19.0, 49],
    [-6, -8],
    [14, -8],
  ] as const) {
    const h = 5 + r() * 1.5;
    const tilt = (r() - 0.5) * 0.12;
    palmTrunkItems.push({ x, y: h / 2, z, sy: h / 5.5, rz: tilt });
    palmObj.position.set(x, 0, z);
    palmObj.rotation.set(0, 0, tilt);
    armObj.position.set(0, h, 0);
    for (let k = 0; k < 8; k++) {
      armObj.rotation.set(0, (k / 8) * Math.PI * 2, 0);
      palmObj.updateMatrixWorld(true);
      palmLeafMatrices.push(leafObj.matrixWorld.clone());
    }
  }
  g.add(instanced(new THREE.CylinderGeometry(0.13, 0.22, 5.5, 6), trunkMat, palmTrunkItems));
  const palmLeavesMesh = new THREE.InstancedMesh(leafGeo, leafMat, palmLeafMatrices.length);
  palmLeafMatrices.forEach((m, i) => palmLeavesMesh.setMatrixAt(i, m));
  palmLeavesMesh.instanceMatrix.needsUpdate = true;
  palmLeavesMesh.frustumCulled = false;
  g.add(palmLeavesMesh);

  // Columnas de luz
  const beamMats = [
    new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
    new THREE.MeshBasicMaterial({ color: '#ec4899', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
  ];
  const beams: THREE.Mesh[] = [];
  [
    [30, 2],
    [36, 18],
    [31, 34],
    [40, 46],
    [28, -10],
    [-6, -14],
    [16, -16],
  ].forEach(([x, z], i) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 50, 12, 1, true), beamMats[i % 2]);
    b.position.set(x, 25, z);
    g.add(b);
    beams.push(b);
  });

  // Formas flotantes giratorias
  const floatMats = [neonMat(ctx, '#22d3ee', { wireframe: true }), neonMat(ctx, '#ec4899', { wireframe: true }), neonMat(ctx, '#a78bfa', { wireframe: true })];
  const floaters: Array<{ m: THREE.Mesh; y0: number; p: number }> = [];
  for (let i = 0; i < 14; i++) {
    const geo = i % 2 ? new THREE.OctahedronGeometry(0.7 + r() * 0.9) : new THREE.IcosahedronGeometry(0.6 + r() * 0.8, 0);
    const m = new THREE.Mesh(geo, floatMats[i % 3]);
    const y0 = 4 + r() * 11;
    m.position.set(20 + r() * 20, y0, -6 + r() * 56);
    g.add(m);
    floaters.push({ m, y0, p: r() * 6 });
  }
  ctx.animators.push((_dt, t) => {
    for (const f of floaters) {
      f.m.rotation.y = t * 0.6 + f.p;
      f.m.rotation.x = t * 0.35 + f.p;
      f.m.position.y = f.y0 + Math.sin(t * 0.9 + f.p) * 0.6;
    }
    beamMats[0].opacity = 0.28 + 0.1 * Math.sin(t * 1.6);
    beamMats[1].opacity = 0.28 + 0.1 * Math.sin(t * 1.6 + 2);
  });
}

// ───────────────────────────── BRUNO ─────────────────────────────
function sceneryBruno(ctx: SceneryCtx): void {
  const r = rng(2025);
  const g = ctx.group;
  const olive = std('#4d5a32', 0.9, 0.05);
  const dark = std('#2c3320', 0.9, 0.05);
  const wood = std('#6b5a3a', 0.9, 0.02);

  // Barreras Hesco en los extremos fuera de las gradas
  const hesco: Item[] = [];
  const tans = ['#a89a6a', '#9c8f61', '#b0a273'];
  for (let z = -1, i = 0; z < 42; z += 1.4, i++) {
    if (z > 3.6 && z < 38.4) continue;
    hesco.push({ x: 17.4, y: 0.6, z, sx: 1.1, sy: 1.2, sz: 1.3, ry: (r() - 0.5) * 0.06, color: tans[i % 3] });
    if (i % 2 === 0) hesco.push({ x: 17.4, y: 1.8, z, sx: 1.1, sy: 1.2, sz: 1.3, color: tans[(i + 1) % 3] });
  }
  g.add(instanced(new THREE.BoxGeometry(1, 1, 1), std('#ffffff', 0.95, 0), hesco, true));

  // Torres de vigilancia
  const tower = (x: number, z: number) => {
    const t = new THREE.Group();
    for (const [dx, dz] of [
      [-1.1, -1.1],
      [1.1, -1.1],
      [-1.1, 1.1],
      [1.1, 1.1],
    ] as const) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 8, 0.25), wood);
      leg.position.set(dx, 4, dz);
      t.add(leg);
    }
    for (const y of [2.5, 5.2]) {
      for (const rot of [0, Math.PI / 2]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.12), wood);
        brace.position.set(0, y, rot ? 1.1 : -1.1);
        if (rot) brace.rotation.y = 0;
        t.add(brace);
        const brace2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.4), wood);
        brace2.position.set(rot ? 1.1 : -1.1, y, 0);
        t.add(brace2);
      }
    }
    const plat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 3.2), wood);
    plat.position.y = 8.1;
    t.add(plat);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.7, 2.8), olive);
    cabin.position.y = 9.05;
    t.add(cabin);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.45, 0.06), std('#0a0d07', 0.9, 0));
    slit.position.set(0, 9.2, 1.41);
    t.add(slit);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.7, 1.0, 4), dark);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 10.4;
    t.add(roof);
    t.position.set(x, 0, z);
    g.add(t);
  };
  tower(23.2, 9);
  tower(23.5, 34);
  tower(10, -10);
  tower(-9, 20);

  // Carpas militares
  const tents: Item[] = [];
  const tentCols = ['#5b6b3a', '#7a6e4a', '#4a5530'];
  for (const [x, z] of [
    [22, 15],
    [25, 21],
    [22.5, 26],
    [27, 31],
    [24, 4],
    [28, 10],
    [25, 42],
    [30, 22],
  ] as const) {
    tents.push({ x, y: 1.15, z, sx: 1.5, sy: 1, sz: 1.1, ry: (r() - 0.5) * 0.5, color: tentCols[Math.floor(r() * 3)] });
  }
  const tentGeo = new THREE.ConeGeometry(2.6, 2.3, 4);
  tentGeo.rotateY(Math.PI / 4);
  g.add(instanced(tentGeo, std('#ffffff', 0.95, 0), tents, true));

  // Pinos oscuros
  const treePos: Array<[number, number, number]> = [];
  for (let i = 0; i < 46; i++) {
    treePos.push([30 + r() * 18, -14 + r() * 68, 0.8 + r() * 0.7]);
  }
  for (let i = 0; i < 14; i++) {
    treePos.push([-8 + r() * 36, -26 + r() * 10, 0.9 + r() * 0.7]);
  }
  const greens = ['#25421f', '#1f3a1b', '#2e4b24'];
  const tier = (rad: number, h: number, y: number) =>
    instanced(
      new THREE.ConeGeometry(rad, h, 7),
      std('#ffffff', 0.9, 0),
      treePos.map(([x, z, s], i) => ({ x, y: y * s, z, sx: s, sy: s, sz: s, color: greens[i % 3] })),
      false,
    );
  g.add(tier(1.7, 3.2, 2.6));
  g.add(tier(1.3, 2.8, 4.4));
  g.add(tier(0.9, 2.3, 6.0));
  g.add(
    instanced(
      new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6),
      std('#3b2a1a', 0.95, 0),
      treePos.map(([x, z, s]) => ({ x, y: 1.1 * s, z, sx: s, sy: s, sz: s })),
    ),
  );

  // Camiones militares
  const truck = (x: number, z: number, ry: number) => {
    const t = new THREE.Group();
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 5), olive);
    cargo.position.set(0, 2.1, -0.8);
    t.add(cargo);
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 5, 10, 1, false, 0, Math.PI), std('#55663a', 0.95, 0));
    canopy.rotation.z = Math.PI / 2;
    canopy.rotation.y = Math.PI / 2;
    canopy.position.set(0, 3.3, -0.8);
    t.add(canopy);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.9, 1.9), dark);
    cab.position.set(0, 1.9, 2.55);
    t.add(cab);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 0.06), std('#0b1015', 0.2, 0.6));
    glass.position.set(0, 2.3, 3.52);
    t.add(glass);
    const wheelGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.5, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.3, 2.4],
      [1.3, 2.4],
      [-1.3, -1.8],
      [1.3, -1.8],
      [-1.3, 0],
      [1.3, 0],
    ] as const) {
      const w = new THREE.Mesh(wheelGeo, std('#111111', 0.9, 0));
      w.position.set(wx, 0.62, wz);
      t.add(w);
    }
    t.position.set(x, 0, z);
    t.rotation.y = ry;
    g.add(t);
  };
  truck(23.5, 26, 0.12);
  truck(22.2, 0.5, -0.15);
  truck(24, 47, 0.1);

  // Mástil de radio con luz intermitente
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, 24, 8), std('#55555a', 0.4, 0.7));
  mast.position.set(30, 12, -8);
  g.add(mast);
  for (const y of [14, 18, 22]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.2 - (y - 14) * 0.2, 0.1, 0.1), std('#55555a', 0.4, 0.7));
    bar.position.set(30, y, -8);
    g.add(bar);
  }
  const beaconMat = new THREE.SpriteMaterial({
    map: glowTexture(ctx, '255,50,40'),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beacon = new THREE.Sprite(beaconMat);
  beacon.position.set(30, 24.4, -8);
  beacon.scale.set(3, 3, 1);
  g.add(beacon);

  // Bandera
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 10, 8), std('#cfcfd2', 0.4, 0.6));
  pole.position.set(16.2, 5, -5);
  g.add(pole);
  const fc = document.createElement('canvas');
  fc.width = 128;
  fc.height = 80;
  const fx = fc.getContext('2d')!;
  fx.fillStyle = '#4f5f2e';
  fx.fillRect(0, 0, 128, 80);
  fx.fillStyle = '#d6c57a';
  fx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? 11 : 26;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    fx.lineTo(64 + Math.cos(a) * rr, 40 + Math.sin(a) * rr);
  }
  fx.fill();
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2),
    new THREE.MeshStandardMaterial({ map: tex(fc, ctx), side: THREE.DoubleSide, roughness: 0.95 }),
  );
  flag.geometry.translate(1.6, 0, 0);
  flag.position.set(16.3, 8.6, -5);
  g.add(flag);

  ctx.animators.push((_dt, t) => {
    beaconMat.opacity = Math.sin(t * 2.6) > 0.3 ? 1 : 0.1;
    flag.rotation.y = Math.sin(t * 2.1) * 0.25;
  });
}

export function addScenery(theme: ThemedCourt, ctx: SceneryCtx): void {
  if (theme === 'pelotari') sceneryPelotari(ctx);
  else if (theme === 'alba') sceneryAlba(ctx);
  else if (theme === 'kai') sceneryKai(ctx);
  else sceneryBruno(ctx);

  // Los materiales sin iluminación / sprites no deben entrar al pase de AO
  ctx.group.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (o instanceof THREE.Sprite || (mat && (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial)) {
      o.userData.skipGtao = true;
    }
  });
}
