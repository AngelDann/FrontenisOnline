import {
  POINT_REASON_LABELS,
  type ReplayCameraAngle,
  type Team,
} from '@frontenis/shared';
import {
  FastForward,
  Flame,
  Gauge,
  Trophy,
  Video,
} from 'lucide-react';
import {
  REPLAY_CAMERA_PRESETS,
  type PointReplayClip,
} from '../game/ReplaySystem';

export interface ReplayOverlayProps {
  clip: PointReplayClip;
  playbackTime: number;
  activeCamera: Exclude<ReplayCameraAngle, 'auto'>;
  effectiveSpeed: number;
  localTeam: Team;
  waitingForOthers?: boolean;
  touchControlsActive?: boolean;
  onSkip: () => void;
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const whole = Math.floor(safe);
  const tenths = Math.floor((safe - whole) * 10);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

export function ReplayOverlay({
  clip,
  playbackTime,
  activeCamera,
  effectiveSpeed,
  localTeam,
  waitingForOthers = false,
  touchControlsActive = false,
  onSkip,
}: ReplayOverlayProps) {
  const reasonMeta = POINT_REASON_LABELS[clip.reason];
  const didIWin = clip.winner === localTeam;
  const activeCamMeta =
    REPLAY_CAMERA_PRESETS.find((c) => c.id === activeCamera) ?? REPLAY_CAMERA_PRESETS[1];

  const duration = Math.max(0.5, clip.duration);
  const isSlowMo = effectiveSpeed < 0.9;

  return (
    <div className="fixed inset-0 z-30 pointer-events-none select-none flex flex-col justify-between p-2 sm:p-5 md:p-7 safe-area-inset">
      {/* Viñeta cinematográfica + líneas de escaneo sutiles de monitor TV */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(4,9,18,0.38) 100%)',
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none opacity-20"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.04) 0px, rgba(255,255,255,0.04) 1px, transparent 1px, transparent 3px)',
        }}
      />

      {/* Marcos de visor de cámara de TV (viewfinder brackets + retícula central) */}
      <div className="fixed inset-1.5 sm:inset-3 md:inset-5 pointer-events-none">
        <div className="absolute top-0 left-0 w-5 h-5 sm:w-9 sm:h-9 border-t-2 border-l-2 border-white/35" />
        <div className="absolute top-0 right-0 w-5 h-5 sm:w-9 sm:h-9 border-t-2 border-r-2 border-white/35" />
        <div className="absolute bottom-0 left-0 w-5 h-5 sm:w-9 sm:h-9 border-b-2 border-l-2 border-white/35" />
        <div className="absolute bottom-0 right-0 w-5 h-5 sm:w-9 sm:h-9 border-b-2 border-r-2 border-white/35" />

        {/* Marco interior sutil de área segura (solo pantallas grandes) */}
        <div className="hidden sm:block absolute inset-4 md:inset-6 border border-white/[0.06] rounded-sm" />

