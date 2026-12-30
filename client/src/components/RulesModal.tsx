import { BALL_ROSTER } from '@frontenis/shared';
import {
  BookOpen,
  Check,
  CircleDot,
  Maximize2,
  Target,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { BallIcon } from './BallTypePicker';

interface RulesModalProps {
  onClose: () => void;
}

export function RulesModal({ onClose }: RulesModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-400/20 text-cyan-300 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
            <h2 className="font-display text-lg font-bold text-white uppercase tracking-tight">
              Reglas · 11 Cuadros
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

        {/* Diagrama visual de la cancha */}
        <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3 mb-4">
          <svg viewBox="0 0 620 185" className="w-full h-auto">
            {/* Contracancha */}
            <rect x="40" y="124" width="540" height="40" fill="#173d7a" />
            {/* Cancha */}
            <rect x="40" y="26" width="540" height="98" fill="#1d56a8" stroke="#e2e8f0" strokeWidth="2" />
            {/* Zona de saque válido */}
            <rect x="182" y="26" width="95" height="98" fill="rgba(217,255,63,0.22)" />
            {/* Frontis */}
            <rect x="30" y="26" width="10" height="98" fill="#eab308" />
            {/* Línea roja contracancha */}
            <line x1="40" y1="124" x2="580" y2="124" stroke="#ef4444" strokeWidth="3.5" />
            {/* Cuadros 3, 5, 7 y 11 */}
            <line x1="182" y1="26" x2="182" y2="124" stroke="#f8fafc" strokeWidth="2.5" />
            <line x1="277" y1="26" x2="277" y2="124" stroke="#f8fafc" strokeWidth="2.5" />
            <line x1="371" y1="26" x2="371" y2="124" stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="5 4" />
            <line x1="560" y1="26" x2="560" y2="124" stroke="#facc15" strokeWidth="2" />
            {/* Pared izquierda */}
            <line x1="40" y1="26" x2="580" y2="26" stroke="#1f7a5b" strokeWidth="6" />
            <text x="310" y="17" textAnchor="middle" fill="#86efac" fontSize="11" fontWeight="700">
              PARED IZQUIERDA · 40 m (2 PAREDES ✓)
            </text>
            <text x="16" y="75" textAnchor="middle" fill="#fde047" fontSize="10" fontWeight="700" transform="rotate(-90 16 75)">
              FRONTIS
            </text>
            <text x="182" y="140" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">
              C3
            </text>
            <text x="277" y="140" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">
              C5
            </text>
            <text x="371" y="140" textAnchor="middle" fill="#cbd5e1" fontSize="10">
              C7
            </text>
            <text x="558" y="140" textAnchor="middle" fill="#facc15" fontSize="10" fontWeight="700">
              C11
            </text>
            <text x="229" y="80" textAnchor="middle" fill="#d9ff3f" fontSize="11" fontWeight="800">
              SAQUE ✓
            </text>
            <text x="111" y="80" textAnchor="middle" fill="#fca5a5" fontSize="11" fontWeight="800">
              FALTA ✕
            </text>
            <text x="415" y="80" textAnchor="middle" fill="#fde68a" fontSize="11" fontWeight="800">
              PASA ↺
            </text>
            <text x="310" y="156" textAnchor="middle" fill="#fca5a5" fontSize="10" fontWeight="700">
              CONTRACANCHA ✕
            </text>
          </svg>
        </div>

        {/* 4 micro-tarjetas infográficas escaneables */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2 font-display font-bold text-xs uppercase tracking-wider text-limefront">
              <Maximize2 className="w-4 h-4" />
              Cancha
            </div>
            <ul className="space-y-1 text-xs text-slate-200">
              <li className="flex items-center gap-2">
                <span className="font-mono font-bold text-white">40 × 10 × 10 m</span>
                <span className="text-slate-400">· sin techo</span>
              </li>
              <li className="flex items-center gap-1.5 text-rose-300">
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Chapa amarilla (&lt; 1 m) = falta</span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2 font-display font-bold text-xs uppercase tracking-wider text-cyan-300">
              <Target className="w-4 h-4" />
              Saque
            </div>
            <ul className="space-y-1 text-xs text-slate-200">
              <li className="flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-limefront/20 text-limefront font-mono text-[10px] font-bold">
                  C5
                </span>
                <span>Olímpico · bota C3–C5 (2 pasas = falta)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-200 font-mono text-[10px] font-bold">
                  C3
                </span>
                <span>Preolímpico · sin regla de pasa</span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2 font-display font-bold text-xs uppercase tracking-wider text-amber-300">
              <Zap className="w-4 h-4" />
              Tanto
            </div>
            <ul className="space-y-1 text-xs text-slate-200">
              <li className="flex items-center gap-1.5 text-emerald-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Aire o 1 bote · Pared izq. y rebote</span>
              </li>
              <li className="flex items-center gap-1.5 text-rose-300">
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Doble bote · Contracancha · Sin frontis</span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2 font-display font-bold text-xs uppercase tracking-wider text-white">
              <Trophy className="w-4 h-4 text-limefront" />
              Sets y Dúos
            </div>
            <ul className="space-y-1 text-xs text-slate-200">
              <li className="flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] font-bold">
                  BO3
                </span>
                <span>15 · 15 · desempate a 10</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] font-bold">
                  2v2
                </span>
                <span>Delantero + Zaguero</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Tipos de pelota de frontenis */}
        <div className="mt-3 rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 font-display font-bold text-xs uppercase tracking-wider text-limefront">
            <CircleDot className="w-4 h-4" />
            Tipos de pelota
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {BALL_ROSTER.map((ball) => (
              <div
                key={ball.id}
                className="rounded-xl bg-slate-900/75 border border-white/10 p-2.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center gap-2">
                  <BallIcon ballType={ball.id} size="sm" proportional />
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-bold text-white">{ball.name}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {ball.diameterMm} mm · {ball.nickname}
                    </div>
                  </div>
                </div>
                <div
                  className="text-[10px] font-extrabold uppercase tracking-wide"
                  style={{ color: ball.visual.accentColor }}
                >
                  {ball.tagline}
                </div>
                <p className="text-[11px] text-slate-300/90 leading-snug">{ball.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
