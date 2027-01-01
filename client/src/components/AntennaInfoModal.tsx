import type { PlayTier } from '@frontenis/shared';
import { Lock, Move, Radio, Sparkles, Trophy, X } from 'lucide-react';
import { soundEngine } from '../lib/soundEngine';
import { ToggleSwitch } from './InputGlyph';

export const ANTENNA_INTRO_SEEN_KEY = 'frontenis_antenna_intro_seen_v1';

export function hasSeenAntennaIntro(): boolean {
  try {
    return localStorage.getItem(ANTENNA_INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSeenAntennaIntro(seen: boolean): void {
  try {
    if (seen) {
      localStorage.setItem(ANTENNA_INTRO_SEEN_KEY, '1');
    } else {
      localStorage.removeItem(ANTENNA_INTRO_SEEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

interface AntennaInfoModalProps {
  enabled: boolean;
  playTier: PlayTier;
  hideOnStartup: boolean;
  onToggleEnabled: (next: boolean) => void;
  onToggleHideOnStartup: (hide: boolean) => void;
  onClose: () => void;
}

/**
 * Explicación inicial y guía visual concisa de la Antena de Ayuda 3D.
 */
export function AntennaInfoModal({
  enabled,
  playTier,
  hideOnStartup,
  onToggleEnabled,
  onToggleHideOnStartup,
  onClose,
}: AntennaInfoModalProps) {
  const isCompetitive = playTier === 'competitive';
  const effectiveEnabled = !isCompetitive && enabled;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/72 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={() => {
        soundEngine.playUiClick();
        onClose();
      }}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass-bright p-4 sm:p-5 shadow-hud animate-pop-in border border-amber-300/35"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/18 border border-amber-300/50 text-amber-300 flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(251,191,36,0.28)]">
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg font-extrabold text-white uppercase tracking-tight leading-none">
                  Antena de Ayuda
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-limefront/20 border border-limefront/45 text-limefront text-[9px] font-extrabold uppercase tracking-wider">
                  Nuevo
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Guía de posicionamiento en la espalda del jugador
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onClose();
            }}
            className="w-8 h-8 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition shrink-0"
            aria-label="Cerrar explicación de antena"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Diagrama visual rápido: 2 estados luminosos de la antena */}
        <div className="grid grid-cols-2 gap-2.5 mb-3.5">
          <div className="rounded-xl bg-slate-950/75 border border-limefront/30 p-3 flex items-center gap-2.5">
            <svg viewBox="0 0 36 44" className="w-8 h-10 shrink-0" aria-hidden="true">
              <circle cx="18" cy="10" r="8" fill="#d9ff3f" fillOpacity="0.22" />
              <circle cx="18" cy="10" r="4.2" fill="#d9ff3f" />
              <line x1="18" y1="14" x2="18" y2="36" stroke="#94a3b8" strokeWidth="2.6" strokeLinecap="round" />
              <rect x="12" y="34" width="12" height="5" rx="2.5" fill="#334155" stroke="#64748b" strokeWidth="1" />
            </svg>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-limefront uppercase tracking-wide">
                En espera
              </div>
              <p className="text-[10.5px] text-slate-300 leading-snug mt-0.5">
                Luz lima suave: antena encendida y lista.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/75 border border-amber-300/45 p-3 flex items-center gap-2.5">
            <svg viewBox="0 0 36 44" className="w-8 h-10 shrink-0" aria-hidden="true">
              <circle cx="21" cy="9" r="9" fill="#facc15" fillOpacity="0.32" />
              <circle cx="21" cy="9" r="4.6" fill="#fde047" />
              <line x1="21" y1="13" x2="17" y2="36" stroke="#cbd5e1" strokeWidth="2.6" strokeLinecap="round" />
              <rect x="11" y="34" width="12" height="5" rx="2.5" fill="#334155" stroke="#fbbf24" strokeWidth="1" />
            </svg>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-amber-300 uppercase tracking-wide">
                Guiando
              </div>
              <p className="text-[10.5px] text-slate-300 leading-snug mt-0.5">
                Brilla amarillo y se inclina hacia el bote.
              </p>
            </div>
          </div>
        </div>

        {/* 3 puntos clave escaneables */}
        <div className="space-y-2 mb-4">
          <div className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-slate-900/65 border border-white/10">
            <Move className="w-4 h-4 text-limefront shrink-0 mt-0.5" />
            <div className="text-xs text-slate-200 leading-snug">
              <strong className="text-white">Te acerca al bote sin quitarte control:</strong>{' '}
              ayuda a colocarte en rango mientras tú decides Derecha, Revés, fuerza y dirección.
            </div>
          </div>

          <div className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-slate-900/65 border border-white/10">
            <Sparkles className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-200 leading-snug">
              <strong className="text-white">Ideal para aprender y jugar en móvil:</strong>{' '}
              evita pasarte de largo del golpe, pero se apaga al saltar, lanzarte o cargar tiro.
            </div>
          </div>

          <div className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-slate-900/65 border border-white/10">
            <Trophy className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-200 leading-snug">
              <strong className="text-white">Solo en modo Casual:</strong>{' '}
              en <span className="text-amber-200 font-semibold">Competitivo</span> se desactiva automáticamente para juego 100% manual.
            </div>
          </div>
        </div>

        {/* Controles rápidos: encender/apagar antena + no volver a mostrar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/75 border border-white/12 px-3 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              {isCompetitive ? (
                <Lock className="w-4 h-4 text-amber-300 shrink-0" />
              ) : (
                <Radio
                  className={`w-4 h-4 shrink-0 ${
                    effectiveEnabled ? 'text-limefront' : 'text-slate-400'
                  }`}
                />
              )}
              <div className="min-w-0 leading-tight">
                <div className="text-xs font-bold text-white">Antena de ayuda</div>
                <div className="text-[10px] text-slate-400">
                  {isCompetitive
                    ? 'Bloqueada en modo Competitivo'
                    : effectiveEnabled
                      ? 'Activa en Casual · modificable en Ajustes'
                      : 'Desactivada · movimiento 100% manual'}
                </div>
              </div>
            </div>
            <ToggleSwitch
              checked={effectiveEnabled}
              disabled={isCompetitive}
              accent={isCompetitive ? 'amber' : 'lime'}
              ariaLabel="Activar o desactivar Antena de ayuda"
              onChange={(next) => {
                soundEngine.playUiClick();
                onToggleEnabled(next);
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-900/55 border border-white/10 px-3 py-2">
            <span className="text-[11.5px] font-semibold text-slate-300">
              No mostrar al inicio
            </span>
            <ToggleSwitch
              checked={hideOnStartup}
              accent="cyan"
              ariaLabel="No volver a mostrar al inicio"
              onChange={(next) => {
                soundEngine.playUiClick();
                onToggleHideOnStartup(next);
              }}
            />
          </div>
        </div>

        {/* Botón principal */}
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            data-pad-autofocus="true"
            onClick={() => {
              soundEngine.playUiClick();
              onClose();
            }}
            className="px-5 py-2.5 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-xs uppercase tracking-wide hover:brightness-110 active:scale-[0.98] transition"
          >
            ¡Entendido!
          </button>
        </div>
      </div>
    </div>
  );
}
