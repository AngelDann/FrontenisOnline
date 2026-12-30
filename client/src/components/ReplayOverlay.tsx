import {
  POINT_REASON_LABELS,
  type ReplayCameraAngle,
  type ReplaySpeed,
  type Team,
} from '@frontenis/shared';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Flame,
  Gauge,
  RotateCcw,
  Trophy,
  Video,
} from 'lucide-react';
import {
  REPLAY_CAMERA_PRESETS,
  type PointReplayClip,
} from '../game/ReplaySystem';
import { KeyCap } from './InputGlyph';

export interface ReplayOverlayProps {
  clip: PointReplayClip;
  clipIndex: number;
  totalClips: number;
  playbackTime: number;
  activeCamera: Exclude<ReplayCameraAngle, 'auto'>;
  selectedCamera: ReplayCameraAngle;
  speedSetting: ReplaySpeed;
  effectiveSpeed: number;
  localTeam: Team;
  canSkip: boolean;
  waitingForName: string;
  onSelectCamera: (angle: ReplayCameraAngle) => void;
  onSelectSpeed: (speed: ReplaySpeed) => void;
  onRestart: () => void;
  onSeek: (time: number) => void;
  onSelectClipIndex: (index: number) => void;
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

const SPEED_OPTIONS: Array<{ value: ReplaySpeed; label: string }> = [
  { value: 'auto', label: 'AUTO' },
  { value: 0.35, label: '0.35×' },
  { value: 0.65, label: '0.65×' },
  { value: 1, label: '1×' },
];

export function ReplayOverlay({
  clip,
  clipIndex,
  totalClips,
  playbackTime,
  activeCamera,
  selectedCamera,
  speedSetting,
  effectiveSpeed,
  localTeam,
  canSkip,
  waitingForName,
  onSelectCamera,
  onSelectSpeed,
  onRestart,
  onSeek,
  onSelectClipIndex,
  onSkip,
}: ReplayOverlayProps) {
  const reasonMeta = POINT_REASON_LABELS[clip.reason];
  const didIWin = clip.winner === localTeam;
  const activeCamMeta =
    REPLAY_CAMERA_PRESETS.find((c) => c.id === activeCamera) ?? REPLAY_CAMERA_PRESETS[1];

  const duration = Math.max(0.5, clip.duration);
  const progressPct = Math.min(100, Math.max(0, (playbackTime / duration) * 100));
  const impactPct = Math.min(98, Math.max(2, (clip.impactTime / duration) * 100));
  const isSlowMo = effectiveSpeed < 0.9;

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Viñeta sutil cinematográfica de transmisión TV */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(6,12,24,0.42) 100%)',
        }}
      />

      {/* Marcos de visor de cámara en vivo (viewfinder brackets) */}
      <div className="fixed inset-3 md:inset-5 pointer-events-none">
        <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-white/35 rounded-tl-md" />
        <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-white/35 rounded-tr-md" />
        <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-white/35 rounded-bl-md" />
        <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-white/35 rounded-br-md" />
      </div>

      {/* BARRA SUPERIOR */}
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        {/* Izquierda: ● REC / REPETICIÓN + Cámara activa + Archivo de puntos */}
        <div className="flex flex-col items-start gap-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full hud-glass border border-rose-500/45 shadow-hud">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-80" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
            </span>
            <span className="font-display text-xs font-extrabold tracking-widest text-white uppercase">
              REPETICIÓN
            </span>
            <span className="text-slate-500 text-xs">·</span>
            <span className="text-[11px] font-bold text-slate-200 tabular-nums">
              PTO #{clip.pointNumber}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hud-glass text-[10px] font-extrabold text-cyan-200 border border-cyan-400/35">
              <Video className="w-3 h-3" />
              <span>{activeCamMeta.camNumber}</span>
              <span className="text-slate-400">·</span>
              <span className="text-white uppercase tracking-wide">{activeCamMeta.short}</span>
              {selectedCamera === 'auto' && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded bg-cyan-400/20 text-[9px] text-cyan-200">
                  AUTO
                </span>
              )}
            </div>

            {totalClips > 1 && (
              <div className="pointer-events-auto inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full hud-glass border border-white/15">
                <button
                  type="button"
                  disabled={clipIndex <= 0}
                  onClick={() => onSelectClipIndex(clipIndex - 1)}
                  className="w-5 h-5 rounded-full flex items-center justify-center text-slate-200 hover:bg-white/15 disabled:opacity-30 transition"
                  title="Punto grabado anterior"
                  aria-label="Punto anterior"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[10px] font-mono font-bold text-slate-300 px-1 tabular-nums">
                  {clipIndex + 1}/{totalClips}
                </span>
                <button
                  type="button"
                  disabled={clipIndex >= totalClips - 1}
                  onClick={() => onSelectClipIndex(clipIndex + 1)}
                  className="w-5 h-5 rounded-full flex items-center justify-center text-slate-200 hover:bg-white/15 disabled:opacity-30 transition"
                  title="Siguiente punto grabado"
                  aria-label="Siguiente punto"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Centro: Scorebug del punto repetido */}
        <div className="flex flex-col items-center">
          <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-full hud-glass shadow-hud border border-white/15">
            <div className="flex items-center gap-1.5">
              <Trophy
                className={`w-4 h-4 shrink-0 ${didIWin ? 'text-limefront' : 'text-orange-400'}`}
              />
              <span className="font-display text-xs md:text-sm font-extrabold text-white max-w-[130px] truncate">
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
            <span className="hidden sm:inline text-slate-600">|</span>
            <span className="hidden sm:inline text-[11px] font-bold text-slate-200">
              {reasonMeta.title}
            </span>
          </div>

          {(clip.maxSpeedKmh > 0 || clip.rallyCount > 1) && (
            <div className="mt-1.5 inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full hud-glass text-[10px] font-bold text-white tabular-nums">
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

        {/* Derecha: Timecode + indicador de cámara lenta */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full hud-glass border border-white/15 font-mono text-[11px] font-bold text-white tabular-nums">
            <span>{formatTimecode(playbackTime)}</span>
            <span className="text-slate-500">/</span>
            <span className="text-slate-400">{formatTimecode(duration)}</span>
          </div>
          {isSlowMo && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-[10px] font-extrabold text-amber-200 tracking-wide animate-pop-in">
              CÁMARA LENTA · {effectiveSpeed}×
            </span>
          )}
        </div>
      </div>

      {/* BARRA INFERIOR: Línea de tiempo + Cámaras + Velocidad + Saltar */}
      <div className="relative w-full max-w-4xl mx-auto flex flex-col gap-2 pointer-events-auto">
        {/* Línea de tiempo interactiva con marcador de impacto */}
        <div
          className="relative h-5 flex items-center cursor-pointer group"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            onSeek(pct * duration);
          }}
          title="Clic para saltar a un instante del punto"
        >
          <div className="w-full h-1.5 group-hover:h-2 transition-all rounded-full bg-slate-950/80 border border-white/20 overflow-hidden relative">
            <div
              className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-75"
              style={{
                width: `${progressPct}%`,
                background: isSlowMo
                  ? 'linear-gradient(90deg, #f59e0b, #fde047)'
                  : 'linear-gradient(90deg, #22d3ee, #d9ff3f)',
              }}
            />
          </div>
          {/* Marcador vertical del momento decisivo del punto */}
          <div
            className="absolute top-1 bottom-1 w-0.5 bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)] pointer-events-none"
            style={{ left: `${impactPct}%` }}
            title="Momento del punto"
          />
          <div
            className="absolute w-3.5 h-3.5 rounded-full bg-white border-2 border-slate-950 shadow-[0_0_10px_rgba(255,255,255,0.9)] -translate-x-1/2 pointer-events-none"
            style={{ left: `${progressPct}%` }}
          />
        </div>

        {/* Controles de realización en vivo */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-2xl hud-glass shadow-hud border border-white/15">
          {/* Selector de ángulos de cámara */}
          <div className="flex flex-wrap items-center gap-1">
            <Camera className="w-3.5 h-3.5 text-slate-400 ml-1 mr-0.5 hidden sm:block" />
            {REPLAY_CAMERA_PRESETS.map((preset) => {
              const isSelected = selectedCamera === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectCamera(preset.id)}
                  title={`${preset.label} (Tecla ${preset.keyHint})`}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold transition ${
                    isSelected
                      ? 'bg-cyan-400 text-slate-950 shadow-[0_0_14px_rgba(34,211,238,0.45)]'
                      : 'text-slate-200 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <span className="opacity-65 text-[9px] font-mono hidden md:inline">
                    {preset.keyHint}
                  </span>
                  <span>{preset.short}</span>
                </button>
              );
            })}
          </div>

          {/* Velocidad + Repetir + Saltar */}
          <div className="flex items-center gap-1.5 ml-auto">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-950/65 border border-white/10">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => onSelectSpeed(opt.value)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition tabular-nums ${
                    speedSetting === opt.value
                      ? 'bg-white/20 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onRestart}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
              title="Ver repetición desde el inicio (R)"
              aria-label="Reiniciar repetición"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {canSkip ? (
              <button
                type="button"
                onClick={onSkip}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-limefront hover:bg-lime-300 text-slate-950 font-display text-xs font-extrabold tracking-wide shadow-[0_0_18px_rgba(217,255,63,0.45)] active:scale-95 transition"
                title="Saltar repetición y continuar la partida (Espacio / Enter)"
              >
                <FastForward className="w-3.5 h-3.5 fill-current" />
                <span>SALTAR</span>
                <span className="hidden sm:inline-flex opacity-80">
                  <KeyCap label="Espacio" size="xs" />
                </span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-white/15 text-[11px] font-bold text-slate-300">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span className="truncate max-w-[160px]">
                  Esperando a {waitingForName}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
