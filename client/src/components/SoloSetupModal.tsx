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
import { Award, Bot, ChevronRight, Moon, Play, Sparkles, Sun, Sunset, Target, User, Users, X } from 'lucide-react';
import { useState } from 'react';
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
  const [ballType, setBallType] = useState<BallType>(initialConfig?.ballType ?? 'olimpica');
  const [format, setFormat] = useState<MatchFormat>(initialConfig?.format ?? 'quick7');
  const [timeLimitSec, setTimeLimitSec] = useState<number>(initialConfig?.timeLimitSec ?? 0);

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
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-limefront/20 text-limefront flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-white uppercase tracking-tight">
              VS COM
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-300 hover:bg-white/10 flex items-center justify-center transition"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Categoría: Casual vs Competitivo */}
          <PlayTierPicker
            value={playTier}
            onChange={onChangePlayTier}
            onOpenInfo={onOpenTierInfo}
          />

          {/* Resumen rápido de Personaje + Raqueta con acceso directo a Equipamiento */}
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
                className={`py-3 px-3 rounded-xl border flex items-center justify-center gap-2 transition ${
                  mode === '1v1'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <User className="w-4 h-4 text-limefront" />
                <span className="font-display font-bold text-base">1 vs 1</span>
              </button>
              <button
                type="button"
                onClick={pick(setMode, '2v2')}
                className={`py-3 px-3 rounded-xl border flex items-center justify-center gap-2 transition ${
                  mode === '2v2'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Users className="w-4 h-4 text-limefront" />
                <span className="font-display font-bold text-base">2 vs 2</span>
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
                  className={`py-2.5 rounded-xl border flex flex-col items-center gap-1.5 transition ${
                    botDifficulty === d.id
                      ? 'border-cyan-400 bg-cyan-500/20 text-white'
                      : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-end gap-1 h-3.5">
                    {[1, 2, 3].map((lvl) => (
                      <span
                        key={lvl}
                        className={`w-1.5 rounded-sm transition ${
                          lvl === 1 ? 'h-1.5' : lvl === 2 ? 'h-2.5' : 'h-3.5'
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
                  <span className="text-xs font-bold">{d.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Regla */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Saque
            </span>
            <div className="grid grid-cols-2 gap-2 mt-1.5">
              <button
                type="button"
                onClick={pick(setRuleSet, 'olimpico')}
                title="Saque desde Cuadro 5 con pasa"
                className={`py-2.5 px-3 rounded-xl border flex items-center justify-between transition ${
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
                className={`py-2.5 px-3 rounded-xl border flex items-center justify-between transition ${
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

          {/* Tipo de pelota */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Pelota
            </span>
            <BallTypePicker
              value={ballType}
              onChange={(bt) => {
                soundEngine.playUiClick();
                setBallType(bt);
              }}
            />
          </div>

          {/* Cancha temática */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Cancha
            </span>
            <CourtThemePicker
              value={courtTheme}
              onChange={(t) => {
                soundEngine.playUiClick();
                onChangeCourtTheme(t);
              }}
            />
          </div>

          {/* Momento del día */}
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Momento del día
            </span>
            <div className="grid grid-cols-3 gap-2 mt-1.5">
              {(
                [
                  {
                    id: 'morning',
                    label: 'Mañana',
                    icon: Sun,
                    activeClass: 'border-sky-300 bg-sky-400/20 text-white',
                    iconClass: 'text-sky-300',
                  },
                  {
                    id: 'golden',
                    label: 'Tarde',
                    icon: Sunset,
                    activeClass: 'border-amber-300 bg-amber-400/20 text-white',
                    iconClass: 'text-amber-300',
                  },
                  {
                    id: 'night',
                    label: 'Noche',
                    icon: Moon,
                    activeClass: 'border-indigo-300 bg-indigo-500/25 text-white',
                    iconClass: 'text-indigo-300',
                  },
                ] as const
              ).map(({ id, label, icon: Icon, activeClass, iconClass }) => (
                <button
                  key={id}
                  type="button"
                  onClick={pick(onChangeLighting, id)}
                  className={`py-2 px-2 rounded-xl border flex items-center justify-center gap-1.5 transition ${
                    lightingPreset === id
                      ? activeClass
                      : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${iconClass}`} />
                  <span className="text-xs font-bold">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Sets */}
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
                  className={`py-2.5 rounded-xl border text-center transition ${
                    format === f.id
                      ? 'border-amber-300 bg-amber-400/15 text-white'
                      : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="font-display font-extrabold text-base leading-none">{f.big}</div>
                  <div className="text-[10px] text-slate-400 mt-1">{f.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Tiempo límite */}
          <div className="col-span-2">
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
        </div>

        <NoAssistsToggle
          value={noAssists}
          onChange={onChangeNoAssists}
          lockedByCompetitive={isCompetitive}
          onOpenTierInfo={onOpenTierInfo}
          className="mt-4"
        />

        <button
          type="button"
          onClick={handleStart}
          className="mt-5 w-full py-3 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide flex items-center justify-center gap-2 hover:brightness-110 transition"
        >
          <Play className="w-4 h-4 fill-current" />
          Jugar
        </button>
      </div>
    </div>
  );
}
