import type { GlyphAction } from '../components/InputGlyph';

export type TipCategory = 'basico' | 'tactica' | 'avanzado';

export interface GameTip {
  id: string;
  category: TipCategory;
  title: string;
  summary: string;
  whenToUse: string;
  glyphs?: GlyphAction[];
  combineWithPlus?: boolean;
  holdPrompt?: boolean;
}

export const TIP_CATEGORY_META: Record<
  TipCategory,
  { label: string; badgeClass: string; dotColor: string }
> = {
  basico: {
    label: 'Básico',
    badgeClass: 'bg-limefront/15 text-limefront border-limefront/40',
    dotColor: '#d9ff3f',
  },
  tactica: {
    label: 'Táctica',
    badgeClass: 'bg-cyan-400/15 text-cyan-200 border-cyan-400/40',
    dotColor: '#22d3ee',
  },
  avanzado: {
    label: 'Avanzado',
    badgeClass: 'bg-amber-400/15 text-amber-200 border-amber-400/45',
    dotColor: '#fbbf24',
  },
};

export const GAME_TIPS: readonly GameTip[] = [
  {
    id: 'antena-ayuda',
    category: 'basico',
    title: 'Antena de ayuda 3D',
    summary: 'La antena en tu espalda brilla en amarillo cuando te guía suavemente hacia la zona del bote.',
    whenToUse: 'Actívala en Casual para aprender distancias; en Competitivo se apaga para control 100% manual.',
    glyphs: ['move'],
  },
  {
    id: 'efecto-cortada',
    category: 'avanzado',
    title: 'Tirar con Efecto +',
    summary: 'Aplica efecto cortado para frenar el bote y que la bola caiga seca y baja tras el frontis.',
    whenToUse: 'Cuando el rival defiende atrás y quieres forzarlo a correr hacia adelante.',
    glyphs: ['effect', 'forehand'],
    combineWithPlus: true,
  },
  {
    id: 'remate-aereo',
    category: 'avanzado',
    title: 'Remate aéreo imparable',
    summary: 'Salta con ≥50% estamina y golpea cuando la bola pase sobre tu cabeza para rematar al piso.',
    whenToUse: 'Cuando el rival te regala un globo corto o un bote alto en media cancha.',
    glyphs: ['jump', 'forehand'],
    combineWithPlus: true,
  },
  {
    id: 'doble-pared',
    category: 'avanzado',
    title: 'Golpe a doble pared',
    summary: 'Apunta a la pared izquierda hasta ver la mira cian: la bola rebota al frontis y abre ángulo.',
    whenToUse: 'Para descolocar a un rival pegado a la izquierda o cambiar el ritmo del rally.',
    glyphs: ['aim', 'backhand'],
    combineWithPlus: true,
  },
  {
    id: 'golpe-rasante-bajo',
    category: 'tactica',
    title: 'Golpes bajos y rasantes',
    summary: 'Apunta justo arriba de la chapa (1 m) con carga media-alta para un tiro rápido y difícil de levantar.',
    whenToUse: 'Para presionar al rival y obligarlo a agacharse o jugarse una salvada.',
    glyphs: ['aim', 'forehand'],
    holdPrompt: true,
  },
  {
    id: 'globo-curveado',
    category: 'tactica',
    title: 'Tiro alto hacia el fondo',
    summary: 'Apunta a la parte alta del frontis y golpea para mandar una parábola alta y ganar segundos valiosos.',
    whenToUse: 'Si estás fuera de posición, te presionan adelante o quieres superar al delantero en 2v2.',
    glyphs: ['aim', 'forehand'],
  },
  {
    id: 'salvada-plancha',
    category: 'avanzado',
    title: 'Salvada en plancha',
    summary: 'Lánzate al suelo (50% estamina) para ampliar tu alcance en bolas bajas casi perdidas.',
    whenToUse: 'Solo en emergencia: devuelve suave y te deja unos instantes levantándote.',
    glyphs: ['dive'],
  },
  {
    id: 'lado-correcto',
    category: 'basico',
    title: 'Derecha o Revés según lado',
    summary: 'Golpea de Derecha si la bola cae a tu derecha y de Revés si cae a tu izquierda.',
    whenToUse: 'Usa siempre el lado correcto o el swing fallará al aire.',
    glyphs: ['backhand', 'forehand'],
  },
  {
    id: 'carga-potencia',
    category: 'tactica',
    title: 'Controla tu fuerza de golpe',
    summary: 'Un toque rápido hace una dejada corta; mantener pulsado carga potencia para empujar al rival.',
    whenToUse: 'Alterna tiros potentes al fondo con dejadas suaves cerca del frontis.',
    glyphs: ['forehand'],
    holdPrompt: true,
  },
  {
    id: 'estamina-50',
    category: 'tactica',
    title: 'Reserva 50% de estamina',
    summary: 'Sprint, Salto (50%) y Salvada (50%) comparten barra; agotarla te impide saltar o lanzarte.',
    whenToUse: 'Suelta el sprint al llegar a la bola para recuperar energía antes del próximo tiro.',
    glyphs: ['sprint'],
  },
  {
    id: 'saque-zona',
    category: 'basico',
    title: 'Saque preciso (C3 – C5)',
    summary: 'Carga entre la zona verde y cian para botar entre Cuadro 3 y 5; muy corto es falta y largo es pasa.',
    whenToUse: 'En modo Olímpico, dos pasas seguidas regalan el punto al rival.',
    glyphs: ['forehand'],
    holdPrompt: true,
  },
  {
    id: 'rebote-fondo',
    category: 'tactica',
    title: 'Aprovecha la pared de rebote',
    summary: 'Si una bola rápida te supera hacia atrás, déjala rebotar en el muro de fondo y pégale al volver.',
    whenToUse: 'Evita forzar un golpe incómodo de espaldas pegado al cuadro 11.',
    glyphs: ['move'],
  },
];

export function getInitialTipIndex(): number {
  return Math.floor(Math.random() * GAME_TIPS.length);
}
