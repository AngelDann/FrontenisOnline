import {
  MATCH_TIME_LIMIT_OPTIONS,
  getCharacterDef,
  getRacketDef,
  type BallType,
  type BotDifficulty,
  type GameMode,
  type MatchConfig,
  type MatchFormat,
  type PlayTier,
  type PlayerProfile,
  type RuleSet,
} from '@frontenis/shared';
import {
  Award,
  Bot,
  ChevronDown,
  ChevronRight,
  Play,
  SlidersHorizontal,
  Sparkles,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { getCourtThemeInfo } from '../lib/courtThemes';
import { getLightingPresetInfo, LIGHTING_PRESET_INFO } from '../lib/lightingPresets';
import { soundEngine } from '../lib/soundEngine';
import type { CourtTheme, LightingPreset } from '../lib/storage';
import { BallTypePicker } from './BallTypePicker';
import { CourtThemePicker } from './CourtThemePicker';
import { NoAssistsToggle } from './NoAssistsToggle';
import { PlayTierPicker } from './PlayTierPicker';
import type { LoadoutTab } from './LoadoutScreen';

interface SoloSetupModalProps {
  profile: PlayerProfile;
  initialConfig?: MatchConfig;
  lightingPreset: LightingPreset;
  onChangeLighting: (preset: LightingPreset) => void;
  courtTheme: CourtTheme;
  onChangeCourtTheme: (theme: CourtTheme) => void;
  playTier: PlayTier;
  onChangePlayTier: (tier: PlayTier) => void;
  onOpenTierInfo: () => void;
  noAssists: boolean;
  onChangeNoAssists: (value: boolean) => void;
  onOpenLoadout: (tab?: LoadoutTab) => void;
  onStart: (config: MatchConfig) => void;
  onClose: () => void;
}

export function SoloSetupModal({
  profile,
  initialConfig,
  lightingPreset,
  onChangeLighting,
  courtTheme,
  onChangeCourtTheme,
  playTier,
  onChangePlayTier,
  onOpenTierInfo,
  noAssists,
  onChangeNoAssists,
  onOpenLoadout,
  onStart,
  onClose,
}: SoloSetupModalProps) {
  const activeChar = getCharacterDef(profile.characterId);
  const activeRacket = getRacketDef(profile.racketId);
  const isCompetitive = playTier === 'competitive';
  const [mode, setMode] = useState<GameMode>(initialConfig?.mode ?? '1v1');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>(
    initialConfig?.botDifficulty ?? 'medio',
  );
  const [ruleSet, setRuleSet] = useState<RuleSet>(initialConfig?.ruleSet ?? 'olimpico');
  const [ballType, setBallType] = useState<BallType>(initialConfig?.ballType ?? 'preolimpica');
  const [format, setFormat] = useState<MatchFormat>(initialConfig?.format ?? 'quick7');
  const [timeLimitSec, setTimeLimitSec] = useState<number>(initialConfig?.timeLimitSec ?? 0);
  const [showMore, setShowMore] = useState(false);

  const activeCourt = getCourtThemeInfo(courtTheme);
  const activeLighting = getLightingPresetInfo(lightingPreset);
  const activeTimeOpt = MATCH_TIME_LIMIT_OPTIONS.find((o) => o.value === timeLimitSec);
  const moreSummary = [
    ruleSet === 'olimpico' ? 'C5' : 'C3',
    activeCourt.label,
    activeLighting.label,
    timeLimitSec > 0 && activeTimeOpt ? activeTimeOpt.label : null,
    isCompetitive || noAssists ? 'Experto' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const pick = <T,>(setter: (v: T) => void, val: T) => () => {
    soundEngine.playUiClick();
    setter(val);
  };

  const handleStart = () => {
    soundEngine.playUiClick();
    onStart({ mode, playTier, botDifficulty, ruleSet, ballType, format, timeLimitSec });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl hud-glass shadow-hud animate-pop-in overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header fijo */}
        <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3 sm:px-5 sm:pt-5 shrink-0 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-limefront/20 text-limefront flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <h2 className="font-display text-lg font-bold text-white uppercase tracking-tight truncate">
              VS COM
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <PlayTierPicker
              value={playTier}
              onChange={onChangePlayTier}
              onOpenInfo={onOpenTierInfo}
              compact
            />
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg text-slate-300 hover:bg-white/10 flex items-center justify-center transition"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 overflow-y-auto scroll-thin px-4 py-3.5 sm:px-5 space-y-3.5">
          {/* Resumen rápido de Personaje + Raqueta */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenLoadout('character');
            }}
            className="w-full px-3 py-2 rounded-xl bg-slate-900/75 hover:bg-slate-900 border border-white/10 hover:border-limefront/50 flex items-center justify-between gap-2 text-left transition"
          >
            <div className="flex items-center gap-2 min-w-0 text-xs font-bold text-white">
              <Sparkles className="w-3.5 h-3.5 text-limefront shrink-0" />
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeChar.accentColor }}
              />
              <span className="truncate">{activeChar.name}</span>
              <span className="text-slate-500">·</span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeRacket.visual.accentCss }}
              />
              <span className="truncate">{activeRacket.name}</span>
              {isCompetitive && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[9px] font-extrabold uppercase shrink-0">
                  Cosmético
                </span>
              )}
            </div>
            <span className="text-[10px] font-bold uppercase text-limefront flex items-center gap-0.5 shrink-0">
              Cambiar
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </button>

          {/* Modo */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Modo
            </span>
            <div className="grid grid-cols-2 gap-2 mt-1.5">
              <button
                type="button"
                onClick={pick(setMode, '1v1')}
                className={`py-2.5 px-3 rounded-xl border flex items-center justify-center gap-2 transition ${
                  mode === '1v1'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <User className="w-4 h-4 text-limefront" />
                <span className="font-display font-bold text-sm">1 vs 1</span>
              </button>
              <button
                type="button"
                onClick={pick(setMode, '2v2')}
                className={`py-2.5 px-3 rounded-xl border flex items-center justify-center gap-2 transition ${
                  mode === '2v2'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Users className="w-4 h-4 text-limefront" />
                <span className="font-display font-bold text-sm">2 vs 2</span>
              </button>
            </div>
          </div>

          {/* Dificultad con barras visuales */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Nivel IA
            </span>
            <div className="grid grid-cols-3 gap-2 mt-1.5">
              {(
                [
                  { id: 'facil', label: 'Fácil', bars: 1 },
                  { id: 'medio', label: 'Medio', bars: 2 },
                  { id: 'dificil', label: 'Difícil', bars: 3 },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={pick(setBotDifficulty, d.id)}
                  className={`py-2 rounded-xl border flex flex-col items-center gap-1 transition ${
                    botDifficulty === d.id
                      ? 'border-cyan-400 bg-cyan-500/20 text-white'
                      : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-end gap-1 h-3">
                    {[1, 2, 3].map((lvl) => (
                      <span
                        key={lvl}
                        className={`w-1.5 rounded-sm transition ${
                          lvl === 1 ? 'h-1.5' : lvl === 2 ? 'h-2.5' : 'h-3'
                        } ${
                          lvl <= d.bars
                            ? botDifficulty === d.id
                              ? 'bg-cyan-300'
                              : 'bg-slate-400'
                            : 'bg-white/10'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-xs font-bold leading-none">{d.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Pelota (compacta, sin párrafo largo) */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Pelota
            </span>
            <BallTypePicker
              value={ballType}
              compact
              showDetails={false}
              onChange={(bt) => {
                soundEngine.playUiClick();
                setBallType(bt);
              }}
            />
          </div>

          {/* Formato */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Formato
            </span>
            <div className="grid grid-cols-3 gap-2 mt-1.5">
              {(
                [
                  { id: 'quick7', big: '7', sub: '1 set' },
                  { id: 'set15', big: '15', sub: '1 set' },
                  { id: 'official_bo3', big: 'BO3', sub: '15·15·10' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={pick(setFormat, f.id)}
                  className={`py-2 rounded-xl border text-center transition ${
                    format === f.id
                      ? 'border-amber-300 bg-amber-400/15 text-white'
                      : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="font-display font-extrabold text-sm leading-none">{f.big}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5 leading-none">{f.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Acordeón de opciones avanzadas */}
          <div className="rounded-xl border border-white/10 bg-slate-950/35">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowMore((v) => !v);
              }}
              aria-expanded={showMore}
              className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/10 hover:border-limefront/50 border border-transparent transition ${
                showMore ? 'rounded-t-xl' : 'rounded-xl'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-bold text-slate-200 shrink-0">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                Más opciones
              </span>
              <span className="flex items-center gap-1.5 min-w-0">
                {!showMore && (
                  <span className="text-[11px] font-medium text-slate-400 truncate">
                    {moreSummary}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                    showMore ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {showMore && (
              <div className="px-3 pb-3 pt-1 space-y-3 border-t border-white/10">
                {/* Saque */}
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Saque
                  </span>
                  <div className="grid grid-cols-2 gap-2 mt-1.5">
                    <button
                      type="button"
                      onClick={pick(setRuleSet, 'olimpico')}
                      title="Saque desde Cuadro 5 con pasa"
                      className={`py-2 px-3 rounded-xl border flex items-center justify-between transition ${
                        ruleSet === 'olimpico'
                          ? 'border-limefront bg-limefront/15 text-white'
                          : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <Award className="w-3.5 h-3.5 text-limefront" />
                        Olímpico
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] font-bold">
                        C5
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={pick(setRuleSet, 'preolimpico')}
                      title="Saque desde Cuadro 3 sin pasa"
                      className={`py-2 px-3 rounded-xl border flex items-center justify-between transition ${
                        ruleSet === 'preolimpico'
                          ? 'border-limefront bg-limefront/15 text-white'
                          : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <Target className="w-3.5 h-3.5 text-cyan-300" />
                        Preolímpico
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] font-bold">
                        C3
                      </span>
                    </button>
                  </div>
                </div>

                {/* Cancha temática */}
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Cancha
                  </span>
                  <CourtThemePicker
                    value={courtTheme}
                    showLabel={false}
                    onChange={(t) => {
                      soundEngine.playUiClick();
                      onChangeCourtTheme(t);
                    }}
                  />
                </div>

                {/* Ambiente (hora y clima) */}
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Ambiente
                  </span>
                  <div className="grid grid-cols-5 gap-1.5 mt-1.5">
                    {LIGHTING_PRESET_INFO.map(({ id, label, icon: Icon, activeClass, iconClass }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={pick(onChangeLighting, id)}
                        className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
                          lightingPreset === id
                            ? activeClass
                            : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
                        <span className="text-[10px] font-bold leading-none">{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tiempo límite */}
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tiempo límite
                  </span>
                  <div className="grid grid-cols-5 gap-1.5 mt-1.5">
                    {MATCH_TIME_LIMIT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={pick(setTimeLimitSec, opt.value)}
                        className={`py-2 rounded-xl border text-center text-xs font-bold transition ${
                          timeLimitSec === opt.value
                            ? 'border-emerald-300 bg-emerald-400/15 text-white'
                            : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Modo experto */}
                <NoAssistsToggle
                  value={noAssists}
                  onChange={onChangeNoAssists}
                  lockedByCompetitive={isCompetitive}
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer fijo con CTA */}
        <div className="px-4 py-3 sm:px-5 sm:pb-4 shrink-0 border-t border-white/10 bg-slate-950/30">
          <button
            type="button"
            onClick={handleStart}
            className="w-full py-3 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide flex items-center justify-center gap-2 hover:brightness-110 transition"
          >
            <Play className="w-4 h-4 fill-current" />
            Jugar
          </button>
        </div>
      </div>
    </div>
  );
}
