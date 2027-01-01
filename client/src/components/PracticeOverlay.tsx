import {
  BALL_ROSTER,
  type BallType,
  type BotDifficulty,
  type ControlScheme,
  type PlayTier,
  type RuleSet,
} from '@frontenis/shared';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { soundEngine } from '../lib/soundEngine';
import { BallIcon } from './BallTypePicker';
import { KeyCap, PadGlyph } from './InputGlyph';

export type PracticeSubMode = 'wall' | 'machine' | 'bot';
export type PracticeDrill = 'mixed' | 'low' | 'high' | 'fast';

interface PracticeOverlayProps {
  subMode: PracticeSubMode;
  drill: PracticeDrill;
  botDifficulty: BotDifficulty;
  playTier: PlayTier;
  ruleSet: RuleSet;
  ballType: BallType;
  rallyCount: number;
  longestRally: number;
  lastSpeedKmh: number;
  onChangeSubMode: (mode: PracticeSubMode) => void;
  onChangeDrill: (drill: PracticeDrill) => void;
  onChangeDifficulty: (diff: BotDifficulty) => void;
  onChangePlayTier: (tier: PlayTier) => void;
  onChangeRuleSet: (ruleSet: RuleSet) => void;
  onChangeBallType: (ballType: BallType) => void;
  onResetServe: () => void;
  onLaunchBall: () => void;
  menuFocused?: boolean;
  controlScheme?: ControlScheme;
  onToggleFocus?: () => void;
}

const SUB_MODES: { id: PracticeSubMode; label: string; icon: typeof Target }[] = [
  { id: 'wall', label: 'Frontón', icon: Target },
  { id: 'machine', label: 'Lanzador', icon: Zap },
  { id: 'bot', label: 'vs COM', icon: Bot },
];

const DRILLS: { id: PracticeDrill; label: string }[] = [
  { id: 'mixed', label: 'Mixto' },
  { id: 'low', label: 'Bajas' },
  { id: 'high', label: 'Altas' },
  { id: 'fast', label: 'Rápidas' },
];

const DIFFICULTIES: { id: BotDifficulty; label: string }[] = [
  { id: 'facil', label: 'Fácil' },
  { id: 'medio', label: 'Medio' },
  { id: 'dificil', label: 'Difícil' },
];

