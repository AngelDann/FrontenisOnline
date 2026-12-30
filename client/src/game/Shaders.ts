import * as THREE from 'three';

export interface SssOptions {
  cacheKey: string;
  color: string;
  sunDir: THREE.Vector3;
  power?: number;
  scale?: number;
  distortion?: number;
  wrap?: number;
  ambient?: number;
}

/**
 * Injects backlit subsurface scattering + wrap lighting + rim glow into a
 * MeshStandardMaterial (compatible with Three.js 0.172.0 WebGL2 shaders).
 */
export function applySubsurfaceScattering(
  material: THREE.MeshStandardMaterial,
  opts: SssOptions,
): THREE.MeshStandardMaterial {
  const sssUniforms = {
    uSssColor: { value: new THREE.Color(opts.color) },
    uSssSunDir: { value: opts.sunDir.clone().normalize() },
    uSssPower: { value: opts.power ?? 2.6 },
    uSssScale: { value: opts.scale ?? 0.55 },
    uSssDistortion: { value: opts.distortion ?? 0.35 },
    uSssWrap: { value: opts.wrap ?? 0.22 },
    uSssAmbient: { value: opts.ambient ?? 0.12 },
  };

  material.userData.sssUniforms = sssUniforms;
  material.customProgramCacheKey = () => `sss_${opts.cacheKey}`;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sssUniforms);

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
uniform vec3 uSssColor;
uniform vec3 uSssSunDir;
uniform float uSssPower;
uniform float uSssScale;
uniform float uSssDistortion;
uniform float uSssWrap;
uniform float uSssAmbient;`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
{
  vec3 sssLightDir = normalize((viewMatrix * vec4(uSssSunDir, 0.0)).xyz);
  vec3 sssHalf = normalize(sssLightDir + geometryNormal * uSssDistortion);
  float sssBack = pow(clamp(dot(geometryViewDir, -sssHalf), 0.0, 1.0), uSssPower) * uSssScale;
  float sssWrap = clamp((dot(geometryNormal, sssLightDir) + 0.45) / 1.45, 0.0, 1.0) * uSssWrap;
  float sssRim = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 2.5) * uSssAmbient;
  reflectedLight.directDiffuse += uSssColor * (sssBack + sssWrap + sssRim);
}`,
    );
  };

  material.needsUpdate = true;
  return material;
}

export function updateSubsurfaceScattering(
  material: THREE.Material,
  opts: {
    sunDir?: THREE.Vector3;
    color?: string;
    scale?: number;
    wrap?: number;
    ambient?: number;
  },
): void {
  const u = (material as THREE.MeshStandardMaterial).userData?.sssUniforms as
    | {
        uSssColor: { value: THREE.Color };
        uSssSunDir: { value: THREE.Vector3 };
        uSssScale: { value: number };
        uSssWrap: { value: number };
        uSssAmbient: { value: number };
      }
    | undefined;
  if (!u) return;
  if (opts.sunDir) u.uSssSunDir.value.copy(opts.sunDir).normalize();
  if (opts.color !== undefined) u.uSssColor.value.set(opts.color);
  if (opts.scale !== undefined) u.uSssScale.value = opts.scale;
  if (opts.wrap !== undefined) u.uSssWrap.value = opts.wrap;
  if (opts.ambient !== undefined) u.uSssAmbient.value = opts.ambient;
}

/**
 * Creates a Fresnel + distance-faded additive volumetric light beam material
 * for stadium floodlight cones and golden-hour sun shafts.
 */
export function createVolumetricBeamMaterial(colorHex: string, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float edge = pow(abs(dot(normalize(vWorldNormal), viewDir)), 1.75);
        float lengthFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float dust = 0.82 + 0.18 * sin(vUv.y * 16.0 - uTime * 0.7 + vUv.x * 12.0);
        float alpha = edge * lengthFade * dust * uOpacity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Creates a Fresnel + roughness-masked planar reflector shader compatible with
 * Three.js Reflector (preserves tDiffuse, color, textureMatrix uniforms).
 */
export function createCourtReflectorShader(
  roughnessMap: THREE.Texture,
  uvRepeat: THREE.Vector2,
) {
  return {
    name: 'CourtReflectorShader',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uRoughnessMap: { value: roughnessMap },
      uUvRepeat: { value: uvRepeat.clone() },
      uReflectStrength: { value: 0.92 },
      uTint: { value: new THREE.Color('#c8dff8') },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      uniform vec2 uUvRepeat;
      varying vec4 vUv;
      varying vec2 vSurfaceUv;
      varying vec3 vWorldPos;

      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vSurfaceUv = uv * uUvRepeat;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform sampler2D uRoughnessMap;
      uniform float uReflectStrength;
      uniform vec3 uTint;
      varying vec4 vUv;
      varying vec2 vSurfaceUv;
      varying vec3 vWorldPos;

      void main() {
        vec4 refl = texture2DProj(tDiffuse, vUv);
        float rough = texture2D(uRoughnessMap, vSurfaceUv).g;
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = mix(0.05, 0.44, pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.8));
        float gloss = mix(1.0, 0.22, rough);
        float alpha = clamp(fresnel * gloss * uReflectStrength, 0.0, 0.48);
        vec3 finalRgb = refl.rgb * uTint * color;
        gl_FragColor = vec4(finalRgb, alpha);
      }
    `,
  };
}