        {/* Retícula central muy sutil de enfoque de cámara */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 sm:w-6 sm:h-6 opacity-20">
          <div className="absolute top-1/2 left-0 right-0 h-px bg-white" />
          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white" />
        </div>
      </div>

      {/* BARRA SUPERIOR COMPACTA (Móvil / pantallas estrechas: cero desbordes) */}
      <div className="relative flex flex-col items-center gap-1 sm:hidden w-full">
        <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/45 backdrop-blur-sm border border-rose-500/45 shrink-0">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-85" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
            </span>
            <span className="font-mono text-[10px] font-black tracking-wider text-rose-300">
              REP
            </span>
            <span className="font-mono text-[10px] font-bold text-slate-200 tabular-nums">
              #{clip.pointNumber}
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hud-glass-subtle min-w-0">
            <Trophy
              className={`w-3 h-3 shrink-0 ${didIWin ? 'text-limefront' : 'text-orange-400'}`}
            />
            <span className="font-display text-[11px] font-extrabold text-white truncate max-w-[82px]">
              {clip.scorerName}
            </span>
            <span className="font-display text-xs font-extrabold tabular-nums shrink-0 flex items-center gap-0.5">
              <span className={localTeam === 'A' ? 'text-limefront' : 'text-white'}>
                {clip.scoresAfter.A}
              </span>
              <span className="text-slate-400">–</span>
              <span className={localTeam === 'B' ? 'text-limefront' : 'text-white'}>
                {clip.scoresAfter.B}
              </span>
            </span>
          </div>

          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/45 backdrop-blur-sm border border-white/15 font-mono text-[10px] font-bold text-white tabular-nums shrink-0">
            <span>{formatTimecode(playbackTime)}</span>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/35 backdrop-blur-sm border border-white/10 text-[9.5px] font-bold text-slate-200 tabular-nums">
          <span className="text-cyan-300 font-mono">{activeCamMeta.short}</span>
          {clip.maxSpeedKmh > 0 && (
            <>
              <span className="text-white/25">·</span>
              <span>{clip.maxSpeedKmh} km/h</span>
            </>
          )}
          {clip.rallyCount > 1 && (
            <>
              <span className="text-white/25">·</span>
              <span className="text-limefront">×{clip.rallyCount}</span>
            </>
          )}
          {isSlowMo && (
            <>
              <span className="text-white/25">·</span>
              <span className="text-amber-300 font-mono">{effectiveSpeed}×</span>
            </>
          )}
        </div>
      </div>

      {/* BARRA SUPERIOR DE CÁMARA TV (Desktop / Tablet) */}
      <div className="relative hidden sm:grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        {/* Izquierda: ● REC + REPETICIÓN + Cámara activa */}
        <div className="flex flex-col items-start gap-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-black/50 backdrop-blur-sm border border-rose-500/45 shadow-hud">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black tracking-widest text-rose-400">
              <span>REC</span>
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-85" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.95)]" />
              </span>
            </span>
            <span className="text-white/25 text-xs">|</span>
            <span className="font-display text-xs font-extrabold tracking-widest text-white uppercase">
              REPETICIÓN
            </span>
            <span className="text-white/25 text-xs">·</span>
            <span className="font-mono text-[11px] font-bold text-slate-200 tabular-nums">
              PTO #{clip.pointNumber}
            </span>
          </div>

          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-black/45 backdrop-blur-sm text-[10px] font-mono font-bold text-cyan-200 border border-white/15">
            <Video className="w-3 h-3 text-cyan-300" />
            <span>{activeCamMeta.camNumber}</span>
            <span className="text-white/30">·</span>
            <span className="text-white uppercase tracking-wider">{activeCamMeta.short}</span>
            <span className="hidden md:inline text-white/30">·</span>
            <span className="hidden md:inline text-slate-300">HDTV 60FPS</span>
          </div>
        </div>

        {/* Centro: Scorebug de transmisión TV */}
        <div className="flex flex-col items-center">
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full hud-glass-subtle shadow-hud border border-white/15">
            <div className="flex items-center gap-1.5">
              <Trophy
                className={`w-4 h-4 shrink-0 ${didIWin ? 'text-limefront' : 'text-orange-400'}`}
              />
              <span className="font-display text-xs md:text-sm font-extrabold text-white max-w-[120px] truncate">
                {clip.scorerName}
              </span>
            </div>
            <span className="text-slate-600">|</span>
            <div className="flex items-center gap-1.5 font-display text-lg font-extrabold text-white tabular-nums leading-none">
              <span className={localTeam === 'A' ? 'text-limefront' : 'text-white'}>
                {clip.scoresAfter.A}
              </span>
              <span className="text-slate-500 text-sm">–</span>
              <span className={localTeam === 'B' ? 'text-limefront' : 'text-white'}>
                {clip.scoresAfter.B}
              </span>
            </div>
            <span className="hidden md:inline text-slate-600">|</span>
            <span className="hidden md:inline text-[11px] font-bold text-slate-200">
              {reasonMeta.title}
            </span>
          </div>

          {(clip.maxSpeedKmh > 0 || clip.rallyCount > 1) && (
            <div className="mt-1 inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full hud-glass-subtle text-[10px] font-bold text-white tabular-nums">
              {clip.maxSpeedKmh > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Gauge className="w-3 h-3 text-cyan-300" />
                  Máx {clip.maxSpeedKmh} km/h
                </span>
              )}
              {clip.rallyCount > 1 && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="inline-flex items-center gap-0.5 text-limefront">
                    <Flame className="w-3 h-3" />
                    {clip.rallyCount} golpes
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Derecha: Timecode de cámara TV + Cámara lenta */}
        <div className="flex flex-col items-end gap-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-black/50 backdrop-blur-sm border border-white/15 font-mono text-[11px] font-bold text-white tabular-nums">
            <span className="text-slate-400">TC</span>
            <span>{formatTimecode(playbackTime)}</span>
            <span className="hidden md:inline text-slate-500">/</span>
            <span className="hidden md:inline text-slate-400">{formatTimecode(duration)}</span>
          </div>
          {isSlowMo && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/60 font-mono text-[10px] font-extrabold text-amber-200 tracking-wider animate-pop-in">
              CÁMARA LENTA · {effectiveSpeed}×
            </span>
          )}
        </div>
      </div>

      {/* BARRA INFERIOR: Telemetría visual de cámara TV + botón Saltar */}
      <div className="relative flex items-end justify-between gap-3 text-[10px] font-mono font-bold tracking-wider text-white/55">
        <div className="hidden sm:block px-2 py-0.5 rounded bg-black/40 border border-white/10">
          F2.8 · 1/1000 · AF-C
        </div>

        <button
          type="button"
          data-pad-skip="true"
          onClick={onSkip}
          disabled={waitingForOthers}
          className={`ml-auto pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full sm:rounded-xl border font-sans text-xs font-bold tracking-normal transition backdrop-blur-md active:scale-95 ${
            waitingForOthers
              ? 'bg-black/45 border-white/15 text-slate-300 cursor-default'
              : 'bg-black/50 hover:bg-black/75 border-white/25 text-white shadow-hud'
          }`}
        >
          {waitingForOthers ? (
            'Esperando jugadores...'
          ) : (
            <>
              Saltar
              {!touchControlsActive && (
                <span className="hidden sm:inline text-[10px] font-mono text-slate-300 bg-white/10 px-1.5 py-0.5 rounded">
                  Espacio
                </span>
              )}
              <FastForward className="w-3.5 h-3.5 text-limefront" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
