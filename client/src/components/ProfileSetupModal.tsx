import {
  AVATAR_OPTIONS,
  KIT_COLORS,
  getCharacterDef,
  getRacketDef,
  type PlayerProfile,
} from '@frontenis/shared';
import { Check, ChevronRight, Shirt, Sparkles, User, X } from 'lucide-react';
import { useState } from 'react';
import { getCourtThemeInfo } from '../lib/courtThemes';
import { soundEngine } from '../lib/soundEngine';
import type { CourtTheme } from '../lib/storage';
import { AvatarBadge } from './AvatarBadge';
import type { LoadoutTab } from './LoadoutScreen';

interface ProfileSetupModalProps {
  profile: PlayerProfile;
  courtTheme: CourtTheme;
  onOpenLoadout: (tab?: LoadoutTab) => void;
  onSave: (next: PlayerProfile) => void;
  onClose: () => void;
}

export function ProfileSetupModal({
  profile,
  courtTheme,
  onOpenLoadout,
  onSave,
  onClose,
}: ProfileSetupModalProps) {
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatarId, setAvatarId] = useState(profile.avatarId);
  const [kitColor, setKitColor] = useState(profile.kitColor);

  const selectedChar = getCharacterDef(profile.characterId);
  const selectedRacket = getRacketDef(profile.racketId);
  const selectedCourt = getCourtThemeInfo(courtTheme);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playUiClick();
    onSave({
      ...profile,
      nickname: nickname.trim().slice(0, 18) || profile.nickname,
      avatarId,
      kitColor,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <AvatarBadge avatarId={avatarId} size="md" />
            <h2 className="font-display text-lg font-bold text-white uppercase tracking-tight">
              Perfil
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

        {/* Acceso directo a la vista dedicada de Equipamiento */}
        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            onOpenLoadout('character');
          }}
          className="w-full mb-4 p-3 rounded-xl bg-slate-900/75 hover:bg-slate-900 border border-limefront/35 hover:border-limefront/70 flex items-center justify-between gap-2 text-left transition"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-limefront flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              Equipamiento 3D
            </div>
            <div className="text-xs font-bold text-white mt-1 flex items-center gap-1.5 truncate">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: selectedChar.accentColor }}
              />
              <span>{selectedChar.name}</span>
              <span className="text-slate-500">·</span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: selectedRacket.visual.accentCss }}
              />
              <span>{selectedRacket.name}</span>
              <span className="text-slate-500">·</span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: selectedCourt.accent }}
              />
              <span className="truncate">{selectedCourt.label}</span>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-limefront shrink-0" />
        </button>

        <label className="block mb-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <User className="w-3 h-3" />
            Nombre
          </span>
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={18}
            placeholder="Pelotari"
            className="mt-1.5 w-full rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2 text-sm font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
          />
        </label>

        <div className="mb-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Emblema
          </span>
          <div className="grid grid-cols-6 gap-2 mt-1.5">
            {AVATAR_OPTIONS.map((av) => (
              <button
                key={av.id}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setAvatarId(av.id);
                }}
                className={`h-11 rounded-xl font-display font-bold text-xs transition flex items-center justify-center border-2 ${
                  avatarId === av.id
                    ? 'scale-105 border-limefront shadow-md'
                    : 'border-white/10 hover:border-white/30'
                }`}
                style={{ backgroundColor: av.bg, color: av.color }}
                title={av.name}
              >
                {av.initials}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Shirt className="w-3 h-3" />
            Uniforme
          </span>
          <div className="grid grid-cols-6 gap-2 mt-1.5">
            {KIT_COLORS.map((kit) => (
              <button
                key={kit.id}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setKitColor(kit.id);
                }}
                title={kit.label}
                aria-label={kit.label}
                className={`relative h-10 rounded-xl border-2 flex items-center justify-center overflow-hidden transition ${
                  kitColor === kit.id
                    ? 'scale-105 border-limefront shadow-md'
                    : 'border-white/15 hover:border-white/40'
                }`}
              >
                <span className="w-1/2 h-full" style={{ backgroundColor: kit.primary }} />
                <span className="w-1/2 h-full" style={{ backgroundColor: kit.secondary }} />
                {kitColor === kit.id && (
                  <span className="absolute inset-0 flex items-center justify-center bg-slate-950/35">
                    <Check className="w-4 h-4 text-limefront stroke-[3]" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide flex items-center justify-center gap-2 hover:brightness-110 transition"
        >
          <Check className="w-4 h-4 stroke-[2.8]" />
          Guardar
        </button>
      </form>
    </div>
  );
}
