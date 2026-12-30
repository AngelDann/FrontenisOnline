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

function makeStuccoTexture(baseHex: string, darkHex: string, signText?: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = signText ? 1024 : 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, baseHex);
  grad.addColorStop(1, darkHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Grano sutil de estuco/cemento para realismo deportivo sin ruido
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const r = 1 + Math.random() * 2.5;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, r, r);
  }

  // Manchas suaves de intemperie
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const rad = 30 + Math.random() * 90;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, rad);
    rg.addColorStop(0, 'rgba(0,0,0,0.06)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  if (signText) {
    // Letrero deportivo limpio en pared izquierda estilo video
    ctx.save();
    ctx.fillStyle = 'rgba(255, 210, 63, 0.15)';
    ctx.fillRect(240, 128, 520, 44);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(240, 128, 520, 44);

    ctx.font = '700 28px "Space Grotesk", "Segoe UI", sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CANCHA OFICIAL · 11 CUADROS (40 m)', 500, 151);

    ctx.font = '800 84px "Space Grotesk", "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(signText, 500, 245);

    ctx.font = '600 32px "Inter", "Segoe UI", sans-serif';
    ctx.fillStyle = '#facc15';
    ctx.fillText('Frontenis Online · PC Edition', 500, 315);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeWallSignMesh(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 512);

  // Etiqueta superior amarilla inclinada sutil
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
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 5.2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  mesh.rotation.y = Math.PI / 2;
  mesh.position.set(0.03, 5.65, 6.2);
  return mesh;
}

function makeFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1d56a8';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(10,25,60,0.05)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNumberSprite(num: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '800 84px "Space Grotesk", "Segoe UI", sans-serif';
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 6;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(String(num), 64, 68);
  ctx.fillText(String(num), 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.55, 0.55, 1);
  return sprite;
}

function makeFenceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(205, 220, 232, 0.42)';
  ctx.lineWidth = 2;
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
  return tex;
}

function makeSkyDome(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#4b86d6');
  grad.addColorStop(0.38, '#7db2ec');
  grad.addColorStop(0.56, '#cfe5f8');
  grad.addColorStop(0.65, '#86a98b');
  grad.addColorStop(1.0, '#4d6f52');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Nubes estilizadas
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  for (let i = 0; i < 24; i++) {
    const cx = Math.random() * 512;
    const cy = 120 + Math.random() * 115;
    const w = 36 + Math.random() * 78;
    const h = 10 + Math.random() * 18;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(140, 24, 16);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false });
  return new THREE.Mesh(geo, mat);
}

function makeBench(): THREE.Group {
  // Escala real respecto a persona de 1.65 m: asiento 0.44 m, respaldo tope 0.84 m, largo 1.9 m
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.72 });
  const legMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6, metalness: 0.3 });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 1.9), woodMat);
  seat.position.y = 0.44;
  seat.castShadow = true;
  seat.receiveShadow = true;
  group.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 1.9), woodMat);
  back.position.set(0.21, 0.66, 0);
  back.rotation.z = -0.14;
  back.castShadow = true;
  group.add(back);

  for (const lz of [-0.76, 0.76]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.06), legMat);
    leg.position.set(0, 0.22, lz);
    leg.castShadow = true;
    group.add(leg);
  }
  return group;
}

function makeLowPolyTree(scale: number, seed: number): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 0.92, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.34 * scale, 3.0 * scale, 6), trunkMat);
  trunk.position.y = 1.5 * scale;
  trunk.castShadow = true;
  group.add(trunk);

  const greens = ['#5b9445', '#4c803b', '#73ac52', '#3f6e33'];
  const count = 3;
  for (let i = 0; i < count; i++) {
    const rad = (1.65 + (i === 0 ? 0.3 : -0.25) + ((seed + i) % 3) * 0.12) * scale;
    const mat = new THREE.MeshStandardMaterial({
      color: greens[(seed + i) % greens.length],
      roughness: 0.85,
      flatShading: true,
    });
    const foliage = new THREE.Mesh(new THREE.IcosahedronGeometry(rad, 0), mat);
    foliage.position.set(
      (Math.sin(seed + i * 2.1) * 0.7) * scale,
      (3.4 + i * 0.85) * scale,
      (Math.cos(seed + i * 1.7) * 0.7) * scale,
    );
    foliage.rotation.set(seed * 0.3, i * 0.9, seed * 0.15);
    foliage.castShadow = true;
    foliage.receiveShadow = true;
    group.add(foliage);
  }
  return group;
}

