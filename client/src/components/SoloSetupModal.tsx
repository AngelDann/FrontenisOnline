import type { BotDifficulty, GameMode, MatchConfig, MatchFormat, RuleSet } from '@frontenis/shared';
import { Bot, Play, Users, X } from 'lucide-react';
import { useState } from 'react';
import { soundEngine } from '../lib/soundEngine';

interface SoloSetupModalProps {
  onStart: (config: MatchConfig) => void;
  onClose: () => void;
}

export function SoloSetupModal({ onStart, onClose }: SoloSetupModalProps) {
  const [mode, setMode] = useState<GameMode>('1v1');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('medio');
  const [ruleSet, setRuleSet] = useState<RuleSet>('olimpico');
  const [format, setFormat] = useState<MatchFormat>('quick7');

  const handleStart = () => {
    soundEngine.playUiClick();
    onStart({ mode, botDifficulty, ruleSet, format });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl hud-glass p-6 shadow-hud animate-pop-in">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-limefront/20 text-limefront">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">Jugar vs COM</h2>
              <p className="text-xs text-slate-300">Solos (1v1) o Dúos (2v2 con compañero COM)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Modalidad
            </span>
            <div className="grid grid-cols-2 gap-2.5 mt-2">
              <button
                type="button"
                onClick={() => setMode('1v1')}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                  mode === '1v1'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Bot className="w-4 h-4 shrink-0" />
                <div>
                  <div className="font-bold text-sm">1 vs 1</div>
                  <div className="text-[11px] opacity-80">Solos contra COM</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode('2v2')}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                  mode === '2v2'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <div>
                  <div className="font-bold text-sm">2 vs 2</div>
                  <div className="text-[11px] opacity-80">Dúos con compañero COM</div>
                </div>
              </button>
            </div>
          </div>

          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Dificultad del COM
            </span>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {([
                { id: 'facil', label: 'Fácil' },
                { id: 'medio', label: 'Medio' },
                { id: 'dificil', label: 'Difícil' },
              ] as const).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setBotDifficulty(d.id)}
                  className={`py-2.5 rounded-xl border font-semibold text-sm transition ${
                    botDifficulty === d.id
                      ? 'border-cyan-400 bg-cyan-500/20 text-white'
                      : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Regla de saque
              </span>
              <div className="flex flex-col gap-1.5 mt-2">
                {([
                  { id: 'olimpico', label: 'Olímpico (C5 · con pasa)' },
                  { id: 'preolimpico', label: 'Preolímpico (C3 · sin pasa)' },
                ] as const).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRuleSet(r.id)}
                    className={`py-2 px-3 rounded-xl border text-left text-xs font-medium transition ${
                      ruleSet === r.id
                        ? 'border-limefront bg-limefront/15 text-white'
                        : 'border-white/10 bg-slate-900/60 text-slate-300'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Duración
              </span>
              <div className="flex flex-col gap-1.5 mt-2">
                {([
                  { id: 'quick7', label: 'Rápido (1 set a 7)' },
                  { id: 'set15', label: 'Estándar (1 set a 15)' },
                  { id: 'official_bo3', label: 'Oficial FIPV (15/15/10)' },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className={`py-2 px-3 rounded-xl border text-left text-xs font-medium transition ${
                      format === f.id
                        ? 'border-limefront bg-limefront/15 text-white'
                        : 'border-white/10 bg-slate-900/60 text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleStart}
          className="mt-6 w-full py-3.5 rounded-xl bg-limefront text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition"
        >
          <Play className="w-4 h-4 fill-current" />
          Iniciar partido
        </button>
      </div>
    </div>
  );
}
