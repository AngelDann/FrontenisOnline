import type { ShotQuality } from '@frontenis/shared';
import * as THREE from 'three';
import type { GraphicsQuality, LightingPreset } from '../lib/storage';
import { createSoftGlowTexture } from './ProceduralTextures';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  startSize: number;
  endSize: number;
  startAlpha: number;
}

class ParticlePool {
  public readonly points: THREE.Points;
  private slots: ParticleSlot[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private sizeAttr: THREE.BufferAttribute;
  private alphaAttr: THREE.BufferAttribute;
  private cursor = 0;
  private activeCount = 0;
  private colorsDirty = false;
  private capacity: number;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;

  constructor(capacity: number, texture: THREE.Texture, additive: boolean) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);

    for (let i = 0; i < capacity; i++) {
      this.slots.push({
        active: false,
        life: 0,
        maxLife: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        drag: 1,
        startSize: 0.2,
        endSize: 0.05,
        startAlpha: 0,
      });
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('aColor', this.colAttr);
    this.geometry.setAttribute('aSize', this.sizeAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: texture },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (280.0 / max(-mvPosition.z, 0.5));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec4 tex = texture2D(uTex, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a <= 0.004) discard;
          gl_FragColor = vec4(vColor * tex.rgb, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  public hasActive(): boolean {
    return this.activeCount > 0;
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.Color,
    maxLife: number,
    startSize: number,
    endSize: number,
    startAlpha: number,
    gravity: number,
    drag: number,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const s = this.slots[i];
    if (!s.active) this.activeCount += 1;
    s.active = true;
    s.life = 0;
    s.maxLife = maxLife;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.gravity = gravity;
    s.drag = drag;
    s.startSize = startSize;
    s.endSize = endSize;
    s.startAlpha = startAlpha;

    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.colors[i3] = color.r;
    this.colors[i3 + 1] = color.g;
    this.colors[i3 + 2] = color.b;
    this.sizes[i] = startSize;
    this.alphas[i] = startAlpha;
    this.colorsDirty = true;
    this.points.visible = true;
  }

  public update(dt: number): void {
    if (this.activeCount === 0) {
      this.points.visible = false;
      return;
    }

    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) continue;

      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        this.activeCount -= 1;
        continue;
      }

      const t = s.life / s.maxLife;
      const damp = Math.pow(s.drag, dt * 60);
      s.vx *= damp;
      s.vy = s.vy * damp + s.gravity * dt;
      s.vz *= damp;

      const i3 = i * 3;
      this.positions[i3] += s.vx * dt;
      this.positions[i3 + 1] = Math.max(0.02, this.positions[i3 + 1] + s.vy * dt);
      this.positions[i3 + 2] += s.vz * dt;

      this.sizes[i] = s.startSize + (s.endSize - s.startSize) * t;
      this.alphas[i] = s.startAlpha * (1 - t * t);
    }

