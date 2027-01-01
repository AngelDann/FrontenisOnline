export type GpuTier = 'software' | 'integrated' | 'dedicated' | 'unknown';

export interface GpuInfo {
  tier: GpuTier;
  isSoftware: boolean;
  isDedicated: boolean;
  maxTextureSize: number;
  maxAnisotropy: number;
  maxSamples: number;
  isWebGL2: boolean;
}

const SOFTWARE_RENDERER_RE =
  /\b(swiftshader|llvmpipe|softpipe|software|subzero|microsoft basic render driver|mesa offscreen|lavapipe)\b/i;

const INTEGRATED_RENDERER_RE =
  /\b(intel.*(?:uhd|hd graphics|iris|xe graphics|graphics)|amd.*radeon(?:\(tm\))?\s+graphics|vega\s+(?:3|6|7|8|9|10|11)\b|adreno|mali|powervr|apple gpu|videocore)\b/i;

const DEDICATED_RENDERER_RE =
  /\b(nvidia|geforce|rtx|gtx|quadro|titan|radeon\s+(?:rx|pro|vii|hd\s+[5-9]\d{3}|r[579]\b)|intel.*arc\b|apple\s+m[1-9]\s*(?:pro|max|ultra))\b/i;

let cachedProbe: GpuInfo | null = null;

function classifyRendererString(rendererStr: string): GpuTier {
  if (!rendererStr) return 'unknown';
  if (SOFTWARE_RENDERER_RE.test(rendererStr)) return 'software';
  if (DEDICATED_RENDERER_RE.test(rendererStr)) return 'dedicated';
  if (INTEGRATED_RENDERER_RE.test(rendererStr)) return 'integrated';
  return 'unknown';
}

function readRendererString(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.trim()) return unmasked.trim();
    }
    const basic = gl.getParameter(gl.RENDERER);
    if (typeof basic === 'string' && basic.trim()) return basic.trim();
  } catch {
    // ignore
  }
  return '';
}

function readMaxAnisotropy(gl: WebGLRenderingContext | WebGL2RenderingContext): number {
  try {
    const ext =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (ext) {
      const value = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
        return Math.floor(value);
      }
    }
  } catch {
    // ignore
  }
  return 1;
}

export function inspectWebGLGpu(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
): GpuInfo {
  const isWebGL2 =
    typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const rendererStr = readRendererString(gl);
  const tier = classifyRendererString(rendererStr);

  let maxTextureSize = 2048;
  try {
    const s = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (typeof s === 'number' && Number.isFinite(s) && s > 0) {
      maxTextureSize = s;
    }
  } catch {
    // ignore
  }

  let maxSamples = 0;
  if (isWebGL2) {
    try {
      const s = gl.getParameter(gl.MAX_SAMPLES);
      if (typeof s === 'number' && Number.isFinite(s) && s >= 0) {
        maxSamples = s;
      }
    } catch {
      // ignore
    }
  }

  const info: GpuInfo = {
    tier,
    isSoftware: tier === 'software',
    isDedicated: tier === 'dedicated',
    maxTextureSize,
    maxAnisotropy: readMaxAnisotropy(gl),
    maxSamples,
    isWebGL2,
  };
  cachedProbe = info;
  return info;
}

/**
 * Sondea una sola vez las capacidades de GPU del navegador sin dejar un contexto WebGL colgado.
 * Se usa únicamente para elegir la calidad inicial cuando el usuario aún no tiene preferencias guardadas.
 */
export function probeGpuInfo(): GpuInfo {
  if (cachedProbe) return cachedProbe;

  const fallback: GpuInfo = {
    tier: 'unknown',
    isSoftware: false,
    isDedicated: false,
    maxTextureSize: 2048,
    maxAnisotropy: 1,
    maxSamples: 0,
    isWebGL2: false,
  };

  if (typeof document === 'undefined') return fallback;

  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const opts: WebGLContextAttributes = {
      powerPreference: 'high-performance',
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    };
    gl =
      (canvas.getContext('webgl2', opts) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', opts) as WebGLRenderingContext | null);
    if (!gl) {
      cachedProbe = fallback;
      return fallback;
    }
    return inspectWebGLGpu(gl);
  } catch {
    cachedProbe = fallback;
    return fallback;
  } finally {
    try {
      const loseExt = gl?.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    } catch {
      // ignore
    }
  }
}
