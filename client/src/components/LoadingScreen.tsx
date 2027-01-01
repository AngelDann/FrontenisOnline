import { AlertTriangle, Lightbulb, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { GAME_TIPS, TIP_CATEGORY_META, getInitialTipIndex } from '../lib/gameTips';
import { getLightingPresetInfo } from '../lib/lightingPresets';
import type { LightingPreset } from '../lib/storage';

export type SceneLoadStatus = 'loading' | 'ready' | 'error';

interface LoadingScreenProps {
  status: SceneLoadStatus;
  progress: number;
  stage: string;
  lightingPreset: LightingPreset;
  onRetry: () => void;
}

const EXIT_HOLD_MS = 160;
const EXIT_FADE_MS = 420;

export function LoadingScreen({
  status,
  progress,
  stage,
  lightingPreset,
  onRetry,
}: LoadingScreenProps) {
  const [mounted, setMounted] = useState(true);
  const [exiting, setExiting] = useState(false);
  const [barComplete, setBarComplete] = useState(false);
  const [displayProgress, setDisplayProgress] = useState(() => Math.max(6, progress));
  const [tipIndex, setTipIndex] = useState(() => getInitialTipIndex());
  const targetRef = useRef(Math.max(6, progress));
  const displayRef = useRef(Math.max(6, progress));

  useEffect(() => {
    if (!mounted || status !== 'loading') return;
    const id = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % GAME_TIPS.length);
    }, 4400);
    return () => window.clearInterval(id);
  }, [mounted, status]);

  targetRef.current = status === 'ready' ? 100 : Math.max(6, Math.min(100, progress));

  // Si se reintenta tras un error, volver a mostrar la pantalla de carga
  useEffect(() => {
    if (status === 'loading') {
      setMounted(true);
      setExiting(false);
      setBarComplete(false);
      const next = Math.max(6, Math.min(100, progress));
      if (next < displayRef.current) {
        displayRef.current = next;
        setDisplayProgress(next);
      }
    }
  }, [status, progress]);

  // Interpolación fluida del progreso para que el porcentaje acompañe fielmente cada etapa
  useEffect(() => {
    if (!mounted) return;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.15, (now - last) / 1000);
      last = now;
      const target = targetRef.current;
      let cur = displayRef.current;

      if (cur < target) {
        // Evita que la barra quede rezagada detrás de la etiqueta cuando una etapa pesada termina
        if (target - cur > 14 && status === 'loading') {
          cur = target - 14;
        }
        const diff = target - cur;
        const speed = status === 'ready' ? Math.max(diff * 16, 120) : Math.max(diff * 10, 28);
        const next = Math.min(target, cur + speed * dt);
        displayRef.current = next;
        setDisplayProgress(next);
      }

      if (status === 'ready' && displayRef.current >= 99.6) {
        displayRef.current = 100;
        setDisplayProgress(100);
        setBarComplete(true);
        return;
      }

      if (displayRef.current < 99.6 || status === 'loading') {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mounted, status]);

  // Fundido suave al llegar al 100% (con tope de seguridad para no quedarse detenido en pestaña oculta)
  useEffect(() => {
    if (status !== 'ready') return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const holdMs = reducedMotion ? 0 : EXIT_HOLD_MS;
    const fadeMs = reducedMotion ? 160 : EXIT_FADE_MS;

    if (!barComplete) {
      const safety = window.setTimeout(() => {
        displayRef.current = 100;
        setDisplayProgress(100);
        setBarComplete(true);
      }, 280);
      return () => window.clearTimeout(safety);
    }

    const holdTimer = window.setTimeout(() => {
      setExiting(true);
    }, holdMs);
    const unmountTimer = window.setTimeout(() => {
      setMounted(false);
    }, holdMs + fadeMs);

    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [status, barComplete]);

  if (!mounted) return null;

  const pct = Math.round(displayProgress);
  const ambientGlow = getLightingPresetInfo(lightingPreset).ambientGlow;
  const activeTip = GAME_TIPS[tipIndex % GAME_TIPS.length];
  const tipMeta = TIP_CATEGORY_META[activeTip.category];

  return (
    <div
      data-pad-overlay-ignore={status !== 'error' ? 'true' : undefined}
      role={status === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      aria-busy={status === 'loading'}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 safe-area-inset select-none overflow-hidden transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        exiting ? 'opacity-0 scale-[1.025] pointer-events-none' : 'opacity-100 scale-100 pointer-events-auto'
      }`}
      style={{
        background: `radial-gradient(ellipse 72% 58% at 50% 42%, rgba(217, 255, 63, 0.09), ${ambientGlow} 42%, transparent 74%), linear-gradient(145deg, #020617 0%, #061121 55%, #020617 100%)`,
      }}
    >
      {/* Textura diagonal sutil del sistema broadcast */}
      <div className="absolute inset-0 broadcast-stripes-bg opacity-65 pointer-events-none" />

      {/* Silueta geométrica sutil de cancha de fondo */}
      <svg
        viewBox="0 0 600 320"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover opacity-[0.06] pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <polygon points="110,60 490,60 560,290 40,290" fill="none" stroke="#d9ff3f" strokeWidth="2" />
        <line x1="110" y1="60" x2="110" y2="180" stroke="#22d3ee" strokeWidth="2" />
        <line x1="490" y1="60" x2="490" y2="180" stroke="#22d3ee" strokeWidth="2" />
        <line x1="88" y1="130" x2="512" y2="130" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="10 8" />
        <line x1="72" y1="185" x2="528" y2="185" stroke="#d9ff3f" strokeWidth="2" />
        <line x1="56" y1="240" x2="544" y2="240" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="10 8" />
      </svg>

      {/* Núcleo central: emblema, marca y barra de progreso */}
      <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-xs sm:max-w-sm">
        <div
          className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-limefront flex items-center justify-center shadow-[0_0_34px_rgba(217,255,63,0.38)] ${
            status === 'loading' ? 'animate-pulse-lime' : ''
          }`}
        >
          <svg viewBox="0 0 32 32" className="w-8 h-8 sm:w-9 sm:h-9" aria-hidden="true">
            <circle cx="16" cy="16" r="11" fill="#0f172a" />
            <path
              d="M8 10 C15 12, 17 20, 24 22"
              stroke="#d9ff3f"
              strokeWidth="2.8"
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M24 10 C17 12, 15 20, 8 22"
              stroke="#d9ff3f"
              strokeWidth="2.8"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-bold italic tracking-tight text-white leading-none drop-shadow">
          FRONTENIS <span className="text-limefront">ONLINE</span>
        </h1>

        {status === 'error' ? (
          <div className="hud-glass rounded-2xl px-5 py-4 flex flex-col items-center gap-3 w-full border-rose-500/40 animate-pop-in">
            <div className="flex items-center gap-2 text-rose-400 font-display font-bold text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Error de carga</span>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="h-10 px-5 rounded-xl bg-limefront text-slate-950 font-display font-bold text-sm inline-flex items-center gap-2 hover:brightness-105 active:scale-[0.98] transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reintentar</span>
            </button>
          </div>
        ) : (
          <div className="w-full flex flex-col gap-2.5 mt-1">
            {/* Barra de progreso con brillo guía */}
            <div
              className="relative w-full h-2 rounded-full bg-white/10 overflow-hidden border border-white/10"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <div
                className="h-full rounded-full transition-[width] duration-75 ease-out relative overflow-hidden"
                style={{
                  width: `${Math.max(4, displayProgress)}%`,
                  background: 'linear-gradient(90deg, #d9ff3f 0%, #22d3ee 100%)',
                  boxShadow: '0 0 18px rgba(217, 255, 63, 0.45)',
                }}
              >
                <div
                  className="absolute inset-0 opacity-50"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.65) 50%, transparent 100%)',
                    animation: 'loading-shimmer 1.2s ease-in-out infinite',
                  }}
                />
              </div>
            </div>

            {/* Etapa breve + porcentaje tabular */}
            <div className="flex items-center justify-between gap-3 px-0.5">
              <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-slate-300 truncate">
                {stage}
              </span>
              <span className="font-mono text-xs sm:text-sm font-bold tabular-nums text-limefront shrink-0">
                {pct}%
              </span>
            </div>

            {/* Consejo táctico rotativo durante la carga */}
            <button
              type="button"
              onClick={() => setTipIndex((i) => (i + 1) % GAME_TIPS.length)}
              className="mt-3 w-full text-left rounded-2xl hud-glass px-3.5 py-2.5 border border-white/15 hover:border-amber-300/45 transition group"
              title="Toca para ver otro consejo"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>Consejo</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-full border text-[9px] font-extrabold uppercase tracking-wider ${tipMeta.badgeClass}`}
                >
                  {tipMeta.label}
                </span>
              </div>
              <div className="font-display text-xs sm:text-sm font-bold text-white leading-snug">
                {activeTip.title}
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                {activeTip.summary}
              </p>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
