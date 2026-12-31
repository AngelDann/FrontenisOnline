import type { CourtVoteChoice } from '@frontenis/shared';
import { useId } from 'react';

interface CourtPreviewProps {
  theme: CourtVoteChoice;
  className?: string;
}

/**
 * Vista previa arquitectónica SVG en perspectiva de cada escenario del frontón.
 * Sin contextos WebGL extra ni carga de texturas: nítida en móvil y escritorio.
 */
export function CourtPreview({ theme, className = '' }: CourtPreviewProps) {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `cp-${uid}-${name}`;

  if (theme === 'random') {
    return (
      <svg
        viewBox="0 0 160 90"
        preserveAspectRatio="xMidYMid slice"
        className={`w-full h-full block ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={id('r-bg')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="50%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>
          <linearGradient id={id('r-tl')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id={id('r-tr')} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb923c" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#7c2d12" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id={id('r-bl')} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#7e22ce" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id={id('r-br')} x1="1" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#a3b86c" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#3f3f46" stopOpacity="0.25" />
          </linearGradient>
          <radialGradient id={id('r-glow')} cx="50%" cy="50%" r="45%">
            <stop offset="0%" stopColor="#d9ff3f" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#d9ff3f" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="160" height="90" fill={`url(#${id('r-bg')})`} />
        <polygon points="0,0 80,0 80,45 0,45" fill={`url(#${id('r-tl')})`} />
        <polygon points="80,0 160,0 160,45 80,45" fill={`url(#${id('r-tr')})`} />
        <polygon points="0,45 80,45 80,90 0,90" fill={`url(#${id('r-bl')})`} />
        <polygon points="80,45 160,45 160,90 80,90" fill={`url(#${id('r-br')})`} />

        {/* Silueta sutil de frontón en perspectiva */}
        <polygon points="0,10 52,22 52,61 0,90" fill="#ffffff" fillOpacity="0.06" />
        <polygon points="52,22 150,22 150,61 52,61" fill="#ffffff" fillOpacity="0.08" />
        <polygon points="0,90 52,61 150,61 160,90" fill="#020617" fillOpacity="0.36" />
        <line x1="52" y1="22" x2="52" y2="61" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="1" />
        <line x1="52" y1="61" x2="150" y2="61" stroke="#d9ff3f" strokeOpacity="0.55" strokeWidth="1.2" />
        <line x1="0" y1="90" x2="52" y2="61" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="1" />

        {/* División sutil en cruz */}
        <line x1="80" y1="0" x2="80" y2="90" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1" />
        <line x1="0" y1="45" x2="160" y2="45" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1" />

        {/* Resplandor e interrogación central */}
        <circle cx="80" cy="45" r="34" fill={`url(#${id('r-glow')})`} />
        <circle
          cx="80"
          cy="45"
          r="16"
          fill="#020617"
          fillOpacity="0.72"
          stroke="#d9ff3f"
          strokeWidth="1.6"
        />
        <text
          x="80"
          y="52"
          textAnchor="middle"
          fill="#d9ff3f"
          fontSize="20"
          fontWeight="800"
          fontFamily="Space Grotesk, sans-serif"
        >
          ?
        </text>
      </svg>
    );
  }

  if (theme === 'clasica') {
    return (
      <svg
        viewBox="0 0 160 90"
        preserveAspectRatio="xMidYMid slice"
        className={`w-full h-full block ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={id('c-sky')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="65%" stopColor="#bae6fd" />
            <stop offset="100%" stopColor="#fef3c7" />
          </linearGradient>
          <linearGradient id={id('c-wall')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3f9e7a" />
            <stop offset="100%" stopColor="#1e5f46" />
          </linearGradient>
          <linearGradient id={id('c-left')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#267355" />
            <stop offset="100%" stopColor="#318a68" />
          </linearGradient>
          <linearGradient id={id('c-floor')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
        </defs>

        {/* Cielo y árboles de parque */}
        <rect width="160" height="90" fill={`url(#${id('c-sky')})`} />
        <circle cx="132" cy="14" r="8" fill="#fef08a" fillOpacity="0.9" />
        <circle cx="42" cy="24" r="14" fill="#15803d" />
        <circle cx="62" cy="21" r="12" fill="#16a34a" />
        <circle cx="128" cy="26" r="13" fill="#15803d" />
        <circle cx="146" cy="22" r="11" fill="#16a34a" />

        {/* Contracancha exterior césped */}
        <polygon points="145,25 160,25 160,90 156,90" fill="#166534" />
        <polygon points="145,60 160,60 160,90 152,90" fill="#15803d" />

        {/* Pared izquierda */}
        <polygon points="0,8 52,22 52,61 0,90" fill={`url(#${id('c-left')})`} />
        {/* Marcas de cuadros */}
        <line x1="16" y1="12.5" x2="16" y2="81" stroke="#facc15" strokeOpacity="0.3" strokeWidth="1" />
        <line x1="30" y1="16.2" x2="30" y2="73" stroke="#facc15" strokeOpacity="0.35" strokeWidth="1" />
        <line x1="42" y1="19.5" x2="42" y2="66.5" stroke="#facc15" strokeOpacity="0.35" strokeWidth="1" />
        <text x="19" y="54" fill="#fef08a" fontSize="6" fontWeight="700" opacity="0.85">3</text>
        <text x="33" y="50" fill="#fef08a" fontSize="5.2" fontWeight="700" opacity="0.85">5</text>

        {/* Frontis oficial */}
        <polygon points="52,22 146,22 146,61 52,61" fill={`url(#${id('c-wall')})`} />
        {/* Franja superior crema */}
        <rect x="52" y="22" width="94" height="3" fill="#e2e8f0" fillOpacity="0.7" />
        {/* Sutil logo en frontis */}
        <rect x="76" y="34" width="46" height="2" rx="1" fill="#fef08a" fillOpacity="0.45" />
        {/* Chapa y línea roja lateral */}
        <rect x="52" y="57.5" width="94" height="3.5" fill="#dc2626" />
        <line x1="145" y1="22" x2="145" y2="61" stroke="#ef4444" strokeWidth="1.8" />

        {/* Suelo azul torneo */}
        <polygon points="0,90 52,61 146,61 160,90" fill={`url(#${id('c-floor')})`} />
        {/* Zona de saque amarilla */}
        <polygon points="18,80 42,66.5 148,66.5 153,80" fill="#facc15" fillOpacity="0.22" />
        {/* Líneas blancas */}
        <line x1="18" y1="80" x2="153" y2="80" stroke="#f8fafc" strokeWidth="1.2" />
        <line x1="36" y1="70" x2="149.5" y2="70" stroke="#f8fafc" strokeWidth="0.9" strokeOpacity="0.85" />
        <line x1="145" y1="61" x2="157" y2="90" stroke="#ef4444" strokeWidth="1.5" />
        <line x1="0" y1="90" x2="52" y2="61" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1" />
        <line x1="52" y1="22" x2="52" y2="61" stroke="#0f172a" strokeOpacity="0.35" strokeWidth="1.2" />
      </svg>
    );
  }

  if (theme === 'pelotari') {
    return (
      <svg
        viewBox="0 0 160 90"
        preserveAspectRatio="xMidYMid slice"
        className={`w-full h-full block ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={id('p-sky')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#09090b" />
            <stop offset="60%" stopColor="#2c0b04" />
            <stop offset="100%" stopColor="#7c2d12" />
          </linearGradient>
          <linearGradient id={id('p-wall')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18181b" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <linearGradient id={id('p-flame')} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#ff5a00" />
            <stop offset="55%" stopColor="#ff9a2e" />
            <stop offset="100%" stopColor="#fde047" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id={id('p-floor')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f0d06" />
            <stop offset="100%" stopColor="#0b0b0d" />
          </linearGradient>
        </defs>

        <rect width="160" height="90" fill={`url(#${id('p-sky')})`} />
        <ellipse cx="100" cy="24" rx="52" ry="18" fill="#ff5a00" fillOpacity="0.22" />

        {/* Contracancha oscura */}
        <polygon points="146,24 160,24 160,90 156,90" fill="#09090b" />

        {/* Pared izquierda */}
        <polygon points="0,8 52,22 52,61 0,90" fill="#111114" />
        {/* Franjas de neón naranja en pared izquierda */}
        <polygon points="8,42 26,34 20,76 4,86" fill="#ff5a00" fillOpacity="0.22" />
        <line x1="16" y1="12.5" x2="16" y2="81" stroke="#ff7a1a" strokeOpacity="0.45" strokeWidth="1" />
        <line x1="34" y1="17.2" x2="34" y2="71" stroke="#ff7a1a" strokeOpacity="0.45" strokeWidth="1" />
        <path d="M 10,74 Q 20,48 32,56 Q 22,68 18,79 Z" fill={`url(#${id('p-flame')})`} fillOpacity="0.7" />

        {/* Frontis obsidiana */}
        <polygon points="52,22 146,22 146,61 52,61" fill={`url(#${id('p-wall')})`} />
        {/* Llamaradas geométricas */}
        <path d="M 60,58 L 76,30 L 84,48 L 99,26 L 109,46 L 122,32 L 136,58 Z" fill={`url(#${id('p-flame')})`} fillOpacity="0.65" />
        <rect x="66" y="42" width="66" height="2.2" fill="#ffa24a" fillOpacity="0.85" />
        {/* Chapa neón */}
        <rect x="52" y="57.5" width="94" height="3.5" fill="#ff5a00" />
        <line x1="52" y1="57.5" x2="146" y2="57.5" stroke="#fde047" strokeWidth="1" />
        <line x1="145" y1="22" x2="145" y2="61" stroke="#ff5a00" strokeWidth="1.8" />

        {/* Piso reflectante oscuro con líneas neón */}
        <polygon points="0,90 52,61 146,61 160,90" fill={`url(#${id('p-floor')})`} />
        <polygon points="62,61 136,61 146,90 48,90" fill="#ff5a00" fillOpacity="0.14" />
        <line x1="18" y1="80" x2="153" y2="80" stroke="#ffa24a" strokeWidth="1.3" />
        <line x1="36" y1="70" x2="149.5" y2="70" stroke="#ff7a1a" strokeWidth="0.9" strokeOpacity="0.8" />
        <line x1="145" y1="61" x2="157" y2="90" stroke="#ff5a00" strokeWidth="1.6" />
        <line x1="0" y1="90" x2="52" y2="61" stroke="#ff9a4d" strokeOpacity="0.8" strokeWidth="1.1" />
        <line x1="52" y1="22" x2="52" y2="61" stroke="#ff5a00" strokeOpacity="0.55" strokeWidth="1.2" />

        {/* Brasas flotantes */}
        <circle cx="72" cy="18" r="1.3" fill="#fde047" />
        <circle cx="118" cy="14" r="1" fill="#fb923c" />
        <circle cx="134" cy="30" r="1.2" fill="#fde047" fillOpacity="0.85" />
      </svg>
    );
  }

  if (theme === 'alba') {
    return (
      <svg
        viewBox="0 0 160 90"
        preserveAspectRatio="xMidYMid slice"
        className={`w-full h-full block ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={id('a-sky')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3f3f46" />
            <stop offset="65%" stopColor="#71717a" />
            <stop offset="100%" stopColor="#a1a1aa" />
          </linearGradient>
          <linearGradient id={id('a-wall')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6b6b66" />
            <stop offset="100%" stopColor="#3f3f42" />
          </linearGradient>
          <linearGradient id={id('a-floor')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#404044" />
            <stop offset="100%" stopColor="#262629" />
          </linearGradient>
        </defs>

        <rect width="160" height="90" fill={`url(#${id('a-sky')})`} />
        {/* Silueta industrial */}
        <rect x="64" y="10" width="12" height="14" fill="#27272a" />
        <rect x="80" y="6" width="8" height="18" fill="#18181b" />
        <rect x="120" y="12" width="18" height="12" fill="#27272a" />

        {/* Contracancha hormigón */}
        <polygon points="146,24 160,24 160,90 156,90" fill="#27272a" />

        {/* Pared izquierda concreto */}
        <polygon points="0,8 52,22 52,61 0,90" fill="#52525b" />
        {/* Bandas diagonales stencil punk */}
        <polygon points="4,22 24,28 18,79 0,88" fill="#18181b" fillOpacity="0.45" />
        <line x1="8" y1="68" x2="46" y2="34" stroke="#f4f4f5" strokeOpacity="0.65" strokeWidth="2.4" />
        <line x1="18" y1="74" x2="48" y2="46" stroke="#f4f4f5" strokeOpacity="0.35" strokeWidth="1.2" />

        {/* Frontis concreto crudo */}
        <polygon points="52,22 146,22 146,61 52,61" fill={`url(#${id('a-wall')})`} />
        {/* Gráficos stencil alto contraste */}
        <polygon points="58,28 96,28 88,52 58,52" fill="#18181b" fillOpacity="0.68" />
        <line x1="62" y1="48" x2="92" y2="31" stroke="#f4f4f5" strokeWidth="2.6" />
        <line x1="62" y1="31" x2="92" y2="48" stroke="#f4f4f5" strokeWidth="2" />
        <circle cx="118" cy="40" r="10" fill="none" stroke="#f4f4f5" strokeWidth="2.2" strokeDasharray="6 3" />
        <circle cx="118" cy="40" r="3" fill="#f87171" />
        {/* Chapa acero */}
        <rect x="52" y="57.5" width="94" height="3.5" fill="#b3a47c" />
        <line x1="145" y1="22" x2="145" y2="61" stroke="#f87171" strokeWidth="1.8" />

        {/* Suelo asfalto */}
        <polygon points="0,90 52,61 146,61 160,90" fill={`url(#${id('a-floor')})`} />
        <line x1="18" y1="80" x2="153" y2="80" stroke="#f1f5f9" strokeWidth="1.2" />
        <line x1="36" y1="70" x2="149.5" y2="70" stroke="#e4e4e7" strokeWidth="0.9" strokeOpacity="0.7" />
        <line x1="145" y1="61" x2="157" y2="90" stroke="#f87171" strokeWidth="1.5" />
        <line x1="0" y1="90" x2="52" y2="61" stroke="#e4e4e7" strokeOpacity="0.6" strokeWidth="1" />
        <line x1="52" y1="22" x2="52" y2="61" stroke="#09090b" strokeOpacity="0.5" strokeWidth="1.2" />
      </svg>
    );
  }

  if (theme === 'kai') {
    return (
      <svg
        viewBox="0 0 160 90"
        preserveAspectRatio="xMidYMid slice"
        className={`w-full h-full block ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={id('k-sky')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f0524" />
            <stop offset="55%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#db2777" />
          </linearGradient>
          <linearGradient id={id('k-sun')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="55%" stopColor="#f472b6" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
          <linearGradient id={id('k-floor')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2e1065" />
            <stop offset="100%" stopColor="#09061f" />
          </linearGradient>
        </defs>

        <rect width="160" height="90" fill={`url(#${id('k-sky')})`} />
        {/* Contracancha oscura */}
        <polygon points="146,24 160,24 160,90 156,90" fill="#0b0520" />

        {/* Pared izquierda synthwave */}
        <polygon points="0,8 52,22 52,61 0,90" fill="#1e0a3c" />
        {/* Barras de ecualizador */}
        <rect x="8" y="48" width="4" height="22" fill="#22d3ee" fillOpacity="0.7" />
        <rect x="15" y="38" width="4" height="30" fill="#f472b6" fillOpacity="0.75" />
        <rect x="22" y="44" width="4" height="22" fill="#22d3ee" fillOpacity="0.7" />
        <rect x="29" y="32" width="4" height="31" fill="#f472b6" fillOpacity="0.7" />
        <rect x="36" y="42" width="4" height="20" fill="#22d3ee" fillOpacity="0.65" />

        {/* Frontis retro */}
        <polygon points="52,22 146,22 146,61 52,61" fill="#1a0936" />
        {/* Sol retro con franjas */}
        <circle cx="99" cy="43" r="14" fill={`url(#${id('k-sun')})`} />
        <rect x="83" y="43" width="32" height="1.8" fill="#1a0936" />
        <rect x="83" y="47" width="32" height="2" fill="#1a0936" />
        <rect x="83" y="51.2" width="32" height="2.4" fill="#1a0936" />
        {/* Líneas de onda neón */}
        <line x1="52" y1="22" x2="146" y2="22" stroke="#f0abfc" strokeWidth="1.2" />
        <rect x="52" y="57.5" width="94" height="3.5" fill="#22d3ee" />
        <line x1="145" y1="22" x2="145" y2="61" stroke="#22d3ee" strokeWidth="1.8" />

        {/* Piso retícula perspectiva */}
        <polygon points="0,90 52,61 146,61 160,90" fill={`url(#${id('k-floor')})`} />
        <line x1="18" y1="80" x2="153" y2="80" stroke="#f0abfc" strokeWidth="1.1" />
        <line x1="36" y1="70" x2="149.5" y2="70" stroke="#f0abfc" strokeWidth="0.9" strokeOpacity="0.85" />
        {/* Meridianos perspectiva */}
        <line x1="72" y1="61" x2="40" y2="90" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="0.8" />
        <line x1="99" y1="61" x2="96" y2="90" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="0.8" />
        <line x1="126" y1="61" x2="142" y2="90" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="0.8" />
        <line x1="145" y1="61" x2="157" y2="90" stroke="#22d3ee" strokeWidth="1.6" />
        <line x1="0" y1="90" x2="52" y2="61" stroke="#f0abfc" strokeOpacity="0.85" strokeWidth="1.1" />
        <line x1="52" y1="22" x2="52" y2="61" stroke="#22d3ee" strokeOpacity="0.65" strokeWidth="1.2" />

        {/* Estrellas */}
        <circle cx="24" cy="8" r="0.9" fill="#ffffff" />
        <circle cx="72" cy="10" r="1.1" fill="#67e8f9" />
        <circle cx="128" cy="8" r="1" fill="#f472b6" />
        <circle cx="148" cy="14" r="0.8" fill="#ffffff" />
      </svg>
    );
  }

  // bruno — Táctico / Camuflaje
  return (
    <svg
      viewBox="0 0 160 90"
      preserveAspectRatio="xMidYMid slice"
      className={`w-full h-full block ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id('b-sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b4628" />
          <stop offset="65%" stopColor="#657149" />
          <stop offset="100%" stopColor="#a89f74" />
        </linearGradient>
        <linearGradient id={id('b-floor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6a6f46" />
          <stop offset="100%" stopColor="#464b2d" />
        </linearGradient>
      </defs>

      <rect width="160" height="90" fill={`url(#${id('b-sky')})`} />
      {/* Contracancha oliva */}
      <polygon points="146,24 160,24 160,90 156,90" fill="#2e3520" />

      {/* Pared izquierda camuflaje */}
      <polygon points="0,8 52,22 52,61 0,90" fill="#46522e" />
      <polygon points="2,24 22,19 28,44 6,54" fill="#2e3a22" />
      <polygon points="20,46 44,36 46,61 12,78" fill="#7c7550" fillOpacity="0.82" />
      <polygon points="0,66 16,60 12,84 0,90" fill="#2e3a22" />

      {/* Frontis táctico */}
      <polygon points="52,22 146,22 146,61 52,61" fill="#525f36" />
      <polygon points="52,22 86,22 76,40 52,44" fill="#2e3a22" />
      <polygon points="94,26 130,22 136,42 104,48" fill="#8b8259" fillOpacity="0.72" />
      <polygon points="64,42 96,38 88,58 58,58" fill="#3a4526" />
      <polygon points="118,46 146,38 146,58 114,58" fill="#2e3a22" />
      {/* Mira stencil amarilla */}
      <circle cx="99" cy="40" r="8" fill="none" stroke="#fde047" strokeWidth="1.2" strokeOpacity="0.78" />
      <line x1="99" y1="29" x2="99" y2="51" stroke="#fde047" strokeWidth="0.9" strokeOpacity="0.65" />
      <line x1="88" y1="40" x2="110" y2="40" stroke="#fde047" strokeWidth="0.9" strokeOpacity="0.65" />
      {/* Chapa oliva */}
      <rect x="52" y="57.5" width="94" height="3.5" fill="#a3a36f" />
      <line x1="145" y1="22" x2="145" y2="61" stroke="#facc15" strokeWidth="1.6" strokeDasharray="4 2" />

      {/* Suelo táctico con líneas punteadas amarillas */}
      <polygon points="0,90 52,61 146,61 160,90" fill={`url(#${id('b-floor')})`} />
      <line x1="18" y1="80" x2="153" y2="80" stroke="#fde047" strokeWidth="1.3" strokeDasharray="5 3" />
      <line x1="36" y1="70" x2="149.5" y2="70" stroke="#fde047" strokeWidth="0.9" strokeOpacity="0.85" strokeDasharray="4 2.5" />
      <line x1="145" y1="61" x2="157" y2="90" stroke="#facc15" strokeWidth="1.5" strokeDasharray="4 2" />
      <line x1="0" y1="90" x2="52" y2="61" stroke="#fde68a" strokeOpacity="0.65" strokeWidth="1" />
      <line x1="52" y1="22" x2="52" y2="61" stroke="#1c2214" strokeOpacity="0.55" strokeWidth="1.2" />
    </svg>
  );
}
