import { Check, Flag, GraduationCap, Radio, Sparkles, Trophy } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { ActiveTransition, TransitionBadgeIcon } from '../lib/transitions';
import type { TransitionStage } from '../lib/useScreenTransition';

interface ScreenTransitionOverlayProps {
  active: ActiveTransition | null;
  stage: TransitionStage;
}

function FrontenisEmblem({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" aria-hidden="true">
      <circle cx="18" cy="18" r="14" fill="rgba(6, 15, 29, 0.9)" stroke={color} strokeWidth="2.2" />
      <path
        d="M9 11 C17 13.5, 19 22.5, 27 25"
        stroke={color}
        strokeWidth="2.8"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M27 11 C19 13.5, 17 22.5, 9 25"
        stroke={color}
        strokeWidth="2.8"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BadgeGlyph({ icon, color }: { icon: TransitionBadgeIcon; color: string }) {
  switch (icon) {
    case 'ball':
      return <FrontenisEmblem color={color} />;
    case 'rec':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/20 border border-rose-400/70 font-mono text-xs sm:text-sm font-black tracking-widest text-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.45)]">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-85" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
          </span>
          REC
        </span>
      );
    case 'live':
      return (
        <span
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border"
          style={{
            backgroundColor: `${color}22`,
            borderColor: `${color}77`,
            color,
          }}
        >
          <Radio className="w-5 h-5" />
        </span>
      );
    case 'check':
      return (
        <span
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border shadow-lg"
          style={{
            backgroundColor: `${color}26`,
            borderColor: `${color}88`,
            color,
          }}
        >
          <Check className="w-5 h-5 stroke-[3]" />
        </span>
      );
    case 'trophy':
      return (
        <span
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center border shadow-lg"
          style={{
            backgroundColor: `${color}26`,
            borderColor: `${color}88`,
            color,
          }}
        >
          <Trophy className="w-6 h-6" />
        </span>
      );
    case 'flag':
      return (
        <span
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center border"
          style={{
            backgroundColor: `${color}22`,
            borderColor: `${color}77`,
            color,
          }}
        >
          <Flag className="w-5 h-5" />
        </span>
      );
    case 'sparkles':
      return (
        <span
          className="w-9 h-9 rounded-xl flex items-center justify-center border"
          style={{
            backgroundColor: `${color}22`,
            borderColor: `${color}77`,
            color,
          }}
        >
          <Sparkles className="w-5 h-5" />
        </span>
      );
    case 'graduation':
      return (
        <span
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border"
          style={{
            backgroundColor: `${color}22`,
            borderColor: `${color}77`,
            color,
          }}
        >
          <GraduationCap className="w-5 h-5" />
        </span>
      );
    case 'none':
    default:
      return null;
  }
}

/**
 * Superposición de transición de barrido diagonal multicapa estilo transmisión deportiva
 * (EA Sports FC / FIFA + Need for Speed).
 *
 * - Bloquea clics accidentales durante `enter` y `hold`.
 * - Libera interacción durante `exit` para máxima sensación de respuesta.
 * - Soporta `prefers-reduced-motion` con un fundido rápido y suave.
 */
