import { BALL_ROSTER, getBallDef, type BallType } from '@frontenis/shared';

interface BallIconProps {
  ballType: BallType;
  size?: 'xs' | 'sm' | 'md';
  proportional?: boolean;
}

/**
 * Icono SVG fiel de la pelota (Olímpica blanca, Preolímpica amarilla o Bicolor mitad/mitad)
 * con escala proporcional opcional para apreciar la diferencia de tamaño.
 */
export function BallIcon({ ballType, size = 'md', proportional = false }: BallIconProps) {
  const def = getBallDef(ballType);
  const basePx = size === 'xs' ? 12 : size === 'sm' ? 18 : 28;
  const scale = proportional
    ? ballType === 'olimpica'
      ? 0.8
      : ballType === 'bicolor'
        ? 0.92
        : 1.08
    : 1;
  const px = Math.round(basePx * scale);
  const gradId = `ball-shine-${ballType}-${size}`;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 32 32"
      className="shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradId} cx="34%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0.38" />
        </radialGradient>
        <clipPath id={`clip-${gradId}`}>
          <circle cx="16" cy="16" r="14" />
        </clipPath>
      </defs>

      <g clipPath={`url(#clip-${gradId})`}>
        {def.visual.pattern === 'bicolor' ? (
          <>
            <rect x="0" y="0" width="32" height="32" fill={def.visual.primaryColor} />
            <path d="M 0 0 L 32 0 L 32 16 Q 24 22 16 16 Q 8 10 0 16 Z" fill={def.visual.secondaryColor} />
            <path
              d="M 0 16 Q 8 10 16 16 Q 24 22 32 16"
              fill="none"
              stroke={def.visual.seamColor}
              strokeWidth="1.9"
            />
          </>
        ) : (
          <>
            <circle cx="16" cy="16" r="14" fill={def.visual.primaryColor} />
            <path
              d="M 3 12 Q 11 19 16 16 Q 21 13 29 20"
              fill="none"
              stroke={def.visual.seamColor}
              strokeOpacity="0.55"
              strokeWidth="1.7"
            />
          </>
        )}
        <circle cx="16" cy="16" r="14" fill={`url(#${gradId})`} />
      </g>
      <circle
        cx="16"
        cy="16"
        r="13.5"
        fill="none"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1"
      />
    </svg>
  );
}

interface BallTypePickerProps {
  value: BallType;
  onChange: (ballType: BallType) => void;
  compact?: boolean;
  showDetails?: boolean;
}

export function BallTypePicker({
  value,
  onChange,
  compact = false,
  showDetails = true,
}: BallTypePickerProps) {
  const active = getBallDef(value);

  return (
    <div>
      <div className="grid grid-cols-3 gap-2 mt-1.5">
        {BALL_ROSTER.map((ball) => {
          const selected = ball.id === value;
          return (
            <button
              key={ball.id}
              type="button"
              onClick={() => onChange(ball.id)}
              aria-pressed={selected}
              title={`${ball.name} (${ball.diameterMm} mm) · ${ball.tagline}`}
              className={`rounded-xl border transition flex flex-col items-center text-center ${
                compact ? 'py-2 px-1.5 gap-1' : 'py-2.5 px-2 gap-1.5'
              } ${
                selected
                  ? 'bg-white/10 text-white'
                  : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
              }`}
              style={
                selected
                  ? {
                      borderColor: ball.visual.accentColor,
                      boxShadow: `0 0 0 1px ${ball.visual.accentColor}55`,
                    }
                  : undefined
              }
            >
              <div className="h-8 flex items-center justify-center">
                <BallIcon ballType={ball.id} size={compact ? 'sm' : 'md'} proportional />
              </div>
              <div className="leading-tight">
                <div className={`font-bold ${compact ? 'text-[11px]' : 'text-xs'}`}>
                  {ball.name}
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  {ball.diameterMm} mm
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {showDetails && (
        <div className="mt-2 rounded-xl bg-slate-900/65 border border-white/10 px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-white flex items-center gap-1.5">
              <BallIcon ballType={active.id} size="xs" />
              {active.name}
              <span className="text-slate-400 font-normal">· {active.nickname}</span>
            </span>
            <span
              className="text-[10px] font-extrabold uppercase tracking-wide"
              style={{ color: active.visual.accentColor }}
            >
              {active.tagline}
            </span>
          </div>
          <p className="text-[11px] text-slate-300/90 leading-snug">{active.description}</p>
          <div className="grid grid-cols-4 gap-2 pt-0.5">
            {(
              [
                { label: 'Vel', val: active.stats.speed },
                { label: 'Bote', val: active.stats.bounce },
                { label: 'Efecto', val: active.stats.spin },
                { label: 'Control', val: active.stats.control },
              ] as const
            ).map((st) => (
              <div key={st.label} className="space-y-0.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  {st.label}
                </div>
                <div className="flex gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <span
                      key={n}
                      className="h-1 flex-1 rounded-full"
                      style={{
                        backgroundColor:
                          n <= st.val ? active.visual.accentColor : 'rgba(255,255,255,0.12)',
                      }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