export function buildFrontenisCourt(scene: THREE.Scene): {
  frontisServeZoneMesh: THREE.Mesh;
  leftWall: THREE.Mesh;
} {
  // Cielo
  scene.add(makeSkyDome());

  // Terreno de parque exterior alrededor del frontón
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({ color: '#5c7c48', roughness: 0.95 }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(10, -0.05, 16);
  grass.receiveShadow = true;
  scene.add(grass);

  // Piso azul de cancha + contracancha
  const floorTex = makeFloorTexture();
  const courtFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(CONTRACANCHA_MAX_X + 0.6, COURT_LENGTH + 2.0),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.04 }),
  );
  courtFloor.rotation.x = -Math.PI / 2;
  courtFloor.position.set((CONTRACANCHA_MAX_X + 0.6) / 2 - 0.1, 0, COURT_LENGTH / 2 + 0.5);
  courtFloor.receiveShadow = true;
  scene.add(courtFloor);

  // Frontis (z = 0, ancho 10m, alto 10m)
  const frontisMat = new THREE.MeshStandardMaterial({
    map: makeStuccoTexture('#29755a', '#1a4f3c'),
    roughness: 0.85,
  });
  const frontis = new THREE.Mesh(new THREE.BoxGeometry(COURT_WIDTH + 0.6, WALL_HEIGHT, 0.5), frontisMat);
  frontis.position.set(COURT_WIDTH / 2 - 0.05, WALL_HEIGHT / 2, -0.25);
  frontis.receiveShadow = true;
  frontis.castShadow = true;
  scene.add(frontis);

  // Chapa inferior amarilla oficial (1.0 m de altura)
  const chapaMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.45, metalness: 0.18 });
  const chapa = new THREE.Mesh(new THREE.BoxGeometry(COURT_WIDTH + 0.15, CHAPA_HEIGHT, 0.08), chapaMat);
  chapa.position.set(COURT_WIDTH / 2, CHAPA_HEIGHT / 2, 0.02);
  chapa.receiveShadow = true;
  scene.add(chapa);

  // Chapa superior y línea vertical roja derecha en frontis
  const redMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.5 });
  const frontisRightRed = new THREE.Mesh(new THREE.BoxGeometry(0.18, WALL_HEIGHT, 0.09), redMat);
  frontisRightRed.position.set(COURT_WIDTH + 0.06, WALL_HEIGHT / 2, 0.02);
  scene.add(frontisRightRed);

  const frontisTopLine = new THREE.Mesh(new THREE.BoxGeometry(COURT_WIDTH + 0.3, 0.16, 0.09), redMat);
  frontisTopLine.position.set(COURT_WIDTH / 2, WALL_HEIGHT - 0.06, 0.02);
  scene.add(frontisTopLine);

  // Pared izquierda (x = 0, largo 30m, alto 10m)
  const leftWallMat = new THREE.MeshStandardMaterial({
    map: makeStuccoTexture('#256d53', '#164635'),
    roughness: 0.85,
  });
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.55, WALL_HEIGHT, COURT_LENGTH + 0.6), leftWallMat);
  leftWall.position.set(-0.275, WALL_HEIGHT / 2, COURT_LENGTH / 2);
  leftWall.receiveShadow = true;
  leftWall.castShadow = true;
  scene.add(leftWall);

  // Letrero nítido posicionado hacia el frontis para lectura completa desde cámara trasera
  scene.add(makeWallSignMesh());

  // Pared de rebote trasera (z = 30) - FrontSide mirando hacia -Z para NO obstruir la cámara trasera
  const backWallMat = new THREE.MeshStandardMaterial({
    color: '#174e3c',
    roughness: 0.88,
    side: THREE.FrontSide,
    transparent: true,
    opacity: 0.78,
  });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(COURT_WIDTH, WALL_HEIGHT), backWallMat);
  backWall.position.set(COURT_WIDTH / 2, WALL_HEIGHT / 2, COURT_LENGTH);
  backWall.rotation.y = Math.PI; // Mira hacia el frontis (-Z)
  scene.add(backWall);

  // Línea roja de contracancha en el piso (x = 10)
  const lineRedFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, COURT_LENGTH + 0.3),
    new THREE.MeshBasicMaterial({ color: '#ef4444' }),
  );
  lineRedFloor.rotation.x = -Math.PI / 2;
  lineRedFloor.position.set(COURT_WIDTH, 0.014, COURT_LENGTH / 2);
  scene.add(lineRedFloor);

  // Línea trasera de fondo (z = 30)
  const whiteLineMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  const backLine = new THREE.Mesh(new THREE.PlaneGeometry(COURT_WIDTH, 0.12), whiteLineMat);
  backLine.rotation.x = -Math.PI / 2;
  backLine.position.set(COURT_WIDTH / 2, 0.013, COURT_LENGTH);
  scene.add(backLine);

  // Líneas blancas oficiales de Falta (Cuadro 3), Pasa/Saque Olímpico (Cuadro 5), Cuadro 7 y Cuadro 11
  const linePositions = [
    { z: CUADRO_3_Z, width: 0.11 },
    { z: CUADRO_5_Z, width: 0.11 },
    { z: CUADRO_7_Z, width: 0.08 },
    { z: CUADRO_11_Z, width: 0.09 },
  ];
  for (const lp of linePositions) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(COURT_WIDTH, lp.width), whiteLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(COURT_WIDTH / 2, 0.012, lp.z);
    scene.add(line);
  }

  // Zona sutil resaltada de saque válido (Cuadro 3 -> Cuadro 5) visible cuando toca sacar
  const frontisServeZoneMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_WIDTH - 0.1, CUADRO_5_Z - CUADRO_3_Z),
    new THREE.MeshBasicMaterial({
      color: '#d9ff3f',
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    }),
  );
  frontisServeZoneMesh.rotation.x = -Math.PI / 2;
  frontisServeZoneMesh.position.set(COURT_WIDTH / 2, 0.008, (CUADRO_3_Z + CUADRO_5_Z) / 2);
  scene.add(frontisServeZoneMesh);

  // Marcas y números amarillos de cuadros (1 a 11) en la pared izquierda
  const yellowTickMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
  for (let c = 1; c <= CUADRO_COUNT; c++) {
    const z = c * CUADRO_SPACING;
    const vTick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 0.08), yellowTickMat);
    vTick.position.set(0.03, 0.425, z);
    scene.add(vTick);

    const floorTick = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.09), yellowTickMat);
    floorTick.rotation.x = -Math.PI / 2;
    floorTick.position.set(0.4, 0.015, z);
    scene.add(floorTick);

    const numSprite = makeNumberSprite(c);
    numSprite.position.set(0.12, 1.15, z);
    scene.add(numSprite);
  }

  // Malla ciclónica (altura real 3.4 m) + postes en borde exterior de contracancha
  const fenceX = CONTRACANCHA_MAX_X + 0.15;
  const fenceMat = new THREE.MeshBasicMaterial({
    map: makeFenceTexture(),
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fence = new THREE.Mesh(new THREE.PlaneGeometry(COURT_LENGTH + 1.5, 3.4), fenceMat);
  fence.rotation.y = -Math.PI / 2;
  fence.position.set(fenceX, 1.7, COURT_LENGTH / 2 + 0.5);
  scene.add(fence);

  const postMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.45 });
  for (let z = 0; z <= COURT_LENGTH + 1; z += 4.3) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.45, 8), postMat);
    post.position.set(fenceX, 1.72, z);
    post.castShadow = true;
    scene.add(post);
  }
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, COURT_LENGTH + 1.6), postMat);
  topRail.position.set(fenceX, 3.42, COURT_LENGTH / 2 + 0.5);
  scene.add(topRail);

  // Bancas blancas en la contracancha a lo largo de los 11 cuadros
  for (const bz of [7.5, 15.0, 22.5, 30.0, 36.5]) {
    const bench = makeBench();
    bench.position.set(CONTRACANCHA_MAX_X - 0.68, 0, bz);
    scene.add(bench);
  }

  // Torres de luminarias exteriores (altura real 11.0 m, cubriendo los 40 m)
  const lampHeadMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.6 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  for (const lz of [5.5, 16.5, 27.5, 37.0]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 11.0, 8), postMat);
    pole.position.set(fenceX + 0.35, 5.5, lz);
    pole.castShadow = true;
    scene.add(pole);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 1.38), lampHeadMat);
    head.position.set(fenceX + 0.05, 11.0, lz);
    head.rotation.z = 0.25;
    scene.add(head);

    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.44), lampGlowMat);
    glow.position.set(fenceX - 0.36, 10.95, lz);
    glow.rotation.y = -Math.PI / 2;
    glow.rotation.x = 0.2;
    scene.add(glow);
  }

  // Árboles low-poly detrás de la malla (replica exactamente el entorno del video)
  const treeCoords = [
    { x: 18.2, z: 1.5, s: 1.15 },
    { x: 20.5, z: 5.8, s: 1.32 },
    { x: 17.8, z: 9.6, s: 1.08 },
    { x: 21.8, z: 13.8, s: 1.4 },
    { x: 18.4, z: 18.5, s: 1.2 },
    { x: 22.0, z: 23.0, s: 1.35 },
    { x: 18.6, z: 27.6, s: 1.1 },
    { x: 21.4, z: 32.8, s: 1.32 },
    { x: 18.5, z: 37.8, s: 1.18 },
    { x: 16.4, z: 42.2, s: 1.25 },
    { x: 14.5, z: -3.2, s: 1.2 },
    { x: 22.0, z: -2.0, s: 1.45 },
    { x: 25.8, z: 10.0, s: 1.5 },
    { x: 26.2, z: 19.5, s: 1.45 },
    { x: 25.6, z: 31.5, s: 1.48 },
  ];
  treeCoords.forEach((t, idx) => {
    const tree = makeLowPolyTree(t.s, idx + 1);
    tree.position.set(t.x, 0, t.z);
    scene.add(tree);
  });

  // Pequeña línea de gradas/arbustos bajos tras contracancha
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#3b6836', roughness: 0.9, flatShading: true });
  for (let i = 0; i < 8; i++) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1 + (i % 2) * 0.35, 0), hedgeMat);
    bush.position.set(16.6, 0.7, 2 + i * 5.2);
    bush.scale.set(1.2, 0.85, 1.8);
    scene.add(bush);
  }

  return { frontisServeZoneMesh, leftWall };
}