export function ScreenTransitionOverlay({ active, stage }: ScreenTransitionOverlayProps) {
  if (!active || stage === 'idle') return null;

  const { preset, reducedMotion } = active;
  const { palette, direction, enterMs, exitMs, title, subtitle, badgeIcon, compact } = preset;
  const isLtr = direction === 'ltr';
  const skew = isLtr ? '-14deg' : '14deg';

  // Bloqueamos pointer-events solo mientras cubre la pantalla; durante la salida el jugador ya puede interactuar
  const blockInput = stage === 'enter' || stage === 'hold';

  // Modo accesible: fundido limpio sin barrido lateral rápido
  if (reducedMotion) {
    const fadeAnim: CSSProperties =
      stage === 'enter'
        ? { animation: `wipe-fade-in ${enterMs}ms ease-out forwards` }
        : stage === 'exit'
          ? { animation: `wipe-fade-out ${exitMs}ms ease-in forwards` }
          : { opacity: 1 };

    return (
      <div
        key={active.key}
        data-pad-overlay-ignore="true"
        aria-hidden="true"
        className={`fixed inset-0 z-[90] overflow-hidden select-none flex items-center justify-center ${
          blockInput ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        style={{
          background: `linear-gradient(135deg, ${palette.panelFrom}, ${palette.panelTo})`,
          ...fadeAnim,
        }}
      >
        {title && (
          <div className="flex flex-col items-center gap-1.5 px-6 text-center">
            <div className="flex items-center gap-3">
              <BadgeGlyph icon={badgeIcon} color={palette.accentText} />
              <span className="font-display text-2xl sm:text-4xl font-extrabold italic tracking-tight text-white uppercase">
                {title}
              </span>
            </div>
            {subtitle && (
              <span className="font-mono text-xs font-bold tracking-[0.2em] uppercase text-slate-300">
                {subtitle}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  const inKey = isLtr ? 'wipe-in-ltr' : 'wipe-in-rtl';
  const outKey = isLtr ? 'wipe-out-ltr' : 'wipe-out-rtl';
  const enterEase = 'cubic-bezier(0.22, 0.84, 0.3, 1)';
  const exitEase = 'cubic-bezier(0.55, 0.08, 0.82, 0.35)';

  // Tiempos escalonados para efecto multicapa:
  // Al entrar: Lead (0ms) -> Mid (+13%) -> Main (+24%, llega a cobertura 100% justo en enterMs)
  // Al salir:  Main (0ms) -> Mid (+13%) -> Lead (+24%, deja estela de color al abrirse la imagen)
  const makeSlabStyle = (layer: 'lead' | 'mid' | 'main'): CSSProperties => {
    const restTransform = `translate3d(0%, 0, 0) skewX(${skew})`;

    if (stage === 'hold') {
      return { transform: restTransform };
    }

    if (stage === 'enter') {
      const delayFrac = layer === 'lead' ? 0 : layer === 'mid' ? 0.13 : 0.24;
      const durFrac = layer === 'lead' ? 0.78 : layer === 'mid' ? 0.78 : 0.76;
      const delay = Math.round(enterMs * delayFrac);
      const dur = Math.max(100, Math.round(enterMs * durFrac));
      return {
        animation: `${inKey} ${dur}ms ${enterEase} ${delay}ms both`,
      };
    }

    // stage === 'exit'
    const delayFrac = layer === 'main' ? 0 : layer === 'mid' ? 0.13 : 0.24;
    const durFrac = layer === 'main' ? 0.76 : layer === 'mid' ? 0.78 : 0.76;
    const delay = Math.round(exitMs * delayFrac);
    const dur = Math.max(100, Math.round(exitMs * durFrac));
    return {
      animation: `${outKey} ${dur}ms ${exitEase} ${delay}ms both`,
    };
  };

  // Animación del emblema central sincronizada con el telón
  const badgeInKey = isLtr ? 'stinger-badge-in-ltr' : 'stinger-badge-in-rtl';
  const badgeOutKey = isLtr ? 'stinger-badge-out-ltr' : 'stinger-badge-out-rtl';
  const badgeStyle: CSSProperties =
    stage === 'enter'
      ? {
          animation: `${badgeInKey} ${Math.max(120, Math.round(enterMs * 0.72))}ms cubic-bezier(0.16, 1, 0.3, 1) ${Math.round(enterMs * 0.28)}ms both`,
        }
      : stage === 'exit'
        ? {
            animation: `${badgeOutKey} ${Math.max(95, Math.round(exitMs * 0.48))}ms ease-in both`,
          }
        : active.mode === 'reveal'
          ? {
              animation: `${badgeInKey} 120ms cubic-bezier(0.16, 1, 0.3, 1) both`,
            }
          : { opacity: 1 };

  // Orden visual (z-index):
  // En 'enter' y 'hold': Lead va primero al frente, luego Mid, luego Main encima para cubrir con textura y texto.
  // En 'exit': Main sale primero dejando ver Mid y Lead deslizándose justo detrás como estela de color!
  const leadZ = stage === 'exit' ? 10 : 10;
  const midZ = stage === 'exit' ? 20 : 20;
  const mainZ = 30;

  return (
    <div
      key={active.key}
      data-pad-overlay-ignore="true"
      aria-hidden="true"
      className={`fixed inset-0 z-[90] overflow-hidden select-none ${
        blockInput ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* Capa 1: Franja cinética principal (color líder) */}
      <div
        className="broadcast-wipe-slab"
        style={{
          zIndex: leadZ,
          backgroundColor: palette.leadColor,
          boxShadow: `0 0 42px ${palette.leadColor}99`,
          ...makeSlabStyle('lead'),
        }}
      />

      {/* Capa 2: Segunda franja de velocidad (acento complementario) */}
      <div
        className="broadcast-wipe-slab"
        style={{
          zIndex: midZ,
          backgroundColor: palette.midColor,
          boxShadow: `0 0 28px ${palette.midColor}88`,
          ...makeSlabStyle('mid'),
        }}
      />

      {/* Capa 3: Telón principal de transmisión deportiva con textura, chevrones y bordes luminosos */}
      <div
        className="broadcast-wipe-slab overflow-hidden"
        style={{
          zIndex: mainZ,
          background: `linear-gradient(125deg, ${palette.panelFrom} 0%, ${palette.panelTo} 100%)`,
          borderLeft: `6px solid ${isLtr ? palette.trailColor : palette.leadColor}`,
          borderRight: `6px solid ${isLtr ? palette.leadColor : palette.trailColor}`,
          boxShadow: `0 0 54px rgba(0, 0, 0, 0.72)`,
          ...makeSlabStyle('main'),
        }}
      >
        {/* Textura diagonal de broadcast */}
        <div className="absolute inset-0 broadcast-stripes-bg opacity-90" />

        {/* Destello angular ambiental tipo estudio de TV */}
        <div
          className="absolute inset-0 opacity-25"
          style={{
            background: `radial-gradient(ellipse 65% 55% at 50% 50%, ${palette.leadColor}40 0%, transparent 72%)`,
          }}
        />

        {/* Bandas geométricas fantasma estilo EA FC / NFS */}
        <div
          className="absolute inset-y-0 left-[22%] w-[10%] opacity-[0.06]"
          style={{ backgroundColor: palette.leadColor }}
        />
        <div
          className="absolute inset-y-0 right-[20%] w-[6%] opacity-[0.07]"
          style={{ backgroundColor: palette.midColor }}
        />
        <div
          className="absolute inset-y-0 left-[35%] w-[2px] opacity-25"
          style={{ backgroundColor: palette.trailColor }}
        />
      </div>

      {/* Emblema y titular central (sin skew para lectura impecable) */}
      {title && (
        <div className="absolute inset-0 z-40 flex items-center justify-center px-6 pointer-events-none">
          <div
            className="flex flex-col items-center text-center max-w-2xl"
            style={badgeStyle}
          >
            <div className="flex items-center justify-center gap-3 sm:gap-3.5">
              <BadgeGlyph icon={badgeIcon} color={palette.accentText} />
              <span
                className={`font-display font-extrabold italic tracking-tight text-white uppercase drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)] ${
                  compact
                    ? 'text-2xl sm:text-3xl md:text-4xl'
                    : 'text-3xl sm:text-4xl md:text-5xl'
                }`}
              >
                {title}
              </span>
            </div>

            {/* Línea cinética acentuada debajo del título */}
            <div
              className="mt-2.5 h-[3px] w-36 sm:w-48 rounded-full overflow-hidden"
              style={{
                background: `linear-gradient(90deg, transparent 0%, ${palette.leadColor} 35%, ${palette.midColor} 65%, transparent 100%)`,
                animation: `stinger-line-sweep ${Math.max(120, Math.round((enterMs || 140) * 0.75))}ms cubic-bezier(0.16, 1, 0.3, 1) both`,
              }}
            />

            {subtitle && (
              <span
                className="mt-2 inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-white/10 border border-white/15 backdrop-blur-sm font-mono text-[10px] sm:text-xs font-extrabold tracking-[0.22em] uppercase"
                style={{ color: palette.accentText }}
              >
                {subtitle}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
