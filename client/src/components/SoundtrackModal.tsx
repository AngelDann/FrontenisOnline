import {
  Check,
  Copy,
  Disc3,
  ExternalLink,
  Music,
  Pause,
  Play,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ARTIST_CREDITS,
  MOOD_META,
  SOUNDTRACK_TRACKS,
  buildFullCreditsText,
  formatTime,
  type SoundtrackTrack,
  type TrackMood,
} from '../lib/soundtrack';
import { soundEngine } from '../lib/soundEngine';

export interface MusicPlaybackSnapshot {
  track: SoundtrackTrack;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  adaptiveMode: boolean;
  isLoading: boolean;
  usingFallback: boolean;
  durationsById: Record<string, number>;
}

interface SoundtrackModalProps {
  playback: MusicPlaybackSnapshot;
  musicEnabled: boolean;
  muted: boolean;
  musicVolume: number;
  initialTab?: 'tracks' | 'credits';
  onSelectTrack: (trackId: string) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onToggleShuffle: () => void;
  onToggleAdaptive: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onClose: () => void;
}

type MoodFilter = 'all' | TrackMood;

export function SoundtrackModal({
  playback,
  musicEnabled,
  muted,
  musicVolume,
  initialTab = 'tracks',
  onSelectTrack,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onToggleAdaptive,
  onVolumeChange,
  onToggleMute,
  onClose,
}: SoundtrackModalProps) {
  const [tab, setTab] = useState<'tracks' | 'credits'>(initialTab);
  const [moodFilter, setMoodFilter] = useState<MoodFilter>('all');
  const [query, setQuery] = useState('');
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedTrackId, setCopiedTrackId] = useState<string | null>(null);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SOUNDTRACK_TRACKS.filter((t) => {
      if (moodFilter !== 'all' && t.mood !== moodFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.genre.toLowerCase().includes(q) ||
        t.license.toLowerCase().includes(q)
      );
    });
  }, [moodFilter, query]);

  const activeTrack = playback.track;
  const activeDuration = playback.duration || activeTrack.durationSec || 0;
  const activeMood = MOOD_META[activeTrack.mood];
  const isAudiblyPlaying = playback.isPlaying && musicEnabled && !muted;

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(buildFullCreditsText());
      setCopiedAll(true);
      soundEngine.playUiClick();
      window.setTimeout(() => setCopiedAll(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyOne = async (track: SoundtrackTrack) => {
    try {
      await navigator.clipboard.writeText(track.attribution);
      setCopiedTrackId(track.id);
      soundEngine.playUiClick();
      window.setTimeout(() => setCopiedTrackId(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-2.5 sm:p-5 safe-area-inset"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-3xl hud-glass border border-white/15 shadow-hud overflow-hidden animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-white/15 shadow-lg"
              style={{
                background: `linear-gradient(135deg, ${activeTrack.accentColor}33, rgba(15,23,42,0.9))`,
              }}
            >
              <Music className="w-5 h-5" style={{ color: activeTrack.accentColor }} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-none truncate">
                Banda Sonora &amp; Créditos
              </h2>
              <p className="text-xs text-slate-300 mt-1 truncate">
                {SOUNDTRACK_TRACKS.length} pistas · NCS Top 50 · Drift Phonk · Dance Rock · Pop y más
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-300 hover:bg-white/10 hover:text-white transition shrink-0"
            aria-label="Cerrar banda sonora"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Now Playing Hero Bar (siempre visible arriba estilo FIFA / Rocket League) */}
        <div
          className="shrink-0 px-5 sm:px-6 py-4 border-b border-white/10 relative"
          style={{
            background: `linear-gradient(110deg, ${activeTrack.accentColor}20 0%, rgba(15,25,40,0.85) 55%, rgba(10,16,28,0.95) 100%)`,
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            {/* Vinyl / Equalizer badge */}
            <div className="flex items-center gap-3.5 flex-1 min-w-0">
              <div
                className="w-14 h-14 rounded-2xl shrink-0 flex items-center justify-center relative border border-white/20 shadow-lg"
                style={{
                  background: `radial-gradient(circle at 30% 30%, ${activeTrack.accentColor}66, #0f172a 75%)`,
                }}
              >
                <Disc3
                  className={`w-8 h-8 text-white/90 ${isAudiblyPlaying ? 'animate-spin' : ''}`}
                  style={{ animationDuration: '5s' }}
                />
                {isAudiblyPlaying && (
                  <div className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-md bg-slate-950 border border-white/20 flex items-end gap-[2px] h-4">
                    <span
                      className="w-[2.5px] h-2.5 rounded-full eq-bar-1"
                      style={{ backgroundColor: activeTrack.accentColor }}
                    />
                    <span
                      className="w-[2.5px] h-2.5 rounded-full eq-bar-2"
                      style={{ backgroundColor: activeTrack.accentColor }}
                    />
                    <span
                      className="w-[2.5px] h-2.5 rounded-full eq-bar-3"
                      style={{ backgroundColor: activeTrack.accentColor }}
                    />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
                    {playback.usingFallback ? 'Synth local (fallback)' : 'Ahora sonando'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold border ${activeMood.badgeClass}`}
                  >
                    {activeMood.shortLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-white/10 text-slate-200 border border-white/15">
                    {activeTrack.license}
                  </span>
                </div>
                <div className="font-display text-lg sm:text-xl font-bold text-white truncate mt-0.5 leading-tight">
                  {activeTrack.title}
                </div>
                <div className="text-xs text-slate-200/90 truncate">
                  {activeTrack.artist} · <span className="text-slate-400">{activeTrack.genre}</span>
                </div>
              </div>
            </div>

            {/* Playback controls */}
            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`p-2 rounded-xl border transition ${
                  playback.shuffle
                    ? 'border-limefront/50 bg-limefront/15 text-limefront'
                    : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                }`}
                title={playback.shuffle ? 'Aleatorio activo' : 'Orden secuencial'}
                aria-label="Alternar aleatorio"
              >
                <Shuffle className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="Pista anterior (B)"
                aria-label="Pista anterior"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="w-11 h-11 rounded-2xl text-slate-950 flex items-center justify-center shadow-lg hover:brightness-110 active:scale-95 transition"
                style={{ backgroundColor: activeTrack.accentColor }}
                title={isAudiblyPlaying ? 'Pausar música' : 'Reproducir música'}
                aria-label={isAudiblyPlaying ? 'Pausar música' : 'Reproducir música'}
              >
                {isAudiblyPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="Siguiente pista (N)"
                aria-label="Siguiente pista"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onToggleAdaptive}
                className={`px-2.5 py-2 rounded-xl border text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 transition ${
                  playback.adaptiveMode
                    ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                    : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                }`}
                title="Cuando está activo, elige pistas por ambiente al cambiar entre menú y partido (nunca corta canciones por punto)"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Adaptativa</span>
              </button>
            </div>
          </div>

          {/* Seekbar + Volume */}
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2.5 flex-1">
              <span className="text-[11px] font-mono text-slate-300 w-9 text-right tabular-nums">
                {formatTime(playback.currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, activeDuration)}
                step={0.5}
                value={Math.min(playback.currentTime, Math.max(1, activeDuration))}
                disabled={playback.usingFallback || activeDuration <= 0}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="flex-1 h-1.5 accent-[#d9ff3f] cursor-pointer disabled:opacity-40"
                aria-label="Progreso de la canción"
              />
              <span className="text-[11px] font-mono text-slate-400 w-9 tabular-nums">
                {activeDuration > 0 ? formatTime(activeDuration) : '--:--'}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:w-40 shrink-0">
              <button
                type="button"
                onClick={onToggleMute}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
                title={muted ? 'Quitar silencio' : 'Silenciar'}
              >
                {muted || musicVolume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-300" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : musicVolume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="flex-1 h-1.5 accent-cyan-400 cursor-pointer"
                aria-label="Volumen de música"
              />
              <span className="text-[10px] font-mono text-slate-300 w-8 text-right tabular-nums">
                {muted ? '0%' : `${Math.round(musicVolume * 100)}%`}
              </span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 pt-3.5 pb-2 border-b border-white/10 bg-slate-950/30">
          <div
            role="tablist"
            aria-label="Banda sonora"
            className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900/80 border border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'tracks'}
              onClick={() => {
                soundEngine.playUiClick();
                setTab('tracks');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === 'tracks'
                  ? 'bg-limefront text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Pistas ({SOUNDTRACK_TRACKS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'credits'}
              onClick={() => {
                soundEngine.playUiClick();
                setTab('credits');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === 'credits'
                  ? 'bg-cyan-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Créditos y Licencias
            </button>
          </div>

          {tab === 'credits' && (
            <button
              type="button"
              onClick={handleCopyAll}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center gap-1.5 transition"
            >
              {copiedAll ? (
                <>
                  <Check className="w-3.5 h-3.5 text-limefront" />
                  <span className="text-limefront">¡Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar créditos</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-3">
          {tab === 'tracks' ? (
            <>
              {/* Filters & search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: 'all', label: 'Todas' },
                      { id: 'menu', label: 'Menú' },
                      { id: 'normal', label: 'Partido' },
                      { id: 'intense', label: 'Intenso' },
                      { id: 'clutch', label: 'Clutch' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        setMoodFilter(opt.id);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border transition ${
                        moodFilter === opt.id
                          ? 'bg-white text-slate-950 border-white'
                          : 'bg-slate-900/60 text-slate-300 border-white/10 hover:border-white/30'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar pista o autor..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-900/75 border border-white/10 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-limefront/60"
                  />
                </div>
              </div>

              {/* Tracklist */}
              <div className="space-y-2">
                {filteredTracks.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No se encontraron pistas con ese filtro.
                  </div>
                ) : (
                  filteredTracks.map((track, idx) => {
                    const isActive = track.id === activeTrack.id;
                    const mood = MOOD_META[track.mood];
                    const dur = playback.durationsById[track.id] ?? track.durationSec;

                    return (
                      <div
                        key={track.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectTrack(track.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectTrack(track.id);
                          }
                        }}
                        className={`group flex items-center gap-3 p-3 rounded-2xl border cursor-pointer transition ${
                          isActive
                            ? 'bg-white/10 border-white/30 shadow-md'
                            : 'bg-slate-900/50 border-white/10 hover:bg-white/[0.07] hover:border-white/20'
                        }`}
                        style={
                          isActive
                            ? {
                                borderColor: `${track.accentColor}88`,
                                boxShadow: `0 0 18px ${track.accentColor}20`,
                              }
                            : undefined
                        }
                      >
                        {/* Track number / EQ indicator */}
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-white/10 font-mono text-xs font-bold"
                          style={{
                            backgroundColor: isActive
                              ? `${track.accentColor}26`
                              : 'rgba(15,23,42,0.7)',
                            color: isActive ? track.accentColor : '#94a3b8',
                          }}
                        >
                          {isActive && isAudiblyPlaying ? (
                            <div className="flex items-end gap-[2px] h-3.5">
                              <span
                                className="w-[2.5px] h-3 rounded-full eq-bar-1"
                                style={{ backgroundColor: track.accentColor }}
                              />
                              <span
                                className="w-[2.5px] h-3 rounded-full eq-bar-2"
                                style={{ backgroundColor: track.accentColor }}
                              />
                              <span
                                className="w-[2.5px] h-3 rounded-full eq-bar-3"
                                style={{ backgroundColor: track.accentColor }}
                              />
                            </div>
                          ) : isActive ? (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          ) : (
                            <span className="group-hover:hidden">{idx + 1}</span>
                          )}
                          {!isActive && (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5 hidden group-hover:block text-white" />
                          )}
                        </div>

                        {/* Track details */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-bold text-sm truncate ${
                                isActive ? 'text-white' : 'text-slate-100'
                              }`}
                            >
                              {track.title}
                            </span>
                            <span
                              className={`hidden sm:inline-flex px-1.5 py-0.5 rounded-full text-[9px] font-extrabold border shrink-0 ${mood.badgeClass}`}
                            >
                              {mood.shortLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-slate-300 mt-0.5 truncate">
                            <span className="font-semibold" style={isActive ? { color: track.accentColor } : undefined}>
                              {track.artist}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="text-slate-400 truncate">{track.genre}</span>
                          </div>
                        </div>

                        {/* Meta right */}
                        <div className="flex items-center gap-2.5 shrink-0">
                          {track.bpm && (
                            <span className="hidden md:inline text-[10px] font-mono text-slate-400">
                              {track.bpm} BPM
                            </span>
                          )}
                          <span className="hidden sm:inline px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-semibold text-slate-300">
                            {track.license}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400 w-10 text-right tabular-nums">
                            {dur ? formatTime(dur) : '--:--'}
                          </span>
                          <a
                            href={track.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/10 transition"
                            title={`Ver fuente oficial (${track.sourceName})`}
                            aria-label={`Abrir página de ${track.title}`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-400/25 text-xs text-cyan-100 leading-relaxed">
                Playlist cargada: <strong>NCS: The Top 50 Biggest Songs</strong> (uso privado con
                amigos). Las pistas se alojan localmente en{' '}
                <code className="px-1.5 py-0.5 rounded bg-slate-950/70 text-cyan-200">
                  client/public/audio/
                </code>
                . Si en algún momento publicas el juego comercialmente, NCS requiere licencia en{' '}
                <a
                  href="https://ncs.io/licensing"
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-cyan-200 hover:text-white"
                >
                  ncs.io/licensing
                </a>
                .
              </div>

              {ARTIST_CREDITS.map((group) => (
                <div
                  key={group.artist}
                  className="rounded-2xl bg-slate-900/60 border border-white/10 overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-white/[0.04] border-b border-white/10">
                    <div>
                      <div className="font-display font-bold text-base text-white">
                        {group.artist}
                      </div>
                      <a
                        href={group.siteUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-cyan-300 hover:underline inline-flex items-center gap-1"
                      >
                        {group.siteLabel}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <a
                      href={group.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-slate-100 transition inline-flex items-center gap-1"
                    >
                      {group.license}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="divide-y divide-white/5">
                    {group.tracks.map((track) => (
                      <div
                        key={track.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: track.accentColor }}
                            />
                            <span className="font-bold text-sm text-white">{track.title}</span>
                            <span className="text-[11px] text-slate-400">· {track.genre}</span>
                            {track.isrc && (
                              <span className="text-[10px] font-mono text-slate-500">
                                ISRC: {track.isrc}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-300 mt-1.5 leading-relaxed">
                            {track.attribution}
                          </p>
                          <div className="flex items-center gap-3 mt-1.5 text-[11px]">
                            <a
                              href={track.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-300 hover:underline inline-flex items-center gap-1"
                            >
                              Fuente ({track.sourceName})
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <a
                              href={track.licenseUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-400 hover:text-white hover:underline inline-flex items-center gap-1"
                            >
                              Licencia {track.license}
                            </a>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopyOne(track)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 shrink-0 self-start transition"
                        >
                          {copiedTrackId === track.id ? (
                            <>
                              <Check className="w-3 h-3 text-limefront" />
                              <span className="text-limefront">Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <div className="rounded-2xl bg-slate-900/45 border border-white/10 p-4 text-xs text-slate-300">
                <div className="font-bold text-white mb-1">
                  Motor de respaldo procedural (Web Audio API)
                </div>
                Frontenis Online conserva además sus 7 pistas originales sintetizadas por código
                como respaldo automático en caso de que algún archivo MP3 no pueda cargarse.
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 sm:px-6 py-3 border-t border-white/10 bg-slate-950/40 flex items-center justify-between text-[11px] text-slate-400">
          <span>Atajos en partido: N (siguiente) · B (anterior) · M (banda sonora)</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold transition"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
