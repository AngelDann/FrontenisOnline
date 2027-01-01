import * as THREE from 'three';
import type { CourtTheme, LightingPreset } from '../lib/storage';
import { getMaxTextureAnisotropy } from './ProceduralTextures';

/**
 * Arte procedural (canvas 2D) de las canchas temáticas.
 * Cada tema genera: mural del frontis, mural de la pared izquierda, piso, suelo exterior
 * y (si aplica) mapas de emisión para el neón. Todo es 100 % procedural: sin assets externos.
 */

export type ThemedCourt = Exclude<CourtTheme, 'clasica'>;

type Ctx = CanvasRenderingContext2D;
type Layer = 'base' | 'glow';

export interface ThemeArt {
  frontisMap: THREE.CanvasTexture;
  frontisGlow: THREE.CanvasTexture | null;
  leftMap: THREE.CanvasTexture;
  leftGlow: THREE.CanvasTexture | null;
  floorMap: THREE.CanvasTexture;
  floorGlow: THREE.CanvasTexture | null;
  groundMap: THREE.CanvasTexture;
  groundColor: string;
  lineColor: string;
  boundaryColor: string;
  numberColor: string;
  chapaTint: string;
  chapaEmissive: string | null;
  curbColor: string;
  fenceTint: string;
  /** Color de los focos de estadio (null = por defecto del preset) */
  floodColor: string | null;
  /** Intensidad del neón / emisión por momento del día */
  neonK: Record<LightingPreset, number>;
  /** Mantener la normal map de estuco (paredes con textura rugosa) */
  useStucco: boolean;
  /** Líneas de cancha punteadas (estilo táctico) */
  dashedLines: boolean;
  textures: THREE.Texture[];
}

// ───────────────────────────── Dimensiones de lienzos ─────────────────────────────
// Coordenadas lógicas del arte (mantienen intactas las proporciones originales)
const FRONTIS_W = 1024;
const FRONTIS_H = 1024;
const LEFT_W = 3072;
const LEFT_H = 768;
const FLOOR_W = 768;
const FLOOR_H = 2048;

// Resoluciones reales en VRAM (potencias de 2 óptimas para GPUs integradas, ~2.5x menos VRAM)
const FRONTIS_TEX_W = 1024;
const FRONTIS_TEX_H = 1024;
const LEFT_TEX_W = 2048;
const LEFT_TEX_H = 512;
const FLOOR_TEX_W = 512;
const FLOOR_TEX_H = 1024;

// Mapeo mundo → píxel (coincide con las cajas / planos de CourtBuilder)
const leftX = (z: number) => ((40.3 - z) / 40.6) * LEFT_W;
const leftY = (h: number) => ((10 - h) / 10) * LEFT_H;
const frontX = (x: number) => ((x + 0.35) / 10.6) * FRONTIS_W;
const frontY = (h: number) => ((10 - h) / 10) * FRONTIS_H;
const floorX = (x: number) => ((x + 0.1) / 15.1) * FLOOR_W;
const floorY = (z: number) => ((z + 0.5) / 42) * FLOOR_H;

// ───────────────────────────── Utilidades ─────────────────────────────
function newCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d')! };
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

function toTexture(
  canvas: HTMLCanvasElement,
  repeat?: [number, number],
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = getMaxTextureAnisotropy();
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

function makeLayered(
  logicalW: number,
  logicalH: number,
  texW: number,
  texH: number,
  paint: (ctx: Ctx, layer: Layer) => void,
  withGlow: boolean,
): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture | null } {
  const a = newCanvas(texW, texH);
  a.ctx.save();
  a.ctx.scale(texW / logicalW, texH / logicalH);
  paint(a.ctx, 'base');
  a.ctx.restore();
  const map = toTexture(a.canvas);

  let glow: THREE.CanvasTexture | null = null;
  if (withGlow) {
    // Mapa de emisión a media resolución (4x menos VRAM, idéntico tras el bloom)
    const gw = Math.max(128, texW >> 1);
    const gh = Math.max(128, texH >> 1);
    const b = newCanvas(gw, gh);
    b.ctx.fillStyle = '#000';
    b.ctx.fillRect(0, 0, gw, gh);
    b.ctx.save();
    b.ctx.scale(gw / logicalW, gh / logicalH);
    paint(b.ctx, 'glow');
    b.ctx.restore();
    glow = toTexture(b.canvas);
  }
  return { map, glow };
}

