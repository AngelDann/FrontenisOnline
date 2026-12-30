import { getRankForPoints, RANK_TIERS, type RankId } from '@frontenis/shared';
import { Award, Crown, Shield, Swords } from 'lucide-react';

interface RankBadgeProps {
  rankId?: RankId;
  points?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showPoints?: boolean;
  className?: string;
}

const RANK_ICON: Record<RankId, typeof Shield> = {
  rookie: Shield,
  competidor: Swords,
  veterano: Award,
  maestro: Crown,
};

const RANK_STYLES: Record<RankId, { bg: string; border: string; text: string; glow: string }> = {
  rookie: {
    bg: 'bg-slate-500/20',
    border: 'border-slate-400/40',
    text: 'text-slate-200',
    glow: '',
  },
  competidor: {
    bg: 'bg-sky-500/20',
    border: 'border-sky-400/50',
    text: 'text-sky-300',
    glow: 'shadow-[0_0_12px_rgba(56,189,248,0.22)]',
  },
  veterano: {
    bg: 'bg-amber-500/20',
    border: 'border-amber-400/55',
    text: 'text-amber-300',
    glow: 'shadow-[0_0_14px_rgba(245,158,11,0.28)]',
  },
  maestro: {
    bg: 'bg-limefront/20',
    border: 'border-limefront/70',
    text: 'text-limefront',
    glow: 'shadow-[0_0_16px_rgba(217,255,63,0.35)]',
  },
};

export function RankBadge({
  rankId,
  points,
  size = 'sm',
  showPoints = false,
  className = '',
}: RankBadgeProps) {
  const rank =
    typeof points === 'number'
      ? getRankForPoints(points)
      : (RANK_TIERS.find((r) => r.id === rankId) ?? RANK_TIERS[0]);
  const Icon = RANK_ICON[rank.id];
  const style = RANK_STYLES[rank.id];

  const sizeClass =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[10px] gap-1'
      : size === 'lg'
        ? 'px-3.5 py-1.5 text-sm gap-2'
        : size === 'md'
          ? 'px-2.5 py-1 text-xs gap-1.5'
          : 'px-2 py-0.5 text-[11px] gap-1';

  const iconSize =
    size === 'xs' ? 'w-3 h-3' : size === 'lg' ? 'w-4.5 h-4.5' : size === 'md' ? 'w-3.5 h-3.5' : 'w-3 h-3';

  return (
    <span
      className={`inline-flex items-center rounded-full border font-bold tracking-wide whitespace-nowrap ${style.bg} ${style.border} ${style.text} ${style.glow} ${sizeClass} ${className}`}
      title={`${rank.name} (${rank.minPoints}${rank.maxPoints !== null ? `–${rank.maxPoints}` : '+'} pts)`}
    >
      <Icon className={`${iconSize} shrink-0`} />
      <span>{rank.name}</span>
      {showPoints && typeof points === 'number' && (
        <span className="font-mono opacity-85 tabular-nums">· {points} pts</span>
      )}
    </span>
  );
}
