import { BookOpen, X } from 'lucide-react';

interface RulesModalProps {
  onClose: () => void;
}

export function RulesModal({ onClose }: RulesModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl hud-glass p-6 shadow-hud animate-pop-in">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-400/20 text-cyan-300">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">Reglamento Frontenis · 11 Cuadros</h2>
              <p className="text-xs text-slate-300">Frontón largo de 11 cuadros (40 m) con física realista</p>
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

        {/* Diagrama SVG de la cancha 30m */}
        <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3 mb-5">
          <svg viewBox="0 0 620 190" className="w-full h-auto">
            {/* Contracancha */}
            <rect x="40" y="128" width="540" height="42" fill="#173d7a" />
            {/* Cancha */}
            <rect x="40" y="28" width="540" height="100" fill="#1d56a8" stroke="#e2e8f0" strokeWidth="2" />
            {/* Zona de saque válido (C3..C5 sobre 40m) */}
            <rect x="182" y="28" width="95" height="100" fill="rgba(217,255,63,0.18)" />
            {/* Frontis */}
            <rect x="30" y="28" width="10" height="100" fill="#eab308" />
            {/* Línea roja contracancha */}
            <line x1="40" y1="128" x2="580" y2="128" stroke="#ef4444" strokeWidth="3.5" />
            {/* Cuadros 3, 5, 7 y 11 */}
            <line x1="182" y1="28" x2="182" y2="128" stroke="#f8fafc" strokeWidth="2.5" />
            <line x1="277" y1="28" x2="277" y2="128" stroke="#f8fafc" strokeWidth="2.5" />
            <line x1="371" y1="28" x2="371" y2="128" stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="5 4" />
            <line x1="560" y1="28" x2="560" y2="128" stroke="#facc15" strokeWidth="2" />
            {/* Pared izq label */}
            <line x1="40" y1="28" x2="580" y2="28" stroke="#1f7a5b" strokeWidth="6" />
            <text x="310" y="19" textAnchor="middle" fill="#86efac" fontSize="11" fontWeight="700">
              PARED IZQUIERDA (11 Cuadros · 40 m · Válido rebote / dos paredes)
            </text>
            <text x="16" y="78" textAnchor="middle" fill="#fde047" fontSize="10" fontWeight="700" transform="rotate(-90 16 78)">
              FRONTIS
            </text>
            <text x="182" y="144" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">
              C3 (Falta)
            </text>
            <text x="277" y="144" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">
              C5 (Pasa)
            </text>
            <text x="371" y="144" textAnchor="middle" fill="#cbd5e1" fontSize="10">
              C7
            </text>
            <text x="556" y="144" textAnchor="middle" fill="#facc15" fontSize="10" fontWeight="700">
              C11 · 38.5m
            </text>
            <text x="229" y="82" textAnchor="middle" fill="#d9ff3f" fontSize="11" fontWeight="700">
              SAQUE VÁLIDO
            </text>
            <text x="111" y="82" textAnchor="middle" fill="#fca5a5" fontSize="11" fontWeight="700">
              FALTA
            </text>
            <text x="415" y="82" textAnchor="middle" fill="#fde68a" fontSize="11" fontWeight="700">
              PASA (Olímpico)
            </text>
            <text x="310" y="160" textAnchor="middle" fill="#fca5a5" fontSize="10" fontWeight="600">
              CONTRACANCHA (bote aquí = fuera)
            </text>
          </svg>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-200 leading-relaxed">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <h3 className="font-display font-bold text-limefront text-sm mb-1.5">Medidas y Chapa</h3>
            <p>
              Cancha larga de <strong>11 cuadros (40 m)</strong> × <strong>10 m</strong> de ancho × <strong>10 m</strong> de alto.
              La <strong>chapa amarilla</strong> inferior está a <strong>1.0 m</strong>: golpear debajo o a la derecha de la línea roja del frontis da el punto al rival.
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <h3 className="font-display font-bold text-limefront text-sm mb-1.5">Saque Olímpico vs Preolímpico</h3>
            <p>
              <strong>Olímpico:</strong> sacas desde Cuadro 5; debe botar entre Cuadro 3 y Cuadro 5. Una 1.ª pasa repite saque; la <strong>2.ª pasa</strong> regala el punto.
              <br />
              <strong>Preolímpico:</strong> sacas desde Cuadro 3, sin regla de pasa.
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <h3 className="font-display font-bold text-limefront text-sm mb-1.5">Desarrollo del Tanto</h3>
            <p>
              Puedes golpear de aire o tras <strong>un solo bote</strong>. Son válidos los rebotes en pared izquierda y rebote trasero. Pierdes el tanto por <strong>doble bote</strong>, chapa, no llegar al frontis o caer en contracancha.
            </p>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
            <h3 className="font-display font-bold text-limefront text-sm mb-1.5">Puntuación y Dúos (2v2)</h3>
            <p>
              Formato oficial FIPV al mejor de 3 sets: <strong>15 / 15 / desempate a 10</strong> tantos. En <strong>2 vs 2</strong>, delantero y zaguero cubren la cancha en equipo antes del segundo bote.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