function setSpacing(ctx: Ctx, px: number): void {
  (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${px}px`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function starPath(ctx: Ctx, cx: number, cy: number, outer: number, inner: number, rot = -Math.PI / 2): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / 5;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function speckle(ctx: Ctx, w: number, h: number, rand: () => number, count: number, colors: string[], maxSize: number): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    const s = 0.6 + rand() * maxSize;
    ctx.fillRect(rand() * w, rand() * h, s, s);
  }
}

function lowPoly(
  ctx: Ctx,
  w: number,
  h: number,
  rand: () => number,
  cell: number,
  tone: (r: number) => string,
  edge?: { color: string; chance: number; width: number },
): void {
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const pts: Array<Array<[number, number]>> = [];
  for (let j = 0; j <= rows; j++) {
    const row: Array<[number, number]> = [];
    for (let i = 0; i <= cols; i++) {
      const jx = i === 0 || i === cols ? 0 : (rand() - 0.5) * cell * 0.7;
      const jy = j === 0 || j === rows ? 0 : (rand() - 0.5) * cell * 0.7;
      row.push([i * cell + jx, j * cell + jy]);
    }
    pts.push(row);
  }
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.closePath();
    ctx.fillStyle = tone(rand());
    ctx.fill();
    if (edge && rand() < edge.chance) {
      ctx.strokeStyle = edge.color;
      ctx.lineWidth = edge.width;
      ctx.stroke();
    }
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = pts[j][i];
      const b = pts[j][i + 1];
      const c = pts[j + 1][i];
      const d = pts[j + 1][i + 1];
      tri(a, b, c);
      tri(b, d, c);
    }
  }
}

function hazard(ctx: Ctx, x: number, y: number, w: number, h: number, stripe = 36, a = '#facc15', b = '#16130a'): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = b;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = a;
  for (let s = -h; s < w + h; s += stripe * 2) {
    ctx.beginPath();
    ctx.moveTo(x + s, y + h);
    ctx.lineTo(x + s + stripe, y + h);
    ctx.lineTo(x + s + stripe + h, y);
    ctx.lineTo(x + s + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ───────────────────────────── Pelotari (fuego / neón naranja) ─────────────────────────────
function flamePath(ctx: Ctx, cx: number, by: number, w: number, h: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, by - h);
  ctx.bezierCurveTo(cx + w * 0.15, by - h * 0.72, cx + w * 0.55, by - h * 0.62, cx + w * 0.46, by - h * 0.3);
  ctx.bezierCurveTo(cx + w * 0.42, by - h * 0.08, cx + w * 0.2, by, cx, by);
  ctx.bezierCurveTo(cx - w * 0.2, by, cx - w * 0.46, by - h * 0.1, cx - w * 0.46, by - h * 0.32);
  ctx.bezierCurveTo(cx - w * 0.46, by - h * 0.52, cx - w * 0.25, by - h * 0.6, cx - w * 0.12, by - h * 0.75);
  ctx.bezierCurveTo(cx - w * 0.06, by - h * 0.85, cx - w * 0.02, by - h * 0.92, cx, by - h);
  ctx.closePath();
}

function drawFlame(ctx: Ctx, cx: number, by: number, w: number, h: number, layer: Layer): void {
  const g = ctx.createLinearGradient(0, by - h, 0, by);
  g.addColorStop(0, '#ffb703');
  g.addColorStop(0.45, '#ff6a00');
  g.addColorStop(1, '#d92b00');
  flamePath(ctx, cx, by, w, h);
  ctx.fillStyle = g;
  ctx.fill();

  const g2 = ctx.createLinearGradient(0, by - h * 0.7, 0, by);
  g2.addColorStop(0, '#fff3b0');
  g2.addColorStop(1, '#ffa62b');
  flamePath(ctx, cx, by - h * 0.03, w * 0.5, h * 0.6);
  ctx.fillStyle = g2;
  ctx.fill();

  ctx.lineWidth = Math.max(3, w * 0.035);
  ctx.strokeStyle = layer === 'glow' ? '#ffe2b8' : '#ff9f43';
  ctx.lineJoin = 'round';
  flamePath(ctx, cx, by, w, h);
  ctx.stroke();
}

function flameRow(ctx: Ctx, w: number, baseY: number, rand: () => number, minH: number, maxH: number, layer: Layer): void {
  let x = -20;
  while (x < w + 20) {
    const fw = 50 + rand() * 80;
    const fh = minH + rand() * (maxH - minH);
    drawFlame(ctx, x + fw / 2, baseY + 6, fw, fh, layer);
    x += fw * (0.55 + rand() * 0.3);
  }
}

function pelotariWallPaint(
  ctx: Ctx,
  layer: Layer,
  w: number,
  h: number,
  seed: number,
  logos: Array<{ cx: number; by: number; fw: number; fh: number; textY: number; textSize: number }>,
  flamesBottom: boolean,
): void {
  const rand = rng(seed);
  if (layer === 'base') {
    ctx.fillStyle = '#121216';
    ctx.fillRect(0, 0, w, h);
    lowPoly(
      ctx,
      w,
      h,
      rand,
      Math.round(w / 14),
      (r) => {
        const v = Math.round(14 + r * 26);
        return `rgb(${v + 4},${v + 1},${v})`;
      },
      { color: 'rgba(255,120,30,0.32)', chance: 0.08, width: 2 },
    );
  } else {
    // Aristas de neón dispersas sobre las facetas
    const r2 = rng(seed + 7);
    lowPoly(
      ctx,
      w,
      h,
      r2,
      Math.round(w / 14),
      () => 'rgba(0,0,0,0)',
      { color: 'rgba(255,110,20,0.75)', chance: 0.07, width: 3 },
    );
  }

  // Esquirlas naranjas a los lados (inspiradas en el arte de referencia)
  for (const side of [0, 1]) {
    for (let i = 0; i < 18; i++) {
      const sx = side === 0 ? rand() * w * 0.12 : w - rand() * w * 0.12;
      const sy = h * (0.05 + rand() * 0.8);
      const s = 14 + rand() * 40;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * s * 2, sy + (rand() - 0.5) * s * 2);
      ctx.lineTo(sx + (rand() - 0.5) * s * 2, sy + (rand() - 0.5) * s * 2);
      ctx.closePath();
      ctx.fillStyle = layer === 'glow' ? 'rgba(255,120,20,0.85)' : 'rgba(255,110,20,0.55)';
      ctx.fill();
    }
  }

  for (const l of logos) {
    drawFlame(ctx, l.cx, l.by, l.fw, l.fh, layer);
    ctx.save();
    ctx.font = `900 ${l.textSize}px Impact, "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setSpacing(ctx, l.textSize * 0.06);
    ctx.lineJoin = 'round';
    ctx.lineWidth = l.textSize * 0.1;
    ctx.strokeStyle = layer === 'glow' ? 'rgba(255,100,0,0.0)' : '#2a0f04';
    ctx.strokeText('PELOTARI', l.cx, l.textY);
    ctx.fillStyle = layer === 'glow' ? '#ff8a2a' : '#ff7a1a';
    ctx.fillText('PELOTARI', l.cx, l.textY);
    ctx.restore();
  }

  if (flamesBottom) flameRow(ctx, w, h, rand, h * 0.07, h * 0.2, layer);
}

