import {
  CHARACTER_ROSTER,
  RACKET_ROSTER,
  getCharacterDef,
  getCombinedModifiers,
  getLoadoutSynergy,
  getRacketDef,
  type CharacterId,
  type PlayTier,
  type RacketId,
} from '@frontenis/shared';
import {
  ArrowLeft,
  Check,
  Crosshair,
  Flame,
  Gauge,
  Headphones,
  Map,
  Moon,
  Rotate3d,
  Shield,
  ShieldCheck,
  Skull,
  Sparkles,
  Sun,
  Sunset,
  Swords,
  Trees,
  Trophy,
  User,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { COURT_THEME_INFO, getCourtThemeInfo } from '../lib/courtThemes';
import { soundEngine } from '../lib/soundEngine';
import type { CourtTheme, LightingPreset } from '../lib/storage';
import { PlayTierPicker } from './PlayTierPicker';
import { RacketIcon } from './RacketIcon';

export type LoadoutTab = 'character' | 'racket' | 'court';

export interface LoadoutPreviewState {
  characterId: CharacterId;
  racketId: RacketId;
  courtTheme: CourtTheme;
  focus: LoadoutTab;
  userYaw: number;
}

interface LoadoutScreenProps {
  characterId: CharacterId;
  racketId: RacketId;
  courtTheme: CourtTheme;
  lightingPreset: LightingPreset;
  playTier: PlayTier;
  initialTab?: LoadoutTab;
  onChangeCharacter: (id: CharacterId) => void;
  onChangeRacket: (id: RacketId) => void;
  onChangeCourtTheme: (theme: CourtTheme) => void;
  onChangeLighting: (preset: LightingPreset) => void;
  onChangePlayTier: (tier: PlayTier) => void;
  onOpenTierInfo: () => void;
  onPreviewChange: (preview: LoadoutPreviewState) => void;
  onBack: (saved?: boolean) => void;
}

const STAT_META = [
  { key: 'speed', label: 'Velocidad', short: 'VEL', color: '#38bdf8', icon: Gauge },
  { key: 'power', label: 'Potencia', short: 'POT', color: '#f97316', icon: Flame },
  { key: 'stamina', label: 'Estamina', short: 'EST', color: '#a3e635', icon: Zap },
  { key: 'control', label: 'Control', short: 'CON', color: '#2dd4bf', icon: Crosshair },
] as const;

const COURT_ICONS = {
  clasica: Trees,
  pelotari: Flame,
  alba: Skull,
  kai: Headphones,
  bruno: Crosshair,
} as const;

function formatDelta(val: number): string {
  if (val > 0) return `+${val}`;
  if (val < 0) return `${val}`;
  return '0';
}

function formatPct(mult: number, invert = false): string {
  const pct = Math.round(((invert ? 2 - mult : mult) - 1) * 100);
  if (pct > 0) return `+${pct}%`;
  return `${pct}%`;
}

export function LoadoutScreen({
  characterId,
  racketId,
  courtTheme,
  lightingPreset,
  playTier,
  initialTab = 'character',
  onChangeCharacter,
  onChangeRacket,
  onChangeCourtTheme,
  onChangeLighting,
  onChangePlayTier,
  onOpenTierInfo,
  onPreviewChange,
  onBack,
}: LoadoutScreenProps) {
  const isCompetitive = playTier === 'competitive';
  const [tab, setTab] = useState<LoadoutTab>(initialTab);
  const [hoveredChar, setHoveredChar] = useState<CharacterId | null>(null);
  const [hoveredRacket, setHoveredRacket] = useState<RacketId | null>(null);
  const [hoveredCourt, setHoveredCourt] = useState<CourtTheme | null>(null);
  const [userYaw, setUserYaw] = useState(0);
  const [mobileShowStats, setMobileShowStats] = useState(false);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });

  const previewCharId = hoveredChar ?? characterId;
  const previewRacketId = hoveredRacket ?? racketId;
  const previewCourtTheme = hoveredCourt ?? courtTheme;
  const isHoverPreview =
    (tab === 'character' && hoveredChar !== null && hoveredChar !== characterId) ||
    (tab === 'racket' && hoveredRacket !== null && hoveredRacket !== racketId) ||
    (tab === 'court' && hoveredCourt !== null && hoveredCourt !== courtTheme);

  // Sincronizar el escaparate 3D con la selección / hover en vivo
  useEffect(() => {
    onPreviewChange({
      characterId: previewCharId,
      racketId: previewRacketId,
      courtTheme: previewCourtTheme,
      focus: tab,
      userYaw,
    });
  }, [previewCharId, previewRacketId, previewCourtTheme, tab, userYaw, onPreviewChange]);

  const activeChar = getCharacterDef(characterId);
  const activeRacket = getRacketDef(racketId);
  const activeCourt = getCourtThemeInfo(courtTheme);

  const shownChar = getCharacterDef(previewCharId);
  const shownRacket = getRacketDef(previewRacketId);
  const shownCourt = getCourtThemeInfo(previewCourtTheme);
  const combined = getCombinedModifiers(previewCharId, previewRacketId);
  const synergy = getLoadoutSynergy(previewCharId, previewRacketId);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tab === 'court') return;
    dragRef.current = { active: true, lastX: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    setUserYaw((y) => y + dx * 0.012);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const switchTab = (next: LoadoutTab) => {
    soundEngine.playUiClick();
    setHoveredChar(null);
    setHoveredRacket(null);
    setHoveredCourt(null);
    setTab(next);
  };

  const cycleLighting = () => {
    soundEngine.playUiClick();
    const order: LightingPreset[] = ['morning', 'golden', 'night'];
    const idx = order.indexOf(lightingPreset);
    onChangeLighting(order[(idx + 1) % order.length]);
  };

  const LightingIcon =
    lightingPreset === 'morning' ? Sun : lightingPreset === 'night' ? Moon : Sunset;
  const lightingLabel =
    lightingPreset === 'morning' ? 'Mañana' : lightingPreset === 'night' ? 'Noche' : 'Tarde';

  const ShownCourtIcon = COURT_ICONS[shownCourt.id];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4 md:p-6 [@media(max-height:520px)]:p-2 safe-area-inset overflow-hidden pointer-events-none select-none">
      {/* BARRA SUPERIOR (1 sola fila compacta en móvil) */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-3 shrink-0 pointer-events-auto">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onBack(false);
            }}
            aria-label="Volver al menú"
            className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-xl hud-glass hover:border-limefront/60 text-white font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 sm:gap-2 transition"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Menú</span>
          </button>
          <h1 className="hidden md:block [@media(max-height:520px)]:hidden font-display text-lg md:text-xl font-extrabold italic tracking-tight text-white drop-shadow">
            EQUIPAMIENTO
          </h1>
        </div>

        {/* Pestañas con contador de elementos disponibles */}
        <div className="flex-1 sm:flex-initial min-w-0 flex items-center gap-0.5 sm:gap-1 p-1 rounded-2xl hud-glass shadow-hud">
          {(
            [
              {
                id: 'character' as const,
                label: 'Personajes',
                shortLabel: 'Avatar',
                count: CHARACTER_ROSTER.length,
                icon: User,
              },
              {
                id: 'racket' as const,
                label: 'Raquetas',
                shortLabel: 'Raquetas',
                count: RACKET_ROSTER.length,
                icon: Sparkles,
              },
              {
                id: 'court' as const,
                label: 'Canchas',
                shortLabel: 'Canchas',
                count: COURT_THEME_INFO.length,
                icon: Map,
              },
            ] as const
          ).map(({ id, label, shortLabel, count, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => switchTab(id)}
                className={`flex-1 sm:flex-initial justify-center h-8 sm:h-9 px-1.5 sm:px-3 md:px-4 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1 sm:gap-1.5 min-w-0 ${
                  active
                    ? 'bg-limefront text-slate-950 shadow'
                    : 'text-slate-200 hover:text-white hover:bg-white/10 transition-colors'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden truncate">{shortLabel}</span>
                <span className="hidden sm:inline">{label}</span>
                <span
                  className={`hidden sm:inline-flex [@media(max-height:520px)]:hidden px-1.5 py-0.5 rounded-md font-mono text-[10px] font-extrabold leading-none ${
                    active ? 'bg-slate-950/20 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Modo Casual/Competitivo + Iluminación rápida */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center h-10 px-2 rounded-xl hud-glass">
            <PlayTierPicker
              value={playTier}
              onChange={onChangePlayTier}
              onOpenInfo={onOpenTierInfo}
              compact
            />
          </div>
          <button
            type="button"
            onClick={cycleLighting}
            aria-label="Cambiar momento del día"
            className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl hud-glass hover:border-white/40 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition"
            title="Cambiar momento del día"
          >
            <LightingIcon
              className={`w-4 h-4 shrink-0 ${
                lightingPreset === 'morning'
                  ? 'text-sky-300'
                  : lightingPreset === 'night'
                    ? 'text-indigo-300'
                    : 'text-amber-300'
              }`}
            />
            <span className="hidden sm:inline">{lightingLabel}</span>
          </button>
        </div>
      </div>

      {/* ZONA CENTRAL: Panel Izquierdo (Disponibles) | Escenario 3D Libre | Panel Derecho (Stats) */}
      <div
        className={`flex-1 min-h-0 my-1.5 sm:my-3 [@media(max-height:520px)]:my-1.5 flex flex-col [@media(max-height:520px)]:grid lg:grid lg:grid-cols-[310px_1fr_310px] gap-2 sm:gap-4 [@media(max-height:520px)]:gap-2.5 items-stretch overflow-hidden ${
          mobileShowStats
            ? '[@media(max-height:520px)]:grid-cols-[1fr_240px]'
            : '[@media(max-height:520px)]:grid-cols-[248px_1fr]'
        }`}
      >
        {/* ESCENARIO CENTRAL 3D INTERACTIVO (en móvil arriba; en horizontal corto se adapta al lado libre) */}
        <div
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          className={`order-1 lg:order-2 flex-1 min-h-0 flex flex-col items-center justify-end pb-1 lg:pb-2 pointer-events-auto touch-none ${
            mobileShowStats ? '[@media(max-height:520px)]:order-1' : '[@media(max-height:520px)]:order-2'
          } ${
            tab === 'court' ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          <div className="flex items-center gap-2">
            {tab !== 'court' && (
              <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-slate-950/65 border border-white/15 text-[10px] sm:text-[11px] font-semibold text-slate-200 backdrop-blur-md">
                <Rotate3d className="w-3.5 h-3.5 text-limefront" />
                <span>Arrastra 360°</span>
              </div>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.playUiClick();
                setMobileShowStats((v) => !v);
              }}
              className={`lg:hidden inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md transition ${
                mobileShowStats
                  ? 'bg-limefront text-slate-950 border-white'
                  : 'bg-slate-950/75 text-white border-white/25'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              <span>{mobileShowStats ? 'Lista' : 'Stats'}</span>
            </button>
          </div>
        </div>

        {/* PANEL IZQUIERDO / BANDEJA INFERIOR COMPACTA EN MÓVIL (lateral en horizontal corto) */}
        <div
          className={`order-2 [@media(max-height:520px)]:order-1 lg:order-1 shrink-0 [@media(max-height:520px)]:min-h-0 [@media(max-height:520px)]:h-full lg:shrink pointer-events-auto flex flex-col min-h-0 lg:max-h-none rounded-2xl hud-glass p-2.5 sm:p-3.5 [@media(max-height:520px)]:p-2 shadow-hud overflow-hidden ${
            mobileShowStats ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="hidden lg:flex items-center justify-between mb-2.5 px-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {tab === 'character'
                ? 'Personajes disponibles'
                : tab === 'racket'
                  ? 'Raquetas disponibles'
                  : 'Canchas disponibles'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white/10 font-mono text-[10px] font-bold text-limefront">
              {tab === 'character'
                ? `${CHARACTER_ROSTER.length}/${CHARACTER_ROSTER.length}`
                : tab === 'racket'
                  ? `${RACKET_ROSTER.length}/${RACKET_ROSTER.length}`
                  : `${COURT_THEME_INFO.length}/${COURT_THEME_INFO.length}`}
            </span>
          </div>

          <div className="flex flex-row [@media(max-height:520px)]:flex-col lg:flex-col overflow-x-auto [@media(max-height:520px)]:overflow-x-visible [@media(max-height:520px)]:overflow-y-auto lg:overflow-x-visible lg:overflow-y-auto gap-2 [@media(max-height:520px)]:gap-1.5 lg:space-y-2 lg:gap-0 pb-0.5 [@media(max-height:520px)]:pb-0 lg:pb-0 [@media(max-height:520px)]:pr-0.5 lg:pr-0.5 snap-x snap-mandatory [@media(max-height:520px)]:snap-none scroll-thin">
            {tab === 'character' &&
              CHARACTER_ROSTER.map((char) => {
                const selected = characterId === char.id;
                const RoleIcon =
                  char.roleHint === 'delantero'
                    ? Swords
                    : char.roleHint === 'zaguero'
                      ? Shield
                      : User;
                return (
                  <button
                    key={char.id}
                    type="button"
                    onMouseEnter={() => setHoveredChar(char.id)}
                    onMouseLeave={() => setHoveredChar(null)}
                    onClick={() => {
                      soundEngine.playUiClick();
                      onChangeCharacter(char.id);
                    }}
                    className={`relative shrink-0 snap-start w-[124px] [@media(max-height:520px)]:w-full lg:w-full rounded-xl border p-2 [@media(max-height:520px)]:p-2 lg:p-3 text-left transition flex flex-col [@media(max-height:520px)]:flex-row [@media(max-height:520px)]:items-center lg:flex-row lg:items-center gap-1.5 [@media(max-height:520px)]:gap-2 lg:gap-3 ${
                      selected
                        ? 'border-limefront bg-limefront/15 shadow-md'
                        : 'border-white/10 bg-slate-900/65 hover:border-white/30 hover:bg-slate-900/85'
                    }`}
                  >
                    <div className="flex items-center justify-between [@media(max-height:520px)]:justify-start lg:justify-start gap-2 w-full [@media(max-height:520px)]:w-auto lg:w-auto">
                      <span
                        className="w-8 h-8 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 lg:w-11 lg:h-11 rounded-lg lg:rounded-xl font-display font-extrabold text-xs lg:text-sm flex items-center justify-center border-2 shrink-0 shadow"
                        style={{
                          backgroundColor: char.secondaryColor,
                          color: char.accentColor,
                          borderColor: selected ? '#d9ff3f' : `${char.accentColor}88`,
                        }}
                      >
                        {char.initials}
                      </span>
                      {selected && (
                        <span className="lg:hidden [@media(max-height:520px)]:hidden w-4 h-4 rounded-full bg-limefront text-slate-950 flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 w-full">
                      <div className="flex items-center justify-between gap-1.5 lg:gap-2">
                        <span className="font-display font-extrabold text-xs lg:text-sm text-white truncate">
                          {char.name}
                        </span>
                        <span className="hidden lg:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold uppercase text-slate-200 shrink-0">
                          <RoleIcon className="w-2.5 h-2.5" />
                          {char.roleHint === 'solo' ? 'Versátil' : char.roleHint}
                        </span>
                      </div>
                      <div className="text-[10px] lg:text-[11px] text-slate-400 truncate mt-0.5">
                        {char.archetype.split(' (')[0]}
                      </div>

                      {/* Mini huella visual de 4 stats */}
                      <div className={`grid grid-cols-4 gap-1 lg:gap-1.5 mt-1.5 lg:mt-2 ${isCompetitive ? 'opacity-35 grayscale' : ''}`}>
                        {STAT_META.map((s) => {
                          const v = char.stats[s.key];
                          return (
                            <div key={s.key} className="flex flex-col gap-0.5">
                              <div className="h-1 lg:h-1.5 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${(v / 5) * 100}%`,
                                    backgroundColor: s.color,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {selected && (
                      <span className="hidden [@media(max-height:520px)]:flex lg:flex w-4 h-4 lg:w-5 lg:h-5 rounded-full bg-limefront text-slate-950 items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 lg:w-3 lg:h-3 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}

            {tab === 'racket' &&
              RACKET_ROSTER.map((racket) => {
                const selected = racketId === racket.id;
                return (
                  <button
                    key={racket.id}
                    type="button"
                    onMouseEnter={() => setHoveredRacket(racket.id)}
                    onMouseLeave={() => setHoveredRacket(null)}
                    onClick={() => {
                      soundEngine.playUiClick();
                      onChangeRacket(racket.id);
                    }}
                    className={`relative shrink-0 snap-start w-[132px] [@media(max-height:520px)]:w-full lg:w-full rounded-xl border p-2 lg:p-2.5 text-left transition flex flex-col [@media(max-height:520px)]:flex-row [@media(max-height:520px)]:items-center lg:flex-row lg:items-center gap-1.5 [@media(max-height:520px)]:gap-2 lg:gap-3 ${
                      selected
                        ? 'border-limefront bg-limefront/15 shadow-md'
                        : 'border-white/10 bg-slate-900/65 hover:border-white/30 hover:bg-slate-900/85'
                    }`}
                  >
                    <div className="flex items-center justify-between [@media(max-height:520px)]:justify-start lg:justify-start gap-2 w-full [@media(max-height:520px)]:w-auto lg:w-auto">
                      <div className="w-9 h-10 lg:w-11 lg:h-12 rounded-lg lg:rounded-xl bg-slate-950/80 border border-white/10 flex items-center justify-center shrink-0">
                        <RacketIcon racket={racket} className="w-5 h-8 lg:w-7 lg:h-10" />
                      </div>
                      {selected && (
                        <span className="lg:hidden [@media(max-height:520px)]:hidden w-4 h-4 rounded-full bg-limefront text-slate-950 flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 w-full">
                      <div className="flex items-center justify-between gap-1.5 lg:gap-2">
                        <span className="font-display font-extrabold text-xs lg:text-sm text-white truncate">
                          {racket.name}
                        </span>
                        <span className="hidden lg:inline px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold uppercase text-slate-200 shrink-0">
                          {racket.style}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 mt-1 lg:mt-1.5">
                        {isCompetitive ? (
                          <span className="px-1.5 py-0.5 rounded border border-amber-300/40 bg-amber-400/15 text-[9px] font-bold uppercase text-amber-200 leading-none">
                            Cosmético
                          </span>
                        ) : (
                          <>
                            {STAT_META.map((s) => {
                              const d = racket.deltas[s.key];
                              if (d === 0 && racket.id !== 'clasica') return null;
                              const tone =
                                d > 0
                                  ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35'
                                  : d < 0
                                    ? 'text-rose-300 bg-rose-500/15 border-rose-400/35'
                                    : 'text-slate-400 bg-white/5 border-white/10';
                              return (
                                <span
                                  key={s.key}
                                  className={`px-1 py-0.5 rounded border text-[8px] lg:text-[9px] font-mono font-bold leading-none ${tone}`}
                                >
                                  {s.short} {formatDelta(d)}
                                </span>
                              );
                            })}
                            {racket.id === 'clasica' && (
                              <span className="hidden lg:inline px-1.5 py-0.5 rounded border border-white/15 bg-white/5 text-[9px] font-bold text-slate-300 leading-none">
                                Balanceada
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {selected && (
                      <span className="hidden [@media(max-height:520px)]:flex lg:flex w-4 h-4 lg:w-5 lg:h-5 rounded-full bg-limefront text-slate-950 items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 lg:w-3 lg:h-3 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}

            {tab === 'court' &&
              COURT_THEME_INFO.map((c) => {
                const selected = courtTheme === c.id;
                const Icon = COURT_ICONS[c.id];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onMouseEnter={() => setHoveredCourt(c.id)}
                    onMouseLeave={() => setHoveredCourt(null)}
                    onClick={() => {
                      soundEngine.playUiClick();
                      onChangeCourtTheme(c.id);
                    }}
                    className={`relative shrink-0 snap-start w-[126px] [@media(max-height:520px)]:w-full lg:w-full rounded-xl border p-2 lg:p-2.5 text-left transition flex flex-col [@media(max-height:520px)]:flex-row [@media(max-height:520px)]:items-center lg:flex-row lg:items-center gap-1.5 [@media(max-height:520px)]:gap-2 lg:gap-3 ${
                      selected
                        ? 'bg-white/12 shadow-md'
                        : 'border-white/10 bg-slate-900/65 hover:border-white/30 hover:bg-slate-900/85'
                    }`}
                    style={
                      selected
                        ? { borderColor: c.accent, boxShadow: `0 0 0 1px ${c.accent}55` }
                        : undefined
                    }
                  >
                    <div
                      className="relative w-full [@media(max-height:520px)]:w-12 lg:w-14 h-11 [@media(max-height:520px)]:h-10 rounded-lg flex items-center justify-center shrink-0 border border-white/20 shadow-inner"
                      style={{ background: c.gradient }}
                    >
                      <Icon className="w-5 h-5 drop-shadow" style={{ color: c.accent }} />
                      {selected && (
                        <span
                          className="lg:hidden [@media(max-height:520px)]:hidden absolute top-1 right-1 w-4 h-4 rounded-full text-slate-950 flex items-center justify-center shrink-0 shadow"
                          style={{ backgroundColor: c.accent }}
                        >
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 w-full">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-extrabold text-xs lg:text-sm text-white truncate">
                          {c.label}
                        </span>
                        <span className="hidden lg:inline px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold uppercase text-slate-300 shrink-0">
                          Neutral
                        </span>
                      </div>
                      <div className="text-[10px] lg:text-[11px] text-slate-400 truncate mt-0.5">{c.style}</div>
                    </div>

                    {selected && (
                      <span
                        className="hidden [@media(max-height:520px)]:flex lg:flex w-4 h-4 lg:w-5 lg:h-5 rounded-full text-slate-950 items-center justify-center shrink-0"
                        style={{ backgroundColor: c.accent }}
                      >
                        <Check className="w-2.5 h-2.5 lg:w-3 lg:h-3 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>

        {/* PANEL DERECHO: Inspector de Stats (o Cancha Neutral) */}
        <div
          className={`order-3 [@media(max-height:520px)]:order-3 [@media(max-height:520px)]:h-full [@media(max-height:520px)]:max-h-none shrink-0 lg:shrink pointer-events-auto flex flex-col justify-between min-h-0 max-h-[38dvh] lg:max-h-none rounded-2xl hud-glass p-3 sm:p-4 [@media(max-height:520px)]:p-2 shadow-hud overflow-y-auto scroll-thin ${
            mobileShowStats ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {tab === 'court' ? (
            <div className="space-y-4 [@media(max-height:520px)]:space-y-2">
              {/* Banner de cancha */}
              <div
                className="h-28 [@media(max-height:520px)]:h-20 rounded-xl border border-white/15 p-3.5 [@media(max-height:520px)]:p-2.5 flex flex-col justify-between relative overflow-hidden"
                style={{ background: shownCourt.gradient }}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/65 backdrop-blur-sm text-[10px] font-extrabold uppercase tracking-wider text-white border border-white/15">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                    Neutral
                  </span>
                  {isHoverPreview && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/90 text-slate-950 text-[10px] font-extrabold uppercase">
                      Vista previa
                    </span>
                  )}
                </div>
                <div className="flex items-end justify-between">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold text-white drop-shadow leading-none">
                      {shownCourt.label}
                    </h2>
                    <p className="text-xs font-semibold text-white/85 drop-shadow mt-1">
                      {shownCourt.style}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-slate-950/55 border border-white/20 flex items-center justify-center">
                    <ShownCourtIcon className="w-5 h-5" style={{ color: shownCourt.accent }} />
                  </div>
                </div>
              </div>

              {/* Aviso claro de cancha neutral */}
              <div className="rounded-xl bg-slate-900/70 border border-white/10 p-3.5 flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-white">Cancha neutral</div>
                  <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                    Misma física y medidas oficiales (11 cuadros · 40 m). No modifica stats.
                  </p>
                </div>
              </div>

              {/* Selector rápido de iluminación */}
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Iluminación
                </span>
                <div className="grid grid-cols-3 gap-2 mt-1.5">
                  {(
                    [
                      { id: 'morning' as const, label: 'Mañana', icon: Sun, tone: 'text-sky-300 border-sky-300 bg-sky-400/20' },
                      { id: 'golden' as const, label: 'Tarde', icon: Sunset, tone: 'text-amber-300 border-amber-300 bg-amber-400/20' },
                      { id: 'night' as const, label: 'Noche', icon: Moon, tone: 'text-indigo-300 border-indigo-300 bg-indigo-500/25' },
                    ] as const
                  ).map(({ id, label, icon: Icon, tone }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        onChangeLighting(id);
                      }}
                      className={`py-2.5 rounded-xl border flex flex-col items-center gap-1 transition ${
                        lightingPreset === id
                          ? `${tone} text-white`
                          : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[11px] font-bold">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 [@media(max-height:520px)]:space-y-2">
              {/* Encabezado del elemento inspeccionado */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 [@media(max-height:520px)]:gap-2 min-w-0">
                  {tab === 'character' ? (
                    <span
                      className="w-12 h-12 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8 rounded-2xl [@media(max-height:520px)]:rounded-xl font-display font-extrabold text-base [@media(max-height:520px)]:text-xs flex items-center justify-center border-2 shrink-0 shadow"
                      style={{
                        backgroundColor: shownChar.secondaryColor,
                        color: shownChar.accentColor,
                        borderColor: shownChar.accentColor,
                      }}
                    >
                      {shownChar.initials}
                    </span>
                  ) : (
                    <div className="w-12 h-12 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8 rounded-2xl [@media(max-height:520px)]:rounded-xl bg-slate-950/80 border border-white/15 flex items-center justify-center shrink-0">
                      <RacketIcon racket={shownRacket} className="w-7 h-10 [@media(max-height:520px)]:w-5 [@media(max-height:520px)]:h-7" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="font-display text-xl [@media(max-height:520px)]:text-base font-extrabold text-white truncate leading-none">
                        {tab === 'character' ? shownChar.name : shownRacket.name}
                      </h2>
                      {isHoverPreview && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[9px] font-extrabold uppercase">
                          Preview
                        </span>
                      )}
                    </div>
                    <p className="text-xs [@media(max-height:520px)]:text-[10px] text-slate-300 mt-1 [@media(max-height:520px)]:mt-0.5 truncate">
                      {tab === 'character'
                        ? shownChar.archetype
                        : `${shownRacket.style} · ${shownRacket.subtitle}`}
                    </p>
                  </div>
                </div>
              </div>

              {/* Selector móvil de modo Casual/Competitivo */}
              <div className="sm:hidden">
                <PlayTierPicker
                  value={playTier}
                  onChange={onChangePlayTier}
                  onOpenInfo={onOpenTierInfo}
                />
              </div>

              {/* Aviso de solo cosmético en Competitivo */}
              {isCompetitive && (
                <div className="rounded-xl bg-amber-400/12 border border-amber-300/45 p-3 flex items-start gap-2.5">
                  <Trophy className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-amber-200 uppercase tracking-wide">
                      Solo cosmético en Competitivo
                    </div>
                    <p className="text-[11px] text-slate-200 mt-0.5 leading-snug">
                      Puedes elegir cualquier personaje y raqueta, pero sus estadísticas se igualan
                      a <strong>0% (1.0×)</strong> y las ayudas visuales quedan desactivadas.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playUiClick();
                        onOpenTierInfo();
                      }}
                      className="mt-1.5 text-[10px] font-bold text-amber-300 hover:text-amber-200 underline"
                    >
                      ¿Cómo funciona?
                    </button>
                  </div>
                </div>
              )}

              {/* Barras de Stats combinados (Personaje + Raqueta) */}
              <div
                className={`rounded-xl border p-3.5 [@media(max-height:520px)]:p-2 space-y-3 [@media(max-height:520px)]:space-y-1.5 ${
                  isCompetitive
                    ? 'bg-slate-900/55 border-amber-300/25'
                    : 'bg-slate-900/75 border-white/10'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] [@media(max-height:520px)]:text-[9px] font-bold uppercase tracking-wider text-slate-400 gap-1">
                  <span>{isCompetitive ? 'Stats normalizadas' : 'Stats'}</span>
                  <span className="font-mono text-slate-200 truncate">
                    {isCompetitive ? 'Competitivo · 1.0×' : `${shownChar.name} + ${shownRacket.name}`}
                  </span>
                </div>

                <div className="space-y-2.5 [@media(max-height:520px)]:space-y-1.5">
                  {STAT_META.map((row) => {
                    const Icon = row.icon;
                    const baseVal = shownChar.stats[row.key];
                    const delta = shownRacket.deltas[row.key];
                    const pct = isCompetitive
                      ? '0%'
                      : row.key === 'speed'
                        ? formatPct(combined.speedMult)
                        : row.key === 'power'
                          ? formatPct(combined.powerMult)
                          : row.key === 'stamina'
                            ? formatPct(combined.staminaDrainMult, true)
                            : formatPct(combined.spinMult);
                    const capped = !isCompetitive && combined.cappedStats[row.key];
                    const effectivePips = Math.max(1, Math.min(6, baseVal + delta));

                    return (
                      <div key={row.key}>
                        <div className="flex items-center justify-between text-xs [@media(max-height:520px)]:text-[11px] mb-1 [@media(max-height:520px)]:mb-0.5">
                          <span className="flex items-center gap-1.5 font-bold text-slate-100">
                            <Icon className="w-3.5 h-3.5 [@media(max-height:520px)]:w-3 [@media(max-height:520px)]:h-3" style={{ color: isCompetitive ? '#94a3b8' : row.color }} />
                            {row.label}
                          </span>
                          <div className="flex items-center gap-1.5 font-mono">
                            {!isCompetitive && delta !== 0 && (
                              <span
                                className={`px-1 py-0.5 rounded text-[9px] font-extrabold leading-none ${
                                  delta > 0
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {formatDelta(delta)}
                              </span>
                            )}
                            <span
                              className={`text-xs [@media(max-height:520px)]:text-[11px] font-extrabold tabular-nums ${
                                isCompetitive ? 'text-amber-200' : 'text-white'
                              }`}
                            >
                              {pct}
                            </span>
                            {capped && (
                              <span className="px-1 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[8px] font-extrabold uppercase leading-none">
                                Tope
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Barra de 6 segmentos: base + delta positivo/negativo (fija en 3 en Competitivo) */}
                        <div className="grid grid-cols-6 gap-1">
                          {[1, 2, 3, 4, 5, 6].map((seg) => {
                            let bg = 'rgba(255,255,255,0.08)';
                            if (isCompetitive) {
                              if (seg <= 3) bg = 'rgba(251,191,36,0.55)';
                            } else if (delta > 0) {
                              if (seg <= baseVal) bg = row.color;
                              else if (seg <= effectivePips) bg = '#34d399';
                            } else if (delta < 0) {
                              if (seg <= effectivePips) bg = row.color;
                              else if (seg <= baseVal) bg = 'rgba(244,63,94,0.45)';
                            } else if (seg <= baseVal) {
                              bg = row.color;
                            }
                            return (
                              <span
                                key={seg}
                                className="h-2 [@media(max-height:520px)]:h-1.5 rounded-sm transition-colors duration-150"
                                style={{ backgroundColor: bg }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Nota rápida de uso (en raquetas) */}
              {tab === 'racket' && (
                <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2.5 text-[11px] text-slate-200 leading-snug">
                  {shownRacket.idealFor}
                </div>
              )}

              {/* Tarjeta de Sinergia si el combo tiene bonus reconocido */}
              {synergy && (
                <div
                  className={`rounded-xl border p-3 ${
                    isCompetitive
                      ? 'bg-white/5 border-white/15 opacity-70'
                      : synergy.kind === 'compensate'
                        ? 'bg-emerald-500/12 border-emerald-400/40'
                        : 'bg-amber-500/12 border-amber-400/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide">
                    <Sparkles
                      className={`w-3.5 h-3.5 ${
                        isCompetitive
                          ? 'text-slate-400'
                          : synergy.kind === 'compensate'
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                      }`}
                    />
                    <span
                      className={
                        isCompetitive
                          ? 'text-slate-300'
                          : synergy.kind === 'compensate'
                            ? 'text-emerald-200'
                            : 'text-amber-200'
                      }
                    >
                      {isCompetitive
                        ? `Sinergia inactiva · ${synergy.label}`
                        : `Sinergia · ${synergy.label}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-200 mt-1 leading-snug">
                    {isCompetitive
                      ? 'Desactivada en Competitivo. Cambia a Casual para activar este efecto.'
                      : synergy.description}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Pie del inspector: Resumen del combo activo (oculto en horizontal corto para no duplicar barra inferior) */}
          <div className="pt-3 mt-4 border-t border-white/10 [@media(max-height:520px)]:hidden flex items-center justify-between gap-2 text-[11px] text-slate-300">
            <span className="truncate font-semibold">
              {activeChar.name} · {activeRacket.name} · {activeCourt.label}
            </span>
          </div>
        </div>
      </div>

      {/* BARRA INFERIOR: Resumen del equipamiento activo + Confirmar (nunca recortada) */}
      <div className="flex items-center justify-between gap-2 shrink-0 pointer-events-auto">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-x-auto scroll-thin">
          <button
            type="button"
            onClick={() => switchTab('character')}
            className={`h-8 sm:h-9 px-2.5 sm:px-3 shrink-0 rounded-full hud-glass text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition ${
              tab === 'character' ? 'border-limefront/70 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeChar.accentColor }}
            />
            <span>{activeChar.name}</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('racket')}
            className={`h-8 sm:h-9 px-2.5 sm:px-3 shrink-0 rounded-full hud-glass text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition ${
              tab === 'racket' ? 'border-limefront/70 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeRacket.visual.accentCss }}
            />
            <span>{activeRacket.name}</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('court')}
            className={`h-8 sm:h-9 px-2.5 sm:px-3 shrink-0 rounded-full hud-glass text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition ${
              tab === 'court' ? 'border-limefront/70 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeCourt.accent }}
            />
            <span>{activeCourt.label}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            onBack(true);
          }}
          className="h-9 sm:h-10 px-4 sm:px-6 shrink-0 rounded-xl bg-limefront hover:brightness-110 text-slate-950 font-display font-extrabold text-xs sm:text-sm uppercase tracking-wide flex items-center gap-1.5 sm:gap-2 shadow-hud transition"
        >
          <Check className="w-4 h-4 stroke-[3]" />
          <span>Listo</span>
        </button>
      </div>
    </div>
  );
}