    this.posAttr.needsUpdate = true;
    if (this.colorsDirty) {
      this.colAttr.needsUpdate = true;
      this.colorsDirty = false;
    }
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.points.visible = this.activeCount > 0;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class ParticleSystem {
  public readonly group = new THREE.Group();
  private dustPool: ParticlePool;
  private sparkPool: ParticlePool;
  private motePoints: THREE.Points;
  private moteGeo: THREE.BufferGeometry;
  private moteMat: THREE.ShaderMaterial;
  private rainMesh: THREE.Mesh;
  private rainGeo: THREE.BufferGeometry;
  private rainMat: THREE.ShaderMaterial;
  private rainSplashMesh: THREE.Mesh;
  private rainSplashGeo: THREE.BufferGeometry;
  private rainSplashMat: THREE.ShaderMaterial;
  private snowPoints: THREE.Points;
  private snowGeo: THREE.BufferGeometry;
  private snowMat: THREE.ShaderMaterial;
  private glowTex: THREE.CanvasTexture;
  private enabled = true;
  private quality: GraphicsQuality = 'high';
  private activePreset: LightingPreset = 'golden';
  private tempColor = new THREE.Color();
  private tempNormal = new THREE.Vector3();

  private readonly moteCount = 140;
  private readonly rainCount = 1150;
  private readonly rainSplashCount = 160;
  private readonly snowCount = 1050;

  constructor(scene: THREE.Scene) {
    this.glowTex = createSoftGlowTexture(128);
    this.dustPool = new ParticlePool(360, this.glowTex, false);
    this.sparkPool = new ParticlePool(280, this.glowTex, true);

    this.group.add(this.dustPool.points);
    this.group.add(this.sparkPool.points);

    // Ambient floating sun-motes animated 100% on GPU via uTime (0 CPU, 0 buffer uploads/frame)
    const motePositions = new Float32Array(this.moteCount * 3);
    const motePhases = new Float32Array(this.moteCount);
    const moteSizes = new Float32Array(this.moteCount);
    const moteAlphas = new Float32Array(this.moteCount);

    for (let i = 0; i < this.moteCount; i++) {
      motePositions[i * 3] = Math.random() * 18;
      motePositions[i * 3 + 1] = 0.6 + Math.random() * 8.9;
      motePositions[i * 3 + 2] = 0.5 + Math.random() * 37.5;
      motePhases[i] = Math.random() * Math.PI * 2;
      moteSizes[i] = 0.14 + Math.random() * 0.24;
      moteAlphas[i] = 0.18 + Math.random() * 0.3;
    }

    this.moteGeo = new THREE.BufferGeometry();
    this.moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    this.moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhases, 1));
    this.moteGeo.setAttribute('aSize', new THREE.BufferAttribute(moteSizes, 1));
    this.moteGeo.setAttribute('aAlpha', new THREE.BufferAttribute(moteAlphas, 1));