function pelotariFloorPaint(ctx: Ctx, layer: Layer): void {
  const rand = rng(404);
  if (layer === 'base') {
    const g = ctx.createLinearGradient(0, 0, 0, FLOOR_H);
    g.addColorStop(0, '#1a1a1f');
    g.addColorStop(1, '#101014');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FLOOR_W, FLOOR_H);
    speckle(ctx, FLOOR_W, FLOOR_H, rand, 3500, ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.25)', 'rgba(255,120,30,0.05)'], 2.4);
    // Zona de contracancha más oscura
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(floorX(10), 0, FLOOR_W - floorX(10), FLOOR_H);
  }
  // Resplandor naranja al pie de la pared izquierda y junto al frontis
  const gl = ctx.createLinearGradient(floorX(0), 0, floorX(2.2), 0);
  gl.addColorStop(0, layer === 'glow' ? 'rgba(255,110,20,0.55)' : 'rgba(255,90,10,0.18)');
  gl.addColorStop(1, 'rgba(255,110,20,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(floorX(0), 0, floorX(2.2) - floorX(0), FLOOR_H);
  const gf = ctx.createLinearGradient(0, floorY(0), 0, floorY(2.5));
  gf.addColorStop(0, layer === 'glow' ? 'rgba(255,110,20,0.5)' : 'rgba(255,90,10,0.16)');
  gf.addColorStop(1, 'rgba(255,110,20,0)');
  ctx.fillStyle = gf;
  ctx.fillRect(0, floorY(0), FLOOR_W, floorY(2.5) - floorY(0));
  // Marcas de cuadro naranjas
  ctx.fillStyle = layer === 'glow' ? 'rgba(255,130,30,0.9)' : 'rgba(255,130,30,0.55)';
  for (let c = 1; c <= 11; c++) {
    ctx.fillRect(floorX(0.2), floorY(c * 3.5) - 3, floorX(1.2) - floorX(0.2), 6);
  }
}

