import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GpuTier } from '../lib/gpuInfo';
import type { GraphicsQuality, LightingPreset } from '../lib/storage';

const CinematicGradeShader = {
  name: 'CinematicGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uSprintBlur: { value: 0 },
    uCameraVel: { value: new THREE.Vector2(0, 0) },
    uImpactKick: { value: 0 },
    uTime: { value: 0 },
    uGradeStrength: { value: 1.0 },
    uShadowTint: { value: new THREE.Vector3(0.95, 0.98, 1.05) },
    uHighlightTint: { value: new THREE.Vector3(1.06, 1.01, 0.93) },
    uSaturation: { value: 1.09 },
    uVignetteStrength: { value: 0.18 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSprintBlur;
    uniform vec2 uCameraVel;
    uniform float uImpactKick;
    uniform float uTime;
    uniform float uGradeStrength;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uSaturation;
    uniform float uVignetteStrength;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 fromCenter = vUv - 0.5;
      float dist = length(fromCenter);
      float radialMask = smoothstep(0.16, 0.68, dist);

      float camVelLen = length(uCameraVel);
      bool doBlur = uSprintBlur > 0.005 || camVelLen > 0.002 || uImpactKick > 0.005;

      vec3 col;
      if (doBlur) {
        vec2 radialDir = dist > 0.0001 ? fromCenter / dist : vec2(0.0);
        vec2 blurVec = radialDir * radialMask * (uSprintBlur * 0.028 + uImpactKick * 0.020)
                     + uCameraVel * 0.55;

        // Clamp max blur travel for clean sharpness
        float bLen = length(blurVec);
        if (bLen > 0.042) {
          blurVec *= 0.042 / bLen;
        }

        // 8 single-tap samples (down from 24 taps) + optional 2-tap chromatic fringe
        vec3 accum = vec3(0.0);
        float totalW = 0.0;
        for (int i = 0; i < 8; i++) {
          float fi = float(i) / 7.0 - 0.5;
          float w = 1.0 - abs(fi) * 0.85;
          vec2 suv = clamp(vUv + blurVec * fi, vec2(0.001), vec2(0.999));
          accum += texture2D(tDiffuse, suv).rgb * w;
          totalW += w;
        }
        col = accum / totalW;

        float ca = (uImpactKick * 0.0025 + uSprintBlur * 0.0012) * radialMask;
        if (ca > 0.00015) {
          vec2 caOff = radialDir * ca;
          float rShift = texture2D(tDiffuse, clamp(vUv + caOff, vec2(0.001), vec2(0.999))).r;
          float bShift = texture2D(tDiffuse, clamp(vUv - caOff, vec2(0.001), vec2(0.999))).b;
          col.r = mix(col.r, rShift, 0.65);
          col.b = mix(col.b, bShift, 0.65);
        }
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      if (uGradeStrength > 0.01) {
        vec3 graded = col;

        // Gentle filmic S-curve contrast
        vec3 sCurve = graded * graded * (3.0 - 2.0 * graded);
        graded = mix(graded, sCurve, 0.10);

        // Split-toning driven by active lighting preset
        float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
        graded *= mix(uShadowTint, uHighlightTint, smoothstep(0.18, 0.82, luma));

        // Natural vibrance / saturation boost
        float gLuma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
        graded = mix(vec3(gLuma), graded, uSaturation);

        // Soft cinematic vignette
        float vig = smoothstep(0.96, 0.32, length(fromCenter * vec2(1.15, 1.0)));
        graded = mix(graded * (1.0 - uVignetteStrength), graded, vig);

        // Micro animated film grain
        float grain = (hash12(vUv * 820.0 + fract(uTime * 17.3) * 100.0) - 0.5) * 0.014;
        graded += grain;

        col = clamp(mix(col, graded, uGradeStrength), 0.0, 1.0);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface PostProcessingParams {
  sprintBlur: number;
  cameraVelX: number;
  cameraVelY: number;
  impactKick: number;
  time: number;
}

export class PostProcessingPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private width: number;
  private height: number;
  private pixelRatio: number;

  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private renderPass: RenderPass | null = null;
  private gtaoPass: GTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private gradePass: ShaderPass | null = null;

  private useComposer = false;
  private quality: GraphicsQuality = 'medium';
  private gpuTier: GpuTier = 'unknown';
  private gtaoScale = 0.5;
  private preset: LightingPreset = 'golden';

  // Cached skip-list for GTAO so we never traverse the whole scene every frame
  private gtaoSkipCandidates: THREE.Object3D[] = [];
  private gtaoHidden: THREE.Object3D[] = [];
  private gtaoCacheDirty = true;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    initialQuality: GraphicsQuality = 'medium',
    initialGpuTier: GpuTier = 'unknown',
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = renderer.getPixelRatio();
    this.gpuTier = initialGpuTier;
    this.setQuality(initialQuality, initialGpuTier);
  }

  public invalidateGtaoCache(): void {
    this.gtaoCacheDirty = true;
  }

  private rebuildGtaoSkipCandidates(): void {
    this.gtaoSkipCandidates.length = 0;
    this.scene.traverse((obj) => {
      const skipFlag = Boolean(obj.userData?.skipGtao);
      const isSprite = obj instanceof THREE.Sprite;
      let isNonDepthTransparent = false;
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        if (!Array.isArray(mat) && mat && mat.transparent && mat.depthWrite === false) {
          isNonDepthTransparent = true;
        }
      }
      if (skipFlag || isSprite || isNonDepthTransparent) {
        this.gtaoSkipCandidates.push(obj);
      }
    });
    this.gtaoCacheDirty = false;
  }

  private disposeComposer(): void {
    this.gtaoPass?.dispose?.();
    this.bloomPass?.dispose?.();
    this.outputPass?.dispose?.();
    this.gradePass?.dispose?.();
    this.renderTarget?.dispose();
    this.composer?.dispose?.();
    this.gtaoPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this.gradePass = null;
    this.renderPass = null;
    this.renderTarget = null;
    this.composer = null;
    this.gtaoSkipCandidates.length = 0;
    this.gtaoHidden.length = 0;
  }

  private buildComposer(withGtao: boolean): void {
    this.disposeComposer();

    const w = this.width;
    const h = this.height;
    const isDedicated = this.gpuTier === 'dedicated';
    const halfW = Math.max(1, Math.floor(w * 0.5));
    const halfH = Math.max(1, Math.floor(h * 0.5));
    this.gtaoScale = isDedicated ? 0.75 : 0.5;
    const gtaoW = Math.max(1, Math.floor(w * this.gtaoScale));
    const gtaoH = Math.max(1, Math.floor(h * this.gtaoScale));

    // MSAA real en WebGL2 para EffectComposer (antes 'high' tenía samples: 0 y anulaba antialias)
    let samples = 0;
    if (this.renderer.capabilities.isWebGL2) {
      const capMax = this.renderer.capabilities.maxSamples || 0;
      const desired = isDedicated ? 4 : 2;
      samples = Math.min(capMax, desired);
    }

    this.renderTarget = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples,
    });

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    if (withGtao) {
      // GTAO escalado: 0.75x + 12 muestras en GPU dedicada, 0.5x + 8 muestras en integradas
      const gtaoPass = new GTAOPass(this.scene, this.camera, gtaoW, gtaoH);
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = 0.58;
      gtaoPass.updateGtaoMaterial({
        radius: 0.62,
        distanceExponent: 1.8,
        thickness: 1.15,
        scale: 1.0,
        samples: isDedicated ? 12 : 8,
      });

      const origOverrideVis = gtaoPass.overrideVisibility.bind(gtaoPass);
      const origRestoreVis = gtaoPass.restoreVisibility.bind(gtaoPass);
      gtaoPass.overrideVisibility = () => {
        origOverrideVis();
        if (this.gtaoCacheDirty) {
          this.rebuildGtaoSkipCandidates();
        }
        this.gtaoHidden.length = 0;
        for (let i = 0; i < this.gtaoSkipCandidates.length; i++) {
          const obj = this.gtaoSkipCandidates[i];
          if (obj.visible) {
            this.gtaoHidden.push(obj);
            obj.visible = false;
          }
        }
      };
      gtaoPass.restoreVisibility = () => {
        for (let i = 0; i < this.gtaoHidden.length; i++) {
          this.gtaoHidden[i].visible = true;
        }
        this.gtaoHidden.length = 0;
        origRestoreVis();
      };

      this.gtaoPass = gtaoPass;
      this.gtaoCacheDirty = true;
      this.composer.addPass(gtaoPass);
    }

    // Half-resolution Bloom: soft glow is visually identical at 0.5x with ~75% less fill-rate
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(halfW, halfH), 0.30, 0.50, 0.90);
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.gradePass);

    this.applyPresetUniforms();
  }

  public setQuality(quality: GraphicsQuality, gpuTier: GpuTier = this.gpuTier): void {
    const prevQuality = this.quality;
    const prevTier = this.gpuTier;
    this.quality = quality;
    this.gpuTier = gpuTier;

    if (quality === 'medium' || quality === 'performance') {
      this.useComposer = false;
      // Release all offscreen FBOs so integrated GPUs reclaim VRAM/RAM immediately
      this.disposeComposer();
      return;
    }

    this.useComposer = true;
    const needGtao = quality === 'ultra';
    const hasGtao = this.gtaoPass !== null;
    if (!this.composer || prevQuality !== quality || prevTier !== gpuTier || hasGtao !== needGtao) {
      this.buildComposer(needGtao);
    }
  }

  public getQuality(): GraphicsQuality {
    return this.quality;
  }

  private applyPresetUniforms(): void {
    if (!this.bloomPass || !this.gradePass) return;
    const u = this.gradePass.uniforms;
    if (this.preset === 'morning') {
      this.bloomPass.strength = 0.20;
      this.bloomPass.radius = 0.42;
      this.bloomPass.threshold = 0.96;
      u.uShadowTint.value.set(0.97, 0.99, 1.03);
      u.uHighlightTint.value.set(1.02, 1.02, 1.00);
      u.uSaturation.value = 1.06;
      u.uVignetteStrength.value = 0.11;
    } else if (this.preset === 'night') {
      this.bloomPass.strength = 0.46;
      this.bloomPass.radius = 0.56;
      this.bloomPass.threshold = 0.78;
      u.uShadowTint.value.set(0.88, 0.94, 1.08);
      u.uHighlightTint.value.set(1.02, 1.04, 1.08);
      u.uSaturation.value = 1.12;
      u.uVignetteStrength.value = 0.24;
    } else if (this.preset === 'rain') {
      this.bloomPass.strength = 0.36;
      this.bloomPass.radius = 0.54;
      this.bloomPass.threshold = 0.84;
      u.uShadowTint.value.set(0.88, 0.95, 1.08);
      u.uHighlightTint.value.set(0.96, 1.00, 1.06);
      u.uSaturation.value = 0.96;
      u.uVignetteStrength.value = 0.22;
    } else if (this.preset === 'snow') {
      this.bloomPass.strength = 0.26;
      this.bloomPass.radius = 0.48;
      this.bloomPass.threshold = 0.94;
      u.uShadowTint.value.set(0.92, 0.97, 1.08);
      u.uHighlightTint.value.set(1.02, 1.04, 1.06);
      u.uSaturation.value = 1.02;
      u.uVignetteStrength.value = 0.14;
    } else {
      this.bloomPass.strength = 0.30;
      this.bloomPass.radius = 0.50;
      this.bloomPass.threshold = 0.90;
      u.uShadowTint.value.set(0.95, 0.98, 1.05);
      u.uHighlightTint.value.set(1.06, 1.01, 0.93);
      u.uSaturation.value = 1.09;
      u.uVignetteStrength.value = 0.18;
    }
  }

  public setLightingPreset(preset: LightingPreset): void {
    this.preset = preset;
    this.applyPresetUniforms();
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = pixelRatio;

    if (!this.composer) return;
    const halfW = Math.max(1, Math.floor(this.width * 0.5));
    const halfH = Math.max(1, Math.floor(this.height * 0.5));
    const gtaoW = Math.max(1, Math.floor(this.width * this.gtaoScale));
    const gtaoH = Math.max(1, Math.floor(this.height * this.gtaoScale));
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(this.width, this.height);
    this.gtaoPass?.setSize(gtaoW, gtaoH);
    this.bloomPass?.setSize(halfW, halfH);
  }

  public updateUniforms(params: PostProcessingParams): void {
    if (!this.gradePass) return;
    const u = this.gradePass.uniforms;
    u.uSprintBlur.value = params.sprintBlur;
    u.uCameraVel.value.set(params.cameraVelX, params.cameraVelY);
    u.uImpactKick.value = params.impactKick;
    u.uTime.value = params.time;
  }

  public render(): void {
    if (this.useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    this.disposeComposer();
  }
}