    this.moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: this.glowTex },
        uColor: { value: new THREE.Color('#ffe0a3') },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute float aPhase;
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec3 p = position;
          p.x += sin(uTime * 0.35 + aPhase) * 0.55;
          p.y += sin(uTime * 0.24 + aPhase * 1.7) * 0.42;
          p.z += cos(uTime * 0.28 + aPhase * 1.3) * 0.55;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * (240.0 / max(-mv.z, 1.0));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec4 t = texture2D(uTex, gl_PointCoord);
          float a = t.a * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.motePoints = new THREE.Points(this.moteGeo, this.moteMat);
    this.motePoints.frustumCulled = false;
    this.motePoints.userData.skipGtao = true;
    this.group.add(this.motePoints);

    // 100% GPU-animated rain streaks (camera-billboarded slanted quads, 0 CPU/frame)
    const rainVerts = this.rainCount * 4;
    const rainPositions = new Float32Array(rainVerts * 3);
    const rainCorners = new Float32Array(rainVerts * 2);
    const rainParams = new Float32Array(rainVerts * 4);
    const rainIndices = new Uint32Array(this.rainCount * 6);
    const quadCorners: ReadonlyArray<[number, number]> = [
      [-0.5, 0],
      [0.5, 0],
      [0.5, 1],
      [-0.5, 1],
    ];
    for (let i = 0; i < this.rainCount; i++) {
      const ox = -10 + Math.random() * 38;
      const oy = Math.random() * 18;
      const oz = -6 + Math.random() * 54;
      const speed = 15.5 + Math.random() * 6.5;
      const phase = Math.random();
      const length = 0.52 + Math.random() * 0.44;
      const width = 0.015 + Math.random() * 0.012;
      const vBase = i * 4;
      for (let c = 0; c < 4; c++) {
        const vi = vBase + c;
        rainPositions[vi * 3] = ox;
        rainPositions[vi * 3 + 1] = oy;
        rainPositions[vi * 3 + 2] = oz;
        rainCorners[vi * 2] = quadCorners[c][0];
        rainCorners[vi * 2 + 1] = quadCorners[c][1];
        rainParams[vi * 4] = speed;
        rainParams[vi * 4 + 1] = phase;
        rainParams[vi * 4 + 2] = length;
        rainParams[vi * 4 + 3] = width;
      }
      const iBase = i * 6;
      rainIndices[iBase] = vBase;
      rainIndices[iBase + 1] = vBase + 1;
      rainIndices[iBase + 2] = vBase + 2;
      rainIndices[iBase + 3] = vBase;
      rainIndices[iBase + 4] = vBase + 2;
      rainIndices[iBase + 5] = vBase + 3;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    this.rainGeo.setAttribute('aCorner', new THREE.BufferAttribute(rainCorners, 2));
    this.rainGeo.setAttribute('aParams', new THREE.BufferAttribute(rainParams, 4));
    this.rainGeo.setIndex(new THREE.BufferAttribute(rainIndices, 1));
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#cfe8ff') },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec2 aCorner;
        attribute vec4 aParams;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          float speed = aParams.x;
          float phase = aParams.y;
          float len = aParams.z;
          float width = aParams.w;

          const float BOX_H = 18.0;
          const vec3 WIND_SLANT = vec3(-0.14, -1.0, 0.09);
          vec3 fallDir = normalize(WIND_SLANT);

          float y = mod(position.y - uTime * speed + phase * BOX_H, BOX_H);
          float fallen = BOX_H - y;
          vec3 basePos = vec3(
            position.x + fallen * WIND_SLANT.x,
            y,
            position.z + fallen * WIND_SLANT.z
          );

          vec3 toCam = cameraPosition - basePos;
          float camDist = length(toCam);
          vec3 viewDir = toCam / max(camDist, 0.001);
          vec3 right = cross(fallDir, viewDir);
          float rLen = length(right);
          right = rLen > 0.001 ? right / rLen : vec3(1.0, 0.0, 0.0);

          vec3 wp = basePos - fallDir * (aCorner.y * len) + right * (aCorner.x * width);
          vUv = vec2(aCorner.x + 0.5, aCorner.y);

          float topFade = smoothstep(BOX_H, BOX_H - 2.6, y);
          float groundFade = smoothstep(0.0, 0.35, y);
          float nearFade = smoothstep(0.95, 2.7, camDist);
          float farFade = smoothstep(58.0, 24.0, camDist);
          vAlpha = topFade * groundFade * nearFade * farFade;

          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.008) discard;
          float edgeX = 1.0 - abs(vUv.x - 0.5) * 2.0;
          edgeX = pow(max(edgeX, 0.0), 1.45);
          float tail = smoothstep(0.0, 0.14, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 1.35);
          float a = edgeX * tail * vAlpha * 0.48;
          if (a <= 0.006) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rainMesh = new THREE.Mesh(this.rainGeo, this.rainMat);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainMesh.userData.skipGtao = true;
    this.group.add(this.rainMesh);

    // 100% GPU-animated floor splash ripples for rain
    const splashVerts = this.rainSplashCount * 4;
    const splashPositions = new Float32Array(splashVerts * 3);
    const splashCorners = new Float32Array(splashVerts * 2);
    const splashParams = new Float32Array(splashVerts * 3);
    const splashIndices = new Uint32Array(this.rainSplashCount * 6);
    const splashQuad: ReadonlyArray<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let i = 0; i < this.rainSplashCount; i++) {
      const cx = 0.25 + Math.random() * 14.1;
      const cz = 0.4 + Math.random() * 39.8;
      const phase = Math.random();
      const duration = 0.55 + Math.random() * 0.55;
      const maxRadius = 0.18 + Math.random() * 0.22;
      const vBase = i * 4;
      for (let c = 0; c < 4; c++) {
        const vi = vBase + c;
        splashPositions[vi * 3] = cx;
        splashPositions[vi * 3 + 1] = 0.016;
        splashPositions[vi * 3 + 2] = cz;
        splashCorners[vi * 2] = splashQuad[c][0];
        splashCorners[vi * 2 + 1] = splashQuad[c][1];
        splashParams[vi * 3] = phase;
        splashParams[vi * 3 + 1] = duration;
        splashParams[vi * 3 + 2] = maxRadius;
      }
      const iBase = i * 6;
      splashIndices[iBase] = vBase;
      splashIndices[iBase + 1] = vBase + 1;
      splashIndices[iBase + 2] = vBase + 2;
      splashIndices[iBase + 3] = vBase;
      splashIndices[iBase + 4] = vBase + 2;
      splashIndices[iBase + 5] = vBase + 3;
    }
    this.rainSplashGeo = new THREE.BufferGeometry();
    this.rainSplashGeo.setAttribute('position', new THREE.BufferAttribute(splashPositions, 3));
    this.rainSplashGeo.setAttribute('aCorner', new THREE.BufferAttribute(splashCorners, 2));
    this.rainSplashGeo.setAttribute('aParams', new THREE.BufferAttribute(splashParams, 3));
    this.rainSplashGeo.setIndex(new THREE.BufferAttribute(splashIndices, 1));
    this.rainSplashMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#d8eeff') },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec2 aCorner;
        attribute vec3 aParams;
        varying vec2 vLocal;
        varying float vT;
        varying float vFade;
        void main() {
          float phase = aParams.x;
          float duration = aParams.y;
          float maxR = aParams.z;
          float t = fract(uTime / duration + phase);
          float radius = mix(0.03, maxR, pow(t, 0.72));
          vec3 wp = position + vec3(aCorner.x * radius, 0.0, aCorner.y * radius);
          float camDist = length(cameraPosition - wp);
          vLocal = aCorner;
          vT = t;
          vFade = smoothstep(42.0, 14.0, camDist);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying vec2 vLocal;
        varying float vT;
        varying float vFade;
        void main() {
          float r = length(vLocal);
          if (r > 1.0 || vFade <= 0.01) discard;
          float ring = smoothstep(0.56, 0.82, r) * (1.0 - smoothstep(0.84, 1.0, r));
          float dotPop = (1.0 - smoothstep(0.0, 0.24, r)) * (1.0 - smoothstep(0.0, 0.28, vT));
          float env = sin(vT * 3.14159265) * (1.0 - vT * 0.45);
          float a = (ring * 0.36 + dotPop * 0.42) * env * vFade;
          if (a <= 0.006) discard;
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.rainSplashMesh = new THREE.Mesh(this.rainSplashGeo, this.rainSplashMat);
    this.rainSplashMesh.frustumCulled = false;
    this.rainSplashMesh.visible = false;
    this.rainSplashMesh.userData.skipGtao = true;
    this.group.add(this.rainSplashMesh);

    // 100% GPU-animated falling snowflakes (gentle swirl + crystalline sparkle, 0 CPU/frame)
    const snowPositions = new Float32Array(this.snowCount * 3);
    const snowParams = new Float32Array(this.snowCount * 4);
    for (let i = 0; i < this.snowCount; i++) {
      snowPositions[i * 3] = -10 + Math.random() * 38;
      snowPositions[i * 3 + 1] = Math.random() * 17;
      snowPositions[i * 3 + 2] = -6 + Math.random() * 54;
      snowParams[i * 4] = 1.15 + Math.random() * 1.35; // fall speed
      snowParams[i * 4 + 1] = Math.random() * Math.PI * 2; // phase
      snowParams[i * 4 + 2] = 0.11 + Math.random() * 0.13; // size
      snowParams[i * 4 + 3] = 0.35 + Math.random() * 0.65; // sway amp
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    this.snowGeo.setAttribute('aParams', new THREE.BufferAttribute(snowParams, 4));
    this.snowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec4 aParams;
        varying float vAlpha;
        varying float vPhase;
        void main() {
          float speed = aParams.x;
          float phase = aParams.y;
          float size = aParams.z;
          float sway = aParams.w;

          const float BOX_H = 17.0;
          float y = mod(position.y - uTime * speed + phase * 2.7, BOX_H);
          float x = mod(position.x + 10.0 - uTime * 0.55 + sin(uTime * 0.78 + phase) * sway, 38.0) - 10.0;
          float z = mod(position.z + 6.0 + uTime * 0.32 + cos(uTime * 0.64 + phase * 1.37) * sway, 54.0) - 6.0;

          vec3 wp = vec3(x, y, z);
          float camDist = length(cameraPosition - wp);
          float topFade = smoothstep(BOX_H, BOX_H - 2.4, y);
          float groundFade = smoothstep(0.0, 0.35, y);
          float nearFade = smoothstep(1.1, 2.8, camDist);
          float farFade = smoothstep(56.0, 22.0, camDist);
          vAlpha = topFade * groundFade * nearFade * farFade;
          vPhase = phase;

          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_PointSize = clamp(size * (240.0 / max(-mv.z, 0.8)), 1.6, 20.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vPhase;
        void main() {
          if (vAlpha <= 0.008) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float ang = atan(uv.y, uv.x);
          float crystal = 0.88 + 0.12 * cos(ang * 6.0 + vPhase);
          float soft = smoothstep(0.5 * crystal, 0.08, d);
          float a = soft * vAlpha * 0.88;
          if (a <= 0.008) discard;
          vec3 col = mix(vec3(0.84, 0.93, 1.0), vec3(1.0, 1.0, 1.0), smoothstep(0.38, 0.04, d));
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(this.snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.snowPoints.userData.skipGtao = true;
    this.group.add(this.snowPoints);

    scene.add(this.group);
  }

  private syncVisibility(): void {
    const isPerf = this.quality === 'performance';
    this.dustPool.points.visible = !isPerf && this.dustPool.hasActive();
    this.sparkPool.points.visible = !isPerf && this.sparkPool.hasActive();
    this.motePoints.visible = !isPerf && this.activePreset !== 'rain' && this.activePreset !== 'snow';
    this.rainMesh.visible = this.activePreset === 'rain';
    this.rainSplashMesh.visible = !isPerf && this.activePreset === 'rain';
    this.snowPoints.visible = this.activePreset === 'snow';
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const scale = quality === 'performance' ? 0.22 : quality === 'medium' ? 0.55 : 1.0;
    this.rainGeo.setDrawRange(0, Math.round(this.rainCount * scale) * 6);
    this.rainSplashGeo.setDrawRange(0, Math.round(this.rainSplashCount * scale) * 6);
    this.snowGeo.setDrawRange(0, Math.round(this.snowCount * scale));
    this.syncVisibility();
  }

  public setLightingPreset(preset: LightingPreset): void {
    this.activePreset = preset;
    if (preset === 'morning') {
      this.moteMat.uniforms.uColor.value.set('#f8fbff');
    } else if (preset === 'night') {
      this.moteMat.uniforms.uColor.value.set('#c4e0ff');
    } else {
      this.moteMat.uniforms.uColor.value.set('#ffe0a3');
    }
    this.syncVisibility();
  }

  public emitWallImpact(
    x: number,
    y: number,
    z: number,
    normal: THREE.Vector3,
    intensity = 0.7,
    isChapa = false,
  ): void {
    if (!this.enabled || this.quality === 'performance') return;
    this.tempNormal.copy(normal).normalize();

    if (isChapa) {
      // Metallic gold/orange sparks bursting off the chapa
      for (let i = 0; i < 26; i++) {
        const spreadX = (Math.random() - 0.5) * 7.5;
        const spreadY = 1.0 + Math.random() * 5.8;
        const spreadZ = (Math.random() - 0.5) * 7.5;
        const vx = this.tempNormal.x * (3.5 + Math.random() * 6.0) + spreadX;
        const vy = this.tempNormal.y * 2.5 + spreadY;
        const vz = this.tempNormal.z * (3.5 + Math.random() * 6.0) + spreadZ;
        this.tempColor.set(i % 2 === 0 ? '#fde047' : '#ff6b1a');
        this.sparkPool.spawn(
          x + this.tempNormal.x * 0.08,
          Math.max(0.15, y),
          z + this.tempNormal.z * 0.08,
          vx,
          vy,
          vz,
          this.tempColor,
          0.35 + Math.random() * 0.4,
          0.22 + Math.random() * 0.14,
          0.03,
          0.95,
          -14.5,
          0.96,
        );
      }
      // Subtle dust puff
      for (let i = 0; i < 10; i++) {
        this.tempColor.set('#fef3c7');
        this.dustPool.spawn(
          x + this.tempNormal.x * 0.1,
          Math.max(0.2, y),
          z + this.tempNormal.z * 0.1,
          this.tempNormal.x * (0.8 + Math.random() * 1.8) + (Math.random() - 0.5) * 2.2,
          Math.random() * 1.8,
          this.tempNormal.z * (0.8 + Math.random() * 1.8) + (Math.random() - 0.5) * 2.2,
          this.tempColor,
          0.45 + Math.random() * 0.35,
          0.38,
          1.25,
          0.38,
          -1.2,
          0.93,
        );
      }
      return;
    }

    // Chalk / stucco dust cloud expanding off the wall
    const dustCount = Math.round(12 + intensity * 8);
    for (let i = 0; i < dustCount; i++) {
      this.tempColor.set(i % 3 === 0 ? '#d9f99d' : '#e2e8f0');
      const speed = 1.2 + Math.random() * 2.8 * (0.6 + intensity);
      this.dustPool.spawn(
        x + this.tempNormal.x * 0.1,
        Math.max(0.2, y),
        z + this.tempNormal.z * 0.1,
        this.tempNormal.x * speed + (Math.random() - 0.5) * 2.6,
        (Math.random() - 0.3) * 2.4,
        this.tempNormal.z * speed + (Math.random() - 0.5) * 2.6,
        this.tempColor,
        0.38 + Math.random() * 0.36,
        0.28 + Math.random() * 0.22,
        1.15 + Math.random() * 0.45,
        0.32 + intensity * 0.16,
        -1.6,
        0.92,
      );
    }

    // Subtle lime rubber flecks
    for (let i = 0; i < 8; i++) {
      this.tempColor.set('#d9ff3f');
      this.sparkPool.spawn(
        x + this.tempNormal.x * 0.08,
        Math.max(0.2, y),
        z + this.tempNormal.z * 0.08,
        this.tempNormal.x * (2.5 + Math.random() * 4.0) + (Math.random() - 0.5) * 3.8,
        0.6 + Math.random() * 3.0,
        this.tempNormal.z * (2.5 + Math.random() * 4.0) + (Math.random() - 0.5) * 3.8,
        this.tempColor,
        0.22 + Math.random() * 0.2,
        0.16,
        0.04,
        0.72,
        -9.5,
        0.95,
      );
    }
  }

  public emitFloorBounce(x: number, z: number, intensity = 0.6): void {
    if (!this.enabled || this.quality === 'performance') return;
    const count = Math.round(10 + intensity * 6);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = (1.1 + Math.random() * 2.1) * (0.6 + intensity * 0.7);
      if (this.activePreset === 'rain') {
        this.tempColor.set(i % 2 === 0 ? '#7dd3fc' : '#e0f2fe');
      } else if (this.activePreset === 'snow') {
        this.tempColor.set(i % 3 === 0 ? '#dbeafe' : '#ffffff');
      } else {
        this.tempColor.set(i % 4 === 0 ? '#bae6fd' : '#e2e8f0');
      }
      this.dustPool.spawn(
        x + Math.cos(ang) * 0.08,
        0.06,
        z + Math.sin(ang) * 0.08,
        Math.cos(ang) * spd,
        0.4 + Math.random() * 1.1,
        Math.sin(ang) * spd,
        this.tempColor,
        0.34 + Math.random() * 0.28,
        0.22 + Math.random() * 0.16,
        0.92 + Math.random() * 0.35,
        0.28 + intensity * 0.14,
        -2.2,
        0.91,
      );
    }
  }

  public emitRacketHit(
    x: number,
    y: number,
    z: number,
    quality: ShotQuality,
    effectActive: boolean,
  ): void {
    if (!this.enabled || this.quality === 'performance') return;
    const isSmash = quality === 'remate';
    const isPerfect = quality === 'perfecto';
    const count = isSmash ? 34 : isPerfect ? 24 : quality === 'bueno' ? 16 : 10;

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI;
      const spd = (isSmash ? 4.0 : isPerfect ? 3.0 : 2.0) + Math.random() * (isSmash ? 5.5 : 3.2);
      const vx = Math.cos(theta) * Math.cos(phi) * spd;
      const vy = Math.sin(phi) * spd + 0.8;
      const vz = Math.sin(theta) * Math.cos(phi) * spd;

      if (isSmash) {
        this.tempColor.set(i % 2 === 0 ? '#facc15' : '#ff4500');
      } else if (isPerfect) {
        this.tempColor.set(i % 2 === 0 ? '#38bdf8' : '#c084fc');
      } else if (effectActive) {
        this.tempColor.set(i % 2 === 0 ? '#67e8f9' : '#e0f2fe');
      } else {
        this.tempColor.set(i % 2 === 0 ? '#d9ff3f' : '#fef08a');
      }

      this.sparkPool.spawn(
        x,
        Math.max(0.25, y),
        z,
        vx,
        vy,
        vz,
        this.tempColor,
        (isSmash ? 0.42 : 0.28) + Math.random() * 0.22,
        isSmash ? 0.26 + Math.random() * 0.14 : 0.18 + Math.random() * 0.1,
        0.02,
        isSmash ? 0.96 : 0.8,
        -6.0,
        0.93,
      );
    }

    // Fine chalk burst
    const dustN = isSmash ? 10 : 5;
    for (let i = 0; i < dustN; i++) {
      this.tempColor.set('#f8fafc');
      this.dustPool.spawn(
        x,
        Math.max(0.25, y),
        z,
        (Math.random() - 0.5) * 2.4,
        (Math.random() - 0.2) * 1.8,
        (Math.random() - 0.5) * 2.4,
        this.tempColor,
        0.35 + Math.random() * 0.2,
        0.24,
        0.88,
        0.22,
        -0.5,
        0.92,
      );
    }
  }

  public emitJumpDust(x: number, z: number, isLanding: boolean): void {
    if (!this.enabled || this.quality === 'performance') return;
    const count = isLanding ? 20 : 14;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const spd = isLanding ? 1.4 + Math.random() * 2.4 : 0.9 + Math.random() * 1.5;
      if (this.activePreset === 'rain') {
        this.tempColor.set(i % 2 === 0 ? '#bae6fd' : '#e0f2fe');
      } else if (this.activePreset === 'snow') {
        this.tempColor.set(i % 3 === 0 ? '#dbeafe' : '#ffffff');
      } else {
        this.tempColor.set(isLanding ? (i % 3 === 0 ? '#fed7aa' : '#e2e8f0') : '#e0f2fe');
      }
      this.dustPool.spawn(
        x + Math.cos(ang) * (isLanding ? 0.22 : 0.14),
        0.06,
        z + Math.sin(ang) * (isLanding ? 0.22 : 0.14),
        Math.cos(ang) * spd,
        isLanding ? 0.3 + Math.random() * 0.95 : 0.8 + Math.random() * 1.4,
        Math.sin(ang) * spd,
        this.tempColor,
        isLanding ? 0.42 + Math.random() * 0.26 : 0.34 + Math.random() * 0.2,
        isLanding ? 0.28 : 0.2,
        isLanding ? 1.05 : 0.72,
        isLanding ? 0.32 : 0.24,
        -1.6,
        0.91,
      );
    }
  }

  public emitFootstepDust(
    x: number,
    z: number,
    vx: number,
    vz: number,
    sprinting: boolean,
  ): void {
    if (!this.enabled || this.quality === 'performance') return;
    const count = sprinting ? 6 : 3;
    const speed = Math.max(0.1, Math.hypot(vx, vz));
    const bx = -vx / speed;
    const bz = -vz / speed;

    for (let i = 0; i < count; i++) {
      this.tempColor.set(
        this.activePreset === 'rain'
          ? '#7dd3fc'
          : this.activePreset === 'snow'
            ? '#ffffff'
            : '#dbeafe',
      );
      this.dustPool.spawn(
        x + (Math.random() - 0.5) * 0.34,
        0.05,
        z + (Math.random() - 0.5) * 0.34,
        bx * (0.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.0,
        0.25 + Math.random() * (sprinting ? 0.85 : 0.45),
        bz * (0.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.0,
        this.tempColor,
        0.32 + Math.random() * 0.24,
        sprinting ? 0.24 : 0.18,
        sprinting ? 0.78 : 0.56,
        sprinting ? 0.22 : 0.14,
        -0.8,
        0.92,
      );
    }
  }

  public update(dt: number, elapsedTime: number): void {
    if (!this.enabled) return;
    if (this.quality !== 'performance') {
      this.dustPool.update(dt);
      this.sparkPool.update(dt);
    }
    if (this.motePoints.visible) {
      this.moteMat.uniforms.uTime.value = elapsedTime;
    }
    if (this.rainMesh.visible) {
      this.rainMat.uniforms.uTime.value = elapsedTime;
      if (this.rainSplashMesh.visible) {
        this.rainSplashMat.uniforms.uTime.value = elapsedTime;
      }
    }
    if (this.snowPoints.visible) {
      this.snowMat.uniforms.uTime.value = elapsedTime;
    }
  }

  public dispose(): void {
    this.dustPool.dispose();
    this.sparkPool.dispose();
    this.moteGeo.dispose();
    this.moteMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.rainSplashGeo.dispose();
    this.rainSplashMat.dispose();
    this.snowGeo.dispose();
    this.snowMat.dispose();
  }
}
