import {
  MATCH_INTRO_SECONDS,
  getBallDef,
  getCharacterDef,
  getRacketDef,
  resolveBallType,
  type MatchState,
} from '@frontenis/shared';
import { FastForward, Video } from 'lucide-react';
import { COURT_THEME_INFO } from '../lib/courtThemes';
import type { CourtTheme } from '../lib/storage';
import { BallIcon } from './BallTypePicker';

export const MATCH_INTRO_DURATION = MATCH_INTRO_SECONDS;

interface MatchIntroOverlayProps {
  state: MatchState;
  courtTheme: CourtTheme;
  introTime: number;
  waitingForOthers?: boolean;
  onSkip: () => void;
}

const ROLE_LABEL: Record<string, string> = {
  delantero: 'Delantero',
  zaguero: 'Zaguero',
  solo: 'Individual',
};

const DRONE_SHOTS = [
  { start: 0, end: 3.0, label: 'Toma 1/3 · Vista aérea del frontón' },
  { start: 3.0, end: 5.8, label: 'Toma 2/3 · Rasante del frontis y pared' },
  { start: 5.8, end: 8.6, label: 'Toma 3/3 · Panorámica de los 11 cuadros' },
  { start: 8.6, end: MATCH_INTRO_DURATION, label: 'Presentación · Equipos en cancha' },
];

export function MatchIntroOverlay({
  state,
  courtTheme,
  introTime,
  waitingForOthers = false,
  onSkip,
}: MatchIntroOverlayProps) {
  const themeInfo = COURT_THEME_INFO.find((t) => t.id === courtTheme) ?? COURT_THEME_INFO[0];
  const shotIndex = Math.max(
    0,
    Math.min(
      DRONE_SHOTS.length - 1,
      DRONE_SHOTS.findIndex((s) => introTime < s.end),
    ),
  );
  const currentShot = DRONE_SHOTS[shotIndex];
  const isLineup = introTime >= 8.6;
  const progressPct = Math.min(100, Math.max(0, (introTime / MATCH_INTRO_DURATION) * 100));

  const teamA = state.players.filter((p) => p.team === 'A');
  const teamB = state.players.filter((p) => p.team === 'B');

  return (
    <div className="fixed inset-0 z-40 pointer-events-none flex flex-col justify-between">
      {/* Barra superior estilo transmisión */}
      <div className="bg-gradient-to-b from-slate-950/90 via-slate-950/55 to-transparent px-6 pt-5 pb-10 flex items-start justify-between">
        {!isLineup ? (
          <div className="animate-pop-in">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-[11px] font-bold uppercase tracking-[0.18em] text-limefront">
              <Video className="w-3.5 h-3.5" />
              Cámara dron
            </div>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold italic tracking-tight text-white drop-shadow">
              Cancha {themeInfo.label}
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-300/90 flex items-center gap-1.5 flex-wrap">
              <span>
                {themeInfo.style} · {state.config.mode.toUpperCase()} ·{' '}
                {state.config.ruleSet === 'olimpico' ? 'Olímpico' : 'Preolímpico'} ·
              </span>
              <span className="inline-flex items-center gap-1 font-bold text-white">
                <BallIcon ballType={resolveBallType(state.config.ballType)} size="xs" />
                Pelota {getBallDef(state.config.ballType).name}
              </span>
            </p>
          </div>
        ) : (
          <div className="w-full flex items-center justify-center animate-pop-in">
            <div className="inline-flex items-center gap-4 px-5 py-2 rounded-2xl bg-slate-950/75 border border-white/15 backdrop-blur-md shadow-hud">
              <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-sky-400">
                EQUIPO A
              </span>
              <span className="text-xs font-black px-2 py-0.5 rounded bg-white/10 text-slate-200 tracking-widest">
                VS
              </span>
              <span className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-orange-400">
                EQUIPO B
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Barra inferior: indicadores de toma o alineación de equipos + botón Saltar */}
      <div className="bg-gradient-to-t from-slate-950/92 via-slate-950/65 to-transparent px-6 pb-5 pt-12 flex flex-col gap-3">
        {isLineup && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-5xl w-full mx-auto animate-pop-in">
            {/* Equipo A */}
            <div className="flex flex-wrap gap-2 justify-start">
              {teamA.map((p) => {
                const char = getCharacterDef(p.characterId);
                const racket = getRacketDef(p.racketId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-950/80 border border-sky-400/50 backdrop-blur-md min-w-[190px]"
                  >
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center font-display font-extrabold text-sm text-slate-950 shrink-0"
                      style={{ backgroundColor: char.accentColor }}
                    >
                      {char.initials}
                    </div>
                    <div className="leading-tight min-w-0">
                      <div className="text-sm font-bold text-white truncate">{p.nickname}</div>
                      <div className="text-[11px] font-medium text-sky-300">
                        {char.name} · {ROLE_LABEL[p.role] ?? p.role}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        Raqueta {racket.name}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Equipo B */}
            <div className="flex flex-wrap gap-2 justify-start md:justify-end">
              {teamB.map((p) => {
                const char = getCharacterDef(p.characterId);
                const racket = getRacketDef(p.racketId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-950/80 border border-orange-400/50 backdrop-blur-md min-w-[190px]"
                  >
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center font-display font-extrabold text-sm text-slate-950 shrink-0"
                      style={{ backgroundColor: char.accentColor }}
                    >
                      {char.initials}
                    </div>
                    <div className="leading-tight min-w-0">
                      <div className="text-sm font-bold text-white truncate">{p.nickname}</div>
                      <div className="text-[11px] font-medium text-orange-300">
                        {char.name} · {ROLE_LABEL[p.role] ?? p.role}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        Raqueta {racket.name}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-4 max-w-5xl w-full mx-auto">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              {DRONE_SHOTS.map((s, i) => (
                <span
                  key={s.label}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    i === shotIndex
                      ? 'w-7 bg-limefront'
                      : i < shotIndex
                        ? 'w-3 bg-limefront/50'
                        : 'w-3 bg-white/25'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200/95">
              {currentShot.label}
            </span>
          </div>

          <button
            type="button"
            data-pad-skip="true"
            onClick={onSkip}
            disabled={waitingForOthers}
            className={`pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-bold transition backdrop-blur-md ${
              waitingForOthers
                ? 'bg-white/10 border-white/15 text-slate-300 cursor-default'
                : 'bg-white/15 hover:bg-white/25 border-white/20 text-white'
            }`}
          >
            {waitingForOthers ? (
              'Esperando jugadores...'
            ) : (
              <>
                Saltar
                <span className="text-[10px] font-mono text-slate-300 bg-black/30 px-1.5 py-0.5 rounded">
                  Espacio
                </span>
                <FastForward className="w-3.5 h-3.5 text-limefront" />
              </>
            )}
          </button>
        </div>

        <div className="max-w-5xl w-full mx-auto h-0.5 bg-white/15 rounded-full overflow-hidden">
          <div
            className="h-full bg-limefront transition-all duration-100"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