// ───────────────────────────── Alba (punk / industrial) ─────────────────────────────
function drawSkull(ctx: Ctx, x: number, y: number, s: number, fill: string, stroke: string): void {
  ctx.save();
  ctx.lineWidth = s * 0.07;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, s * 0.5, Math.PI, 0);
  ctx.lineTo(x + s * 0.34, y + s * 0.42);
  ctx.lineTo(x - s * 0.34, y + s * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = stroke;
  for (const ex of [-0.2, 0.2]) {
    ctx.beginPath();
    ctx.ellipse(x + s * ex, y + s * 0.02, s * 0.12, s * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.12);
  ctx.lineTo(x - s * 0.06, y + s * 0.26);
  ctx.lineTo(x + s * 0.06, y + s * 0.26);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = s * 0.035;
  for (let t = -2; t <= 2; t++) {
    ctx.beginPath();
    ctx.moveTo(x + t * s * 0.1, y + s * 0.32);
    ctx.lineTo(x + t * s * 0.1, y + s * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

function sprayText(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  outline: string,
  rotDeg: number,
  rand: () => number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.font = `900 ${size}px Impact, "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = outline;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  const wid = ctx.measureText(text).width;
  ctx.strokeStyle = fill;
  ctx.fillStyle = fill;
  ctx.lineCap = 'round';
  const n = Math.max(3, Math.floor(wid / (size * 0.55)));
  for (let i = 0; i < n; i++) {
    const dx = (rand() - 0.5) * wid * 0.9;
    const len = size * (0.12 + rand() * 0.45);
    ctx.lineWidth = size * (0.03 + rand() * 0.02);
    ctx.beginPath();
    ctx.moveTo(dx, size * 0.3);
    ctx.lineTo(dx, size * 0.3 + len);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(dx, size * 0.3 + len, ctx.lineWidth * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function sprayStar(ctx: Ctx, x: number, y: number, s: number, color: string, rand: () => number): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.07;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  starPath(ctx, x + (rand() - 0.5) * 3, y + (rand() - 0.5) * 3, s, s * 0.42, -Math.PI / 2 + (rand() - 0.5) * 0.3);
  ctx.stroke();
  ctx.restore();
}

function concreteBase(ctx: Ctx, w: number, h: number, rand: () => number, base: string, seamEvery: number): void {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const r = 40 + rand() * 180;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const dark = rand() < 0.6;
    g.addColorStop(0, dark ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  speckle(ctx, w, h, rand, Math.min(7500, Math.floor((w * h) / 180)), ['rgba(0,0,0,0.18)', 'rgba(255,255,255,0.12)'], 2.6);
  // Juntas de paneles
  ctx.strokeStyle = 'rgba(20,20,20,0.45)';
  ctx.lineWidth = 3;
  for (let x = seamEvery; x < w; x += seamEvery) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, h * 0.5);
  ctx.lineTo(w, h * 0.5);
  ctx.stroke();
  // Goteras de óxido
  for (let i = 0; i < Math.floor(w / 90); i++) {
    const x = rand() * w;
    const len = h * (0.15 + rand() * 0.4);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(120,60,25,0.38)');
    g.addColorStop(1, 'rgba(120,60,25,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 6 + rand() * 14, len);
  }
  // Mugre inferior
  const grime = ctx.createLinearGradient(0, h * 0.7, 0, h);
  grime.addColorStop(0, 'rgba(0,0,0,0)');
  grime.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h * 0.7, w, h * 0.3);
}

function albaFrontisPaint(ctx: Ctx): void {
  const rand = rng(1313);
  concreteBase(ctx, FRONTIS_W, FRONTIS_H, rand, '#8d8d88', 256);
  sprayText(ctx, 'ALBA', frontX(5), frontY(6.2), 330, '#f4f4f0', '#0c0c0c', -4, rand);
  sprayText(ctx, 'PUNK REBEL', frontX(5.2), frontY(4.2), 130, '#f4f4f0', '#0c0c0c', -2, rand);
  drawSkull(ctx, frontX(1.7), frontY(3.0), 190, '#f4f4f0', '#0c0c0c');
  drawSkull(ctx, frontX(8.4), frontY(7.6), 120, '#f4f4f0', '#0c0c0c');
  sprayText(ctx, 'NO FUTURE', frontX(7.4), frontY(2.4), 70, '#f87171', '#0c0c0c', 3, rand);
  for (let i = 0; i < 9; i++) {
    sprayStar(ctx, frontX(0.8 + rand() * 8.8), frontY(1.6 + rand() * 7.8), 26 + rand() * 34, 'rgba(245,245,240,0.85)', rand);
  }
  // Salpicaduras de aerosol
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = rand() < 0.8 ? 'rgba(245,245,240,0.7)' : 'rgba(20,20,20,0.7)';
    ctx.beginPath();
    ctx.arc(rand() * FRONTIS_W, frontY(1.3 + rand() * 8), 0.8 + rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function albaLeftPaint(ctx: Ctx): void {
  const rand = rng(2727);
  concreteBase(ctx, LEFT_W, LEFT_H, rand, '#8b8b86', 228);
  // Sección de chapa corrugada hacia el fondo
  const cx0 = leftX(40.3);
  const cx1 = leftX(30);
  ctx.fillStyle = '#5d646b';
  ctx.fillRect(cx0, 0, cx1 - cx0, LEFT_H);
  for (let x = cx0; x < cx1; x += 16) {
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x, 0, 5, LEFT_H);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x + 8, 0, 5, LEFT_H);
  }

  // Piezas de graffiti repartidas a lo largo de la pared
  sprayText(ctx, 'ALBA', leftX(23), leftY(5.9), 300, '#f4f4f0', '#0c0c0c', -3, rand);
  ctx.save();
  roundRect(ctx, leftX(19.2), leftY(4.4) - 4, leftX(11.5) - leftX(19.2), 150, 14);
  ctx.fillStyle = 'rgba(10,10,10,0.82)';
  ctx.fill();
  ctx.restore();
  sprayText(ctx, 'ALBA // PUNK REBEL', leftX(15.4), leftY(3.85), 80, '#f4f4f0', '#0c0c0c', 0, rand);
  drawSkull(ctx, leftX(34.5), leftY(6), 200, '#f4f4f0', '#0c0c0c');
  drawSkull(ctx, leftX(7.6), leftY(6.6), 130, '#f4f4f0', '#0c0c0c');
  sprayText(ctx, 'NO FUTURE', leftX(30.5), leftY(3.1), 90, '#f87171', '#0c0c0c', -4, rand);
  sprayText(ctx, 'DIY', leftX(3.4), leftY(4.2), 130, '#f4f4f0', '#0c0c0c', 5, rand);
  for (let i = 0; i < 26; i++) {
    sprayStar(ctx, rand() * LEFT_W, leftY(1.6 + rand() * 8), 22 + rand() * 34, 'rgba(245,245,240,0.8)', rand);
  }
  // Rayos
  ctx.save();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  for (const z of [27, 11]) {
    const x = leftX(z);
    const y = leftY(7.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 26, y + 48);
    ctx.lineTo(x + 4, y + 48);
    ctx.lineTo(x - 22, y + 100);
    ctx.stroke();
  }
  ctx.restore();
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rand() < 0.8 ? 'rgba(245,245,240,0.65)' : 'rgba(20,20,20,0.65)';
    ctx.beginPath();
    ctx.arc(rand() * LEFT_W, leftY(1.3 + rand() * 8), 0.8 + rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function albaFloorPaint(ctx: Ctx): void {
  const rand = rng(909);
  ctx.fillStyle = '#3a3a3d';
  ctx.fillRect(0, 0, FLOOR_W, FLOOR_H);
  for (let i = 0; i < 60; i++) {
    const cx = rand() * FLOOR_W;
    const cy = rand() * FLOOR_H;
    const r = 30 + rand() * 120;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rand() < 0.6 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  speckle(ctx, FLOOR_W, FLOOR_H, rand, 5500, ['rgba(255,255,255,0.10)', 'rgba(0,0,0,0.30)', 'rgba(140,140,150,0.12)'], 2.8);
  // Grietas
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 26; i++) {
    let x = rand() * FLOOR_W;
    let y = rand() * FLOOR_H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 6 + Math.floor(rand() * 9);
    for (let s = 0; s < segs; s++) {
      x += (rand() - 0.5) * 60;
      y += 20 + rand() * 50;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Estrellas de tiza
  const chalk = [
    [2.4, 34.5, 70],
    [7.6, 29.0, 56],
    [4.0, 7.0, 48],
    [12.2, 9.0, 60],
    [12.8, 26.0, 44],
  ];
  for (const [x, z, s] of chalk) {
    ctx.save();
    ctx.strokeStyle = 'rgba(250,250,250,0.82)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    starPath(ctx, floorX(x), floorY(z), s, s * 0.4);
    ctx.stroke();
    ctx.restore();
  }
  // Franjas de peligro en la esquina trasera de la contracancha
  hazard(ctx, floorX(11), floorY(36.5), floorX(14.9) - floorX(11), floorY(40.5) - floorY(36.5), 26);
  hazard(ctx, floorX(11), floorY(0.4), floorX(14.9) - floorX(11), floorY(2.2) - floorY(0.4), 26);
}

// ───────────────────────────── Kai (synthwave / retro audio) ─────────────────────────────
function drawCassette(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, w * 0.03);
  ctx.fillStyle = 'rgba(20,10,50,0.55)';
  roundRect(ctx, 0, 0, w, h, w * 0.06);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, w * 0.1, h * 0.1, w * 0.8, h * 0.36, w * 0.03);
  ctx.stroke();
  for (const rx of [0.32, 0.68]) {
    ctx.beginPath();
    ctx.arc(w * rx, h * 0.7, h * 0.13, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(w * 0.32, h * 0.83);
  ctx.lineTo(w * 0.68, h * 0.83);
  ctx.stroke();
  ctx.restore();
}

function drawEq(
  ctx: Ctx,
  x0: number,
  x1: number,
  baseY: number,
  maxH: number,
  barW: number,
  gap: number,
  rand: () => number,
  low: string,
  high: string,
): void {
  const seg = 11;
  const g = ctx.createLinearGradient(0, baseY, 0, baseY - maxH);
  g.addColorStop(0, low);
  g.addColorStop(1, high);
  ctx.fillStyle = g;
  let i = 0;
  for (let x = x0; x < x1; x += barW + gap) {
    const env = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.43 + 1.1) * Math.cos(i * 0.17));
    const hh = maxH * Math.min(1, env * (0.55 + rand() * 0.6));
    for (let y = 0; y < hh; y += seg + 3) {
      ctx.fillRect(x, baseY - y - seg, barW, seg);
    }
    i++;
  }
}

function drawWave(
  ctx: Ctx,
  x0: number,
  x1: number,
  cy: number,
  amp: number,
  rand: () => number,
  style: string | CanvasGradient,
  lw: number,
  step: number,
): void {
  ctx.strokeStyle = style;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  for (let x = x0; x <= x1; x += step) {
    const t = (x - x0) / (x1 - x0);
    const env = 0.15 + 0.85 * Math.abs(Math.sin(t * Math.PI * 3.2 + 0.6)) * Math.sin(Math.PI * Math.min(1, t * 0.98 + 0.01));
    const a = amp * env * (0.3 + 0.7 * rand());
    ctx.beginPath();
    ctx.moveTo(x, cy - a);
    ctx.lineTo(x, cy + a);
    ctx.stroke();
  }
}

function kaiBackdrop(ctx: Ctx, layer: Layer, w: number, h: number, seed: number): void {
  const rand = rng(seed);
  if (layer === 'base') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1b0b40');
    g.addColorStop(0.5, '#2c1065');
    g.addColorStop(1, '#120838');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    lowPoly(ctx, w, h, rand, Math.round(w / 12), (r) => `rgba(170,90,255,${(0.015 + r * 0.06).toFixed(3)})`, {
      color: 'rgba(190,130,255,0.22)',
      chance: 0.25,
      width: 1.6,
    });
  } else {
    lowPoly(ctx, w, h, rand, Math.round(w / 12), () => 'rgba(0,0,0,0)', {
      color: 'rgba(236,72,153,0.38)',
      chance: 0.1,
      width: 2,
    });
  }
}

function kaiFrontisPaint(ctx: Ctx, layer: Layer): void {
  kaiBackdrop(ctx, layer, FRONTIS_W, FRONTIS_H, 77);
  const rand = rng(555);
  const grad = ctx.createLinearGradient(frontX(0.8), 0, frontX(9.2), 0);
  grad.addColorStop(0, '#22d3ee');
  grad.addColorStop(0.5, '#a78bfa');
  grad.addColorStop(1, '#ec4899');
  drawWave(ctx, frontX(0.7), frontX(9.3), frontY(6.6), 210, rand, grad, 6, 12);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 250px Impact, "Arial Black", sans-serif';
  setSpacing(ctx, 8);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 16;
  ctx.strokeStyle = layer === 'base' ? '#07031a' : 'rgba(0,0,0,0)';
  ctx.strokeText('KAI', frontX(5), frontY(6.6));
  ctx.fillStyle = '#67e8f9';
  ctx.fillText('KAI', frontX(5), frontY(6.6));
  ctx.font = '800 62px "Arial Black", sans-serif';
  setSpacing(ctx, 6);
  ctx.fillStyle = '#f472b6';
  ctx.fillText('SOUND // 360°', frontX(5), frontY(4.55));
  ctx.restore();

  drawCassette(ctx, frontX(0.5), frontY(9.4), 150, 96, '#67e8f9');
  drawCassette(ctx, frontX(8.5), frontY(9.4), 150, 96, '#f472b6');
  drawEq(ctx, frontX(0.2), frontX(10.1), frontY(1.15), 330, 24, 9, rand, '#ec4899', '#22d3ee');
}

function kaiLeftPaint(ctx: Ctx, layer: Layer): void {
  kaiBackdrop(ctx, layer, LEFT_W, LEFT_H, 91);
  const rand = rng(808);
  const grad = ctx.createLinearGradient(leftX(40), 0, leftX(0), 0);
  grad.addColorStop(0, '#22d3ee');
  grad.addColorStop(0.5, '#a78bfa');
  grad.addColorStop(1, '#ec4899');
  drawWave(ctx, leftX(38.5), leftX(2.2), leftY(5.7), 170, rand, grad, 5, 10);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  setSpacing(ctx, 8);
  ctx.lineJoin = 'round';
  for (const [z, s] of [
    [21, 1],
    [6.2, 0.6],
  ] as const) {
    ctx.font = `900 ${Math.round(230 * s)}px Impact, "Arial Black", sans-serif`;
    ctx.lineWidth = 14 * s;
    ctx.strokeStyle = layer === 'base' ? '#07031a' : 'rgba(0,0,0,0)';
    ctx.strokeText('KAI', leftX(z), leftY(5.7));
    ctx.fillStyle = '#67e8f9';
    ctx.fillText('KAI', leftX(z), leftY(5.7));
    ctx.font = `800 ${Math.round(60 * s)}px "Arial Black", sans-serif`;
    ctx.fillStyle = '#f472b6';
    ctx.fillText('SOUND // 360°', leftX(z), leftY(5.7) + 150 * s);
  }
  ctx.restore();

  drawCassette(ctx, leftX(36.5), leftY(9.2), 170, 108, '#67e8f9');
  drawCassette(ctx, leftX(13.5), leftY(9.2), 170, 108, '#f472b6');
  drawCassette(ctx, leftX(30), leftY(3.6), 150, 96, '#a78bfa');

  // Columna de altavoces junto al frontis
  ctx.lineWidth = 6;
  for (let i = 0; i < 3; i++) {
    const cy = leftY(8.2 - i * 2.2);
    for (const [r, c] of [
      [58, '#22d3ee'],
      [34, '#a78bfa'],
      [12, '#ec4899'],
    ] as const) {
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.arc(leftX(1.3), cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  drawEq(ctx, leftX(38.5), leftX(2.2), leftY(1.1), 300, 22, 8, rand, '#ec4899', '#22d3ee');
}

function kaiFloorPaint(ctx: Ctx, layer: Layer): void {
  const rand = rng(31);
  if (layer === 'base') {
    const g = ctx.createLinearGradient(0, 0, 0, FLOOR_H);
    g.addColorStop(0, '#120a34');
    g.addColorStop(1, '#0a0624');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FLOOR_W, FLOOR_H);
  }
  ctx.lineWidth = layer === 'glow' ? 3.2 : 1.6;
  for (let i = 0; i <= 15; i++) {
    const x = floorX(i);
    ctx.strokeStyle = layer === 'glow' ? 'rgba(34,211,238,0.82)' : 'rgba(34,211,238,0.35)';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FLOOR_H);
    ctx.stroke();
  }
  for (let j = 0; j <= 42; j++) {
    const z = j - 0.5;
    const y = floorY(z);
    ctx.strokeStyle = layer === 'glow' ? 'rgba(34,211,238,0.82)' : 'rgba(34,211,238,0.35)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(FLOOR_W, y);
    ctx.stroke();
  }
  // Onda magenta sobre la cancha (zona de saque del jugador)
  const wg = ctx.createLinearGradient(floorX(0.6), 0, floorX(9.4), 0);
  wg.addColorStop(0, '#22d3ee');
  wg.addColorStop(0.5, '#a78bfa');
  wg.addColorStop(1, '#ec4899');
  drawWave(ctx, floorX(0.7), floorX(9.3), floorY(34.5), 62, rand, wg, 5, 9);
  drawWave(ctx, floorX(0.7), floorX(9.3), floorY(6.5), 40, rand, wg, 4, 9);
  // Borde magenta bajo la pared izquierda
  const bg = ctx.createLinearGradient(floorX(0), 0, floorX(1.8), 0);
  bg.addColorStop(0, layer === 'glow' ? 'rgba(236,72,153,0.7)' : 'rgba(236,72,153,0.25)');
  bg.addColorStop(1, 'rgba(236,72,153,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(floorX(0), 0, floorX(1.8) - floorX(0), FLOOR_H);
}

// ───────────────────────────── Bruno (táctico / camuflaje) ─────────────────────────────
function paintCamo(ctx: Ctx, w: number, h: number, rand: () => number, scale: number): void {
  const pal = ['#56673a', '#3d4a2a', '#7b7f4a', '#8c7a54', '#2b3520'];
  ctx.fillStyle = pal[0];
  ctx.fillRect(0, 0, w, h);
  for (let layer = 1; layer < pal.length; layer++) {
    const count = Math.floor((w * h) / (scale * scale * 3.2));
    ctx.fillStyle = pal[layer];
    for (let i = 0; i < count; i++) {
      const cx = rand() * w;
      const cy = rand() * h;
      const r = scale * (0.45 + rand() * 0.8);
      const n = 5 + Math.floor(rand() * 4);
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2 + rand() * 0.6;
        const rr = r * (0.55 + rand() * 0.7);
        const px = cx + Math.cos(ang) * rr * 1.4;
        const py = cy + Math.sin(ang) * rr * 0.85;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  // Pixelado táctico: bloques cuadrados
  const cell = Math.max(10, Math.round(scale * 0.22));
  for (let i = 0; i < (w * h) / (cell * cell * 18); i++) {
    ctx.fillStyle = pal[1 + Math.floor(rand() * 4)];
    ctx.fillRect(Math.floor((rand() * w) / cell) * cell, Math.floor((rand() * h) / cell) * cell, cell * (1 + Math.floor(rand() * 2)), cell);
  }
}

function panelSeams(ctx: Ctx, w: number, h: number, stepX: number, stepY: number): void {
  ctx.strokeStyle = 'rgba(10,14,6,0.35)';
  ctx.lineWidth = 3;
  for (let x = stepX; x < w; x += stepX) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = stepY; y < h; y += stepY) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  const grime = ctx.createLinearGradient(0, h * 0.72, 0, h);
  grime.addColorStop(0, 'rgba(0,0,0,0)');
  grime.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
}

function stencil(ctx: Ctx, text: string, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.font = `800 ${size}px "Courier New", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  setSpacing(ctx, size * 0.08);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillText(text, x + size * 0.04, y + size * 0.04);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function brunoFrontisPaint(ctx: Ctx): void {
  const rand = rng(4242);
  paintCamo(ctx, FRONTIS_W, FRONTIS_H, rand, 120);
  panelSeams(ctx, FRONTIS_W, FRONTIS_H, 256, 300);
  // Emblema: estrella en círculo
  ctx.save();
  ctx.strokeStyle = '#d6c57a';
  ctx.fillStyle = '#d6c57a';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(frontX(5), frontY(6.3), 150, 0, Math.PI * 2);
  ctx.stroke();
  starPath(ctx, frontX(5), frontY(6.3), 105, 42);
  ctx.fill();
  ctx.restore();
  stencil(ctx, 'SECTOR 04', frontX(5), frontY(4.1), 84, '#d6c57a');
  stencil(ctx, 'TACTICAL FRONTIS 04', frontX(5), frontY(3.1), 52, '#d6c57a');
  hazard(ctx, frontX(9.55), 0, frontX(10.25) - frontX(9.55), FRONTIS_H, 34);
}

function brunoLeftPaint(ctx: Ctx): void {
  const rand = rng(5151);
  paintCamo(ctx, LEFT_W, LEFT_H, rand, 140);
  panelSeams(ctx, LEFT_W, LEFT_H, 228, 230);
  stencil(ctx, 'SECTOR 04 - TACTICAL FRONTIS', leftX(21.5), leftY(3.3), 118, '#e2cf72');
  // Marcas de numeración de calle y flechas direccionales
  ctx.save();
  ctx.strokeStyle = '#d6c57a';
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  for (const z of [38, 30, 12]) {
    const x = leftX(z);
    const y = leftY(6.6);
    ctx.beginPath();
    ctx.moveTo(x + 50, y);
    ctx.lineTo(x - 50, y);
    ctx.moveTo(x - 20, y - 30);
    ctx.lineTo(x - 50, y);
    ctx.lineTo(x - 20, y + 30);
    ctx.stroke();
  }
  ctx.restore();
  hazard(ctx, leftX(1.6), 0, leftX(0) - leftX(1.6), LEFT_H, 34);
}

function brunoFloorPaint(ctx: Ctx): void {
  const rand = rng(6060);
  ctx.fillStyle = '#6a6f46';
  ctx.fillRect(0, 0, FLOOR_W, FLOOR_H);
  for (let i = 0; i < 90; i++) {
    const cx = rand() * FLOOR_W;
    const cy = rand() * FLOOR_H;
    const r = 40 + rand() * 150;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rand() < 0.5 ? 'rgba(40,46,20,0.22)' : 'rgba(190,170,110,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  speckle(ctx, FLOOR_W, FLOOR_H, rand, 6000, ['rgba(30,36,14,0.35)', 'rgba(220,200,140,0.18)', 'rgba(0,0,0,0.2)'], 2.8);
  // Huellas de neumático
  ctx.strokeStyle = 'rgba(30,30,16,0.35)';
  ctx.lineWidth = 14;
  for (const x of [11.4, 12.2]) {
    ctx.beginPath();
    ctx.moveTo(floorX(x), floorY(4));
    ctx.bezierCurveTo(floorX(x + 0.6), floorY(14), floorX(x - 0.5), floorY(24), floorX(x + 0.2), floorY(38));
    ctx.stroke();
  }
  hazard(ctx, floorX(11), floorY(36.5), floorX(14.9) - floorX(11), floorY(40.5) - floorY(36.5), 26);
}

// ───────────────────────────── Suelo exterior (tileable) ─────────────────────────────
function makeGround(theme: ThemedCourt): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = newCanvas(size, size);
  const rand = rng(900 + theme.length);
  if (theme === 'pelotari') {
    ctx.fillStyle = '#0d0d10';
    ctx.fillRect(0, 0, size, size);
    speckle(ctx, size, size, rand, 1600, ['rgba(255,255,255,0.06)', 'rgba(255,110,20,0.06)', 'rgba(0,0,0,0.3)'], 2);
  } else if (theme === 'alba') {
    ctx.fillStyle = '#585860';
    ctx.fillRect(0, 0, size, size);
    speckle(ctx, size, size, rand, 2600, ['rgba(255,255,255,0.12)', 'rgba(0,0,0,0.25)'], 2.2);
    ctx.strokeStyle = 'rgba(15,15,18,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, size, size);
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
  } else if (theme === 'kai') {
    ctx.fillStyle = '#07061a';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(167,139,250,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#5c5f3c';
    ctx.fillRect(0, 0, size, size);
    speckle(ctx, size, size, rand, 3600, ['rgba(40,48,20,0.4)', 'rgba(200,180,120,0.22)', 'rgba(0,0,0,0.2)'], 2.6);
  }
  return toTexture(canvas, [40, 40]);
}

/** Textura con alpha de trazos punteados para líneas de cancha tácticas. */
export function createDashTexture(vertical: boolean): THREE.CanvasTexture {
  const { canvas, ctx } = newCanvas(vertical ? 8 : 64, vertical ? 64 : 8);
  ctx.fillStyle = '#fff';
  if (vertical) ctx.fillRect(0, 0, 8, 38);
  else ctx.fillRect(0, 0, 38, 8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ───────────────────────────── API pública ─────────────────────────────
export function createThemeArt(theme: ThemedCourt): ThemeArt {
  const textures: THREE.Texture[] = [];
  const keep = <T extends THREE.Texture | null>(t: T): T => {
    if (t) textures.push(t);
    return t;
  };

  const ground = keep(makeGround(theme));

  if (theme === 'pelotari') {
    const frontis = makeLayered(
      FRONTIS_W,
      FRONTIS_H,
      FRONTIS_TEX_W,
      FRONTIS_TEX_H,
      (ctx, layer) =>
        pelotariWallPaint(
          ctx,
          layer,
          FRONTIS_W,
          FRONTIS_H,
          11,
          [{ cx: frontX(5), by: frontY(3.5), fw: 330, fh: 400, textY: frontY(2.55), textSize: 130 }],
          true,
        ),
      true,
    );
    const left = makeLayered(
      LEFT_W,
      LEFT_H,
      LEFT_TEX_W,
      LEFT_TEX_H,
      (ctx, layer) =>
        pelotariWallPaint(
          ctx,
          layer,
          LEFT_W,
          LEFT_H,
          23,
          [
            { cx: leftX(21), by: leftY(2.6), fw: 300, fh: 400, textY: leftY(1.8), textSize: 105 },
            { cx: leftX(6.5), by: leftY(5.6), fw: 130, fh: 180, textY: leftY(4.9), textSize: 50 },
            { cx: leftX(35), by: leftY(5.6), fw: 130, fh: 180, textY: leftY(4.9), textSize: 50 },
          ],
          true,
        ),
      true,
    );
    const floor = makeLayered(FLOOR_W, FLOOR_H, FLOOR_TEX_W, FLOOR_TEX_H, pelotariFloorPaint, true);
    keep(frontis.map);
    keep(frontis.glow);
    keep(left.map);
    keep(left.glow);
    keep(floor.map);
    keep(floor.glow);
    return {
      frontisMap: frontis.map,
      frontisGlow: frontis.glow,
      leftMap: left.map,
      leftGlow: left.glow,
      floorMap: floor.map,
      floorGlow: floor.glow,
      groundMap: ground,
      groundColor: '#ffffff',
      lineColor: '#ffa24a',
      boundaryColor: '#ff5a00',
      numberColor: '#ffb15c',
      chapaTint: '#ff9a4d',
      chapaEmissive: '#ff5a00',
      curbColor: '#26262b',
      fenceTint: '#ffc79a',
      floodColor: '#ffd2a8',
      neonK: { morning: 0.5, golden: 1.0, night: 1.5, rain: 1.32, snow: 0.85 },
      useStucco: false,
      dashedLines: false,
      textures,
    };
  }

  if (theme === 'alba') {
    const frontis = makeLayered(FRONTIS_W, FRONTIS_H, FRONTIS_TEX_W, FRONTIS_TEX_H, (ctx) => albaFrontisPaint(ctx), false);
    const left = makeLayered(LEFT_W, LEFT_H, LEFT_TEX_W, LEFT_TEX_H, (ctx) => albaLeftPaint(ctx), false);
    const floor = makeLayered(FLOOR_W, FLOOR_H, FLOOR_TEX_W, FLOOR_TEX_H, (ctx) => albaFloorPaint(ctx), false);
    keep(frontis.map);
    keep(left.map);
    keep(floor.map);
    return {
      frontisMap: frontis.map,
      frontisGlow: null,
      leftMap: left.map,
      leftGlow: null,
      floorMap: floor.map,
      floorGlow: null,
      groundMap: ground,
      groundColor: '#ffffff',
      lineColor: '#f1f5f9',
      boundaryColor: '#f87171',
      numberColor: '#f5f5f4',
      chapaTint: '#b3a47c',
      chapaEmissive: null,
      curbColor: '#6b6b6b',
      fenceTint: '#c3c7cc',
      floodColor: null,
      neonK: { morning: 1, golden: 1, night: 1, rain: 1, snow: 1 },
      useStucco: true,
      dashedLines: false,
      textures,
    };
  }

  if (theme === 'kai') {
    const frontis = makeLayered(FRONTIS_W, FRONTIS_H, FRONTIS_TEX_W, FRONTIS_TEX_H, kaiFrontisPaint, true);
    const left = makeLayered(LEFT_W, LEFT_H, LEFT_TEX_W, LEFT_TEX_H, kaiLeftPaint, true);
    const floor = makeLayered(FLOOR_W, FLOOR_H, FLOOR_TEX_W, FLOOR_TEX_H, kaiFloorPaint, true);
    keep(frontis.map);
    keep(frontis.glow);
    keep(left.map);
    keep(left.glow);
    keep(floor.map);
    keep(floor.glow);
    return {
      frontisMap: frontis.map,
      frontisGlow: frontis.glow,
      leftMap: left.map,
      leftGlow: left.glow,
      floorMap: floor.map,
      floorGlow: floor.glow,
      groundMap: ground,
      groundColor: '#ffffff',
      lineColor: '#f0abfc',
      boundaryColor: '#22d3ee',
      numberColor: '#67e8f9',
      chapaTint: '#7dd3fc',
      chapaEmissive: '#22d3ee',
      curbColor: '#1e1b4b',
      fenceTint: '#c4b5fd',
      floodColor: '#d8c8ff',
      neonK: { morning: 0.55, golden: 1.05, night: 1.3, rain: 1.25, snow: 0.9 },
      useStucco: false,
      dashedLines: false,
      textures,
    };
  }

  // bruno
  const frontis = makeLayered(FRONTIS_W, FRONTIS_H, FRONTIS_TEX_W, FRONTIS_TEX_H, (ctx) => brunoFrontisPaint(ctx), false);
  const left = makeLayered(LEFT_W, LEFT_H, LEFT_TEX_W, LEFT_TEX_H, (ctx) => brunoLeftPaint(ctx), false);
  const floor = makeLayered(FLOOR_W, FLOOR_H, FLOOR_TEX_W, FLOOR_TEX_H, (ctx) => brunoFloorPaint(ctx), false);
  keep(frontis.map);
  keep(left.map);
  keep(floor.map);
  return {
    frontisMap: frontis.map,
    frontisGlow: null,
    leftMap: left.map,
    leftGlow: null,
    floorMap: floor.map,
    floorGlow: null,
    groundMap: ground,
    groundColor: '#ffffff',
    lineColor: '#fde047',
    boundaryColor: '#facc15',
    numberColor: '#fde68a',
    chapaTint: '#a3a36f',
    chapaEmissive: null,
    curbColor: '#5b5a46',
    fenceTint: '#b4bda5',
    floodColor: '#fff1c2',
    neonK: { morning: 1, golden: 1, night: 1, rain: 1, snow: 1 },
    useStucco: true,
    dashedLines: true,
    textures,
  };
}
