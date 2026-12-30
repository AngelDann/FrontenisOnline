import { AVATAR_OPTIONS, KIT_COLORS, type PlayerProfile } from '@frontenis/shared';
import { X } from 'lucide-react';
import { useState } from 'react';
import { soundEngine } from '../lib/soundEngine';

interface ProfileSetupModalProps {
  profile: PlayerProfile;
  onSave: (next: PlayerProfile) => void;
  onClose: () => void;
}

export function ProfileSetupModal({ profile, onSave, onClose }: ProfileSetupModalProps) {
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatarId, setAvatarId] = useState(profile.avatarId);
  const [kitColor, setKitColor] = useState(profile.kitColor);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl hud-glass p-6 shadow-hud animate-pop-in"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Cuenta Temporal</h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Solo para esta sesión · sin historial ni registro
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="block mb-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Apodo en cancha
          </span>
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={18}
            placeholder="Ej. PelotariPro"
            className="mt-1.5 w-full rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
          />
        </label>

        <div className="mb-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Avatar
          </span>
          <div className="grid grid-cols-6 gap-2 mt-2">
            {AVATAR_OPTIONS.map((av) => (
              <button
                key={av.id}
                type="button"
                onClick={() => setAvatarId(av.id)}
                className={`h-12 rounded-xl font-display font-bold text-sm transition flex items-center justify-center border-2 ${
                  avatarId === av.id
                    ? 'scale-105 border-limefront'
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

        <div className="mb-6">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Uniforme 3D
          </span>
          <div className="grid grid-cols-2 gap-2 mt-2">
            {KIT_COLORS.map((kit) => (
              <button
                key={kit.id}
                type="button"
                onClick={() => setKitColor(kit.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left text-xs font-medium transition ${
                  kitColor === kit.id
                    ? 'border-limefront bg-white/12 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="flex w-5 h-5 rounded-full overflow-hidden border border-white/20 shrink-0">
                  <span className="w-1/2 h-full" style={{ backgroundColor: kit.primary }} />
                  <span className="w-1/2 h-full" style={{ backgroundColor: kit.secondary }} />
                </span>
                {kit.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-3 rounded-xl bg-limefront text-slate-950 font-display font-bold text-sm hover:brightness-110 transition"
        >
          Guardar identidad temporal
        </button>
      </form>
    </div>
  );
}