export function PracticeOverlay({
  subMode,
  drill,
  botDifficulty,
  playTier,
  ruleSet,
  ballType,
  rallyCount,
  longestRally,
  lastSpeedKmh,
  onChangeSubMode,
  onChangeDrill,
  onChangeDifficulty,
  onChangePlayTier,
  onChangeRuleSet,
  onChangeBallType,
  onResetServe,
  onLaunchBall,
  menuFocused = false,
  controlScheme = 'mouse-keyboard',
  onToggleFocus,
}: PracticeOverlayProps) {
  const [collapsed, setCollapsed] = useState(false);

  // Si se enfoca el menú desde mando/teclado, expandirlo automáticamente
  useEffect(() => {
    if (menuFocused) setCollapsed(false);
  }, [menuFocused]);

  const act = (fn: () => void) => () => {
    soundEngine.playUiClick();
    fn();
  };

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      data-pad-panel-active={menuFocused ? 'true' : undefined}
      onMouseDown={stopBubble}
      onPointerDown={stopBubble}
      onTouchStart={stopBubble}
      className="fixed top-[68px] sm:top-[76px] left-2.5 sm:left-4 z-[35] pointer-events-auto max-w-[235px] sm:max-w-[260px]"
    >
      <div
        className={`rounded-2xl hud-glass border shadow-hud overflow-hidden transition ${
          menuFocused
            ? 'border-limefront/80 ring-2 ring-limefront/35'
            : 'border-white/15'
        }`}
      >
        {/* Header compacto */}
        <div className="w-full px-3 py-2 flex items-center justify-between gap-1.5 hover:bg-white/5 transition">
          <button
            type="button"
            onClick={act(() => setCollapsed((v) => !v))}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
            title={collapsed ? 'Expandir panel de práctica' : 'Minimizar panel de práctica'}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
            <span className="font-display text-xs font-extrabold tracking-wider uppercase text-white truncate">
              Práctica
            </span>
            <span className="text-[10px] font-mono font-bold text-limefront tabular-nums ml-auto">
              {rallyCount} · ★{longestRally}
            </span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            )}
          </button>

          {onToggleFocus && (
            <button
              type="button"
              onClick={act(onToggleFocus)}
              title={menuFocused ? 'Volver a jugar' : 'Controlar menú de práctica'}
              aria-label={menuFocused ? 'Volver a jugar' : 'Enfocar menú de práctica'}
              className="shrink-0 flex items-center justify-center rounded-md hover:bg-white/10 p-0.5 transition"
            >
              {menuFocused ? (
                <X className="w-3.5 h-3.5 text-limefront" />
              ) : controlScheme === 'gamepad' ? (
                <PadGlyph label="D←" shape="pill" size="xs" />
              ) : (
                <KeyCap label="P" size="xs" />
              )}
            </button>
          )}
        </div>

        {!collapsed && (
          <div className="px-2.5 pb-2.5 space-y-2 border-t border-white/10 pt-2">
            {/* Selector de submodo */}
            <div className="grid grid-cols-3 gap-1">
              {SUB_MODES.map((m) => {
                const Icon = m.icon;
                const active = subMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={act(() => onChangeSubMode(m.id))}
                    className={`py-1.5 px-1 rounded-xl border text-[10px] font-bold flex flex-col items-center gap-0.5 transition ${
                      active
                        ? 'bg-limefront text-slate-950 border-limefront'
                        : 'bg-slate-900/60 text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Opciones específicas del submodo */}
            {subMode === 'machine' && (
              <div className="space-y-1">
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                  Tipo de bola
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {DRILLS.map((d) => {
                    const active = drill === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={act(() => onChangeDrill(d.id))}
                        className={`py-1 rounded-lg border text-[10px] font-bold transition ${
                          active
                            ? 'bg-amber-400/20 text-amber-200 border-amber-400/60'
                            : 'bg-slate-900/50 text-slate-400 border-white/10 hover:text-white'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {subMode === 'bot' && (
              <div className="space-y-1">
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                  Dificultad COM
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {DIFFICULTIES.map((d) => {
                    const active = botDifficulty === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={act(() => onChangeDifficulty(d.id))}
                        className={`py-1 rounded-lg border text-[10px] font-bold transition ${
                          active
                            ? 'bg-cyan-400/20 text-cyan-200 border-cyan-400/60'
                            : 'bg-slate-900/50 text-slate-400 border-white/10 hover:text-white'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tipo de pelota */}
            <div className="space-y-1">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                Pelota
              </div>
              <div className="grid grid-cols-3 gap-1">
                {BALL_ROSTER.map((b) => {
                  const active = ballType === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={act(() => onChangeBallType(b.id))}
                      title={`${b.name} (${b.diameterMm} mm) · ${b.tagline}`}
                      className={`py-1 px-1 rounded-lg border text-[10px] font-bold flex flex-col items-center gap-0.5 transition ${
                        active
                          ? 'bg-white/15 text-white border-white/40'
                          : 'bg-slate-900/45 text-slate-400 border-white/10 hover:text-white'
                      }`}
                      style={active ? { borderColor: b.visual.accentColor } : undefined}
                    >
                      <BallIcon ballType={b.id} size="xs" proportional />
                      <span className="truncate max-w-full">{b.shortName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Categoría: Casual / Competitivo */}
            <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="Modo de juego">
              <button
                type="button"
                role="radio"
                aria-checked={playTier === 'casual'}
                onClick={act(() => onChangePlayTier('casual'))}
                title="Casual: stats activos y ayudas opcionales"
                className={`py-1 px-1.5 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1 transition ${
                  playTier === 'casual'
                    ? 'bg-limefront/20 text-limefront border-limefront/55'
                    : 'bg-slate-900/45 text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>Casual</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={playTier === 'competitive'}
                onClick={act(() => onChangePlayTier('competitive'))}
                title="Competitivo: solo cosmético y sin ayudas"
                className={`py-1 px-1.5 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1 transition ${
                  playTier === 'competitive'
                    ? 'bg-amber-400/20 text-amber-200 border-amber-400/60'
                    : 'bg-slate-900/45 text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                <Trophy className="w-3 h-3 shrink-0" />
                <span>Competitivo</span>
              </button>
            </div>

            {/* Reglamento */}
            <div className="grid grid-cols-2 gap-1">
              {(['olimpico', 'preolimpico'] as RuleSet[]).map((rs) => {
                const active = ruleSet === rs;
                return (
                  <button
                    key={rs}
                    type="button"
                    onClick={act(() => onChangeRuleSet(rs))}
                    className={`py-1 rounded-lg border text-[10px] font-bold transition ${
                      active
                        ? 'bg-white/15 text-white border-white/35'
                        : 'bg-slate-900/45 text-slate-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {rs === 'olimpico' ? 'Olímpico' : 'Preolímpico'}
                  </button>
                );
              })}
            </div>

            {/* Stats compactas */}
            <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-slate-950/50 border border-white/5 text-[10px] font-mono tabular-nums">
              <span className="text-slate-400">
                Récord <strong className="text-amber-300">{longestRally}</strong>
              </span>
              <span className="text-slate-400">
                Vel <strong className="text-cyan-300">{Math.round(lastSpeedKmh)}</strong> km/h
              </span>
            </div>

            {/* Acciones rápidas */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={act(onResetServe)}
                className="h-8 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                title="Reiniciar saque (R)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Sacar</span>
                <kbd className="hidden sm:inline px-1 rounded bg-slate-950/60 text-[9px] font-mono text-slate-300">
                  R
                </kbd>
              </button>
              <button
                type="button"
                onClick={act(onLaunchBall)}
                className="h-8 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                title="Lanzar bola ahora (T)"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Lanzar</span>
                <kbd className="hidden sm:inline px-1 rounded bg-slate-950/60 text-[9px] font-mono text-amber-100">
                  T
                </kbd>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
