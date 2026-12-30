import { AVATAR_OPTIONS } from '@frontenis/shared';

interface AvatarBadgeProps {
  avatarId: number;
  size?: 'sm' | 'md' | 'lg';
  ringColor?: string;
}

export function AvatarBadge({ avatarId, size = 'md', ringColor = '#d9ff3f' }: AvatarBadgeProps) {
  const av = AVATAR_OPTIONS[Math.abs(avatarId) % AVATAR_OPTIONS.length];
  const dims =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-14 h-14 text-lg' : 'w-10 h-10 text-sm';

  return (
    <div
      className={`${dims} rounded-full flex items-center justify-center font-display font-bold shrink-0 shadow-md`}
      style={{
        backgroundColor: av.bg,
        color: av.color,
        border: `2px solid ${ringColor}`,
      }}
      title={av.name}
    >
      {av.initials}
    </div>
  );
}
