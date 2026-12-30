import type { RacketDefinition } from '@frontenis/shared';

interface RacketIconProps {
  racket: RacketDefinition;
  className?: string;
}

export function RacketIcon({ racket, className = 'w-7 h-10' }: RacketIconProps) {
  const { visual } = racket;
  const rx = 9.5 * visual.headScaleX;
  const ry = 12 * visual.headScaleY;
  const sw = Math.max(1.8, 2.3 * visual.frameThickness);

  return (
    <svg viewBox="0 0 36 52" className={`${className} shrink-0`} aria-hidden="true">
      {/* Mango */}
      <rect
        x="15.8"
        y="34"
        width="4.4"
        height="15"
        rx="1.6"
        fill={visual.frameCss}
        stroke={visual.accentCss}
        strokeWidth="0.6"
      />
      <rect x="15.4" y="38" width="5.2" height="3.2" rx="0.8" fill={visual.accentCss} />
      {/* Cuello */}
      <path
        d={
          visual.throatStyle === 'open'
            ? 'M16.2 35 L9.5 23 M19.8 35 L26.5 23'
            : visual.throatStyle === 'slim'
              ? 'M16.6 35 L12.5 24 M19.4 35 L23.5 24'
              : 'M16.4 35 L11 23 M19.6 35 L25 23'
        }
        stroke={visual.frameCss}
        strokeWidth={
          visual.throatStyle === 'heavy' || visual.throatStyle === 'reinforced' ? 2.6 : 1.9
        }
        strokeLinecap="round"
      />
      {/* Barra estabilizadora (Muro) o refuerzo en V (Cañón) */}
      {visual.hasBridgeBar && (
        <line
          x1="11.5"
          y1="26.5"
          x2="24.5"
          y2="26.5"
          stroke={visual.accentCss}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}
      {visual.throatStyle === 'heavy' && (
        <polygon points="14,27 22,27 18,31.5" fill={visual.accentCss} />
      )}
      {/* Encordado */}
      <ellipse
        cx="18"
        cy="14.5"
        rx={rx - 1}
        ry={ry - 1}
        fill={visual.stringsCss}
        fillOpacity="0.22"
      />
      <line
        x1="18"
        y1={14.5 - ry + 1}
        x2="18"
        y2={14.5 + ry - 1}
        stroke={visual.stringsCss}
        strokeOpacity="0.6"
        strokeWidth="0.7"
      />
      <line
        x1={18 - rx * 0.45}
        y1={14.5 - ry * 0.85}
        x2={18 - rx * 0.45}
        y2={14.5 + ry * 0.85}
        stroke={visual.stringsCss}
        strokeOpacity="0.55"
        strokeWidth="0.6"
      />
      <line
        x1={18 + rx * 0.45}
        y1={14.5 - ry * 0.85}
        x2={18 + rx * 0.45}
        y2={14.5 + ry * 0.85}
        stroke={visual.stringsCss}
        strokeOpacity="0.55"
        strokeWidth="0.6"
      />
      <line
        x1={18 - rx + 1}
        y1="14.5"
        x2={18 + rx - 1}
        y2="14.5"
        stroke={visual.stringsCss}
        strokeOpacity="0.6"
        strokeWidth="0.7"
      />
      <line
        x1={18 - rx * 0.82}
        y1="9.5"
        x2={18 + rx * 0.82}
        y2="9.5"
        stroke={visual.stringsCss}
        strokeOpacity="0.5"
        strokeWidth="0.6"
      />
      <line
        x1={18 - rx * 0.82}
        y1="19.5"
        x2={18 + rx * 0.82}
        y2="19.5"
        stroke={visual.stringsCss}
        strokeOpacity="0.5"
        strokeWidth="0.6"
      />
      {/* Marco */}
      <ellipse
        cx="18"
        cy="14.5"
        rx={rx}
        ry={ry}
        fill="none"
        stroke={visual.frameCss}
        strokeWidth={sw}
      />
      {/* Protector/Acento superior */}
      <path
        d={`M ${18 - rx * 0.72} ${14.5 - ry * 0.68} A ${rx} ${ry} 0 0 1 ${18 + rx * 0.72} ${14.5 - ry * 0.68}`}
        fill="none"
        stroke={visual.accentCss}
        strokeWidth={sw * 0.8}
        strokeLinecap="round"
      />
    </svg>
  );
}
