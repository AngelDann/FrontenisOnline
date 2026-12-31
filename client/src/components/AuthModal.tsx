import type { AuthUser, PersistedUserState, PlayerProfile } from '@frontenis/shared';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  checkUsernameAvailability,
  loginAccount,
  registerAccount,
} from '../lib/auth';
import { soundEngine } from '../lib/soundEngine';

export type AuthModalMode = 'login' | 'register';

interface AuthModalProps {
  initialMode?: AuthModalMode;
  currentProfile: PlayerProfile;
  serverOnline: boolean;
  onSuccess: (token: string, user: AuthUser, userState?: PersistedUserState | null) => void;
  onContinueAsGuest: () => void;
  onClose: () => void;
}

type UsernameStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available' }
  | { state: 'unavailable'; reason: string };

const USERNAME_REGEX = /^[a-zA-Z0-9_-]+$/;

export function AuthModal({
  initialMode = 'login',
  currentProfile,
  serverOnline,
  onSuccess,
  onContinueAsGuest,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>({ state: 'idle' });

  const switchMode = (next: AuthModalMode) => {
    soundEngine.playUiClick();
    setMode(next);
    setError(null);
    setUsernameStatus({ state: 'idle' });
  };

  // Verificación en vivo de disponibilidad al crear cuenta
  useEffect(() => {
    if (mode !== 'register') {
      setUsernameStatus({ state: 'idle' });
      return;
    }

    const trimmed = username.trim();
    if (!trimmed) {
      setUsernameStatus({ state: 'idle' });
      return;
    }
    if (trimmed.length < 3) {
      setUsernameStatus({ state: 'unavailable', reason: 'Mínimo 3 caracteres.' });
      return;
    }
    if (!USERNAME_REGEX.test(trimmed)) {
      setUsernameStatus({
        state: 'unavailable',
        reason: 'Solo letras, números, - o _ (sin espacios).',
      });
      return;
    }

    const controller = new AbortController();
    setUsernameStatus({ state: 'checking' });

    const timer = window.setTimeout(async () => {
      const res = await checkUsernameAvailability(trimmed, controller.signal);
      if (controller.signal.aborted) return;
      if (res.available) {
        setUsernameStatus({ state: 'available' });
      } else {
        setUsernameStatus({
          state: 'unavailable',
          reason: res.reason || 'Ese usuario no está disponible.',
        });
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mode, username]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('Completa tu nombre de usuario y contraseña.');
      return;
    }

    if (mode === 'register') {
      if (trimmedUser.length < 3) {
        setError('El usuario debe tener al menos 3 caracteres.');
        return;
      }
      if (!USERNAME_REGEX.test(trimmedUser)) {
        setError('Usa solo letras, números, guion (-) o guion bajo (_), sin espacios.');
        return;
      }
      if (password.length < 4) {
        setError('La contraseña debe tener al menos 4 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
    }

    soundEngine.playUiClick();
    setSubmitting(true);

    try {
      const res =
        mode === 'register'
          ? await registerAccount(trimmedUser, password, {
              avatarId: currentProfile.avatarId,
              kitColor: currentProfile.kitColor,
              characterId: currentProfile.characterId,
              racketId: currentProfile.racketId,
            })
          : await loginAccount(trimmedUser, password);

      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSuccess(res.token, res.user, res.userState);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 safe-area-inset"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm max-h-[92dvh] overflow-y-auto scroll-thin rounded-2xl hud-glass p-4 sm:p-5 shadow-hud animate-pop-in"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-limefront/15 border border-limefront/40 text-limefront flex items-center justify-center">
              {mode === 'login' ? (
                <LogIn className="w-4 h-4" />
              ) : (
                <UserPlus className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white uppercase tracking-tight leading-none">
                {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {mode === 'login'
                  ? 'Recupera tu nombre y equipamiento'
                  : 'Sin correo ni verificación'}
              </p>
            </div>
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

        {/* Selector de modo */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/85 border border-white/10 mb-4">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              mode === 'login'
                ? 'bg-limefront text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            Entrar
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              mode === 'register'
                ? 'bg-limefront text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Crear cuenta
          </button>
        </div>

        {!serverOnline && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              El servidor parece desconectado. Puedes jugar como invitado sin problema.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <User className="w-3 h-3" />
              Nombre de usuario
            </span>
            <input
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError(null);
              }}
              maxLength={18}
              autoComplete="username"
              placeholder="Ej. PelotariPro"
              className="mt-1.5 w-full rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2.5 text-sm font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
            />
            {mode === 'register' && usernameStatus.state !== 'idle' && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold">
                {usernameStatus.state === 'checking' && (
                  <>
                    <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" />
                    <span className="text-slate-400">Revisando disponibilidad...</span>
                  </>
                )}
                {usernameStatus.state === 'available' && (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Usuario disponible</span>
                  </>
                )}
                {usernameStatus.state === 'unavailable' && (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                    <span className="text-rose-300">{usernameStatus.reason}</span>
                  </>
                )}
              </div>
            )}
          </label>

          <label className="block">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              Contraseña
            </span>
            <div className="relative mt-1.5">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                maxLength={72}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? 'Mínimo 4 caracteres' : '••••••••'}
                className="w-full rounded-xl bg-slate-900/90 border border-white/15 pl-3.5 pr-10 py-2.5 text-sm font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 transition"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {mode === 'register' && (
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Lock className="w-3 h-3" />
                Confirmar contraseña
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                maxLength={72}
                autoComplete="new-password"
                placeholder="Repite tu contraseña"
                className="mt-1.5 w-full rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2.5 text-sm font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
              />
            </label>
          )}

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={
              submitting ||
              (mode === 'register' && usernameStatus.state === 'unavailable')
            }
            className="w-full py-2.5 rounded-xl bg-limefront text-slate-950 font-display font-extrabold text-sm uppercase tracking-wide flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : mode === 'login' ? (
              <LogIn className="w-4 h-4 stroke-[2.5]" />
            ) : (
              <UserPlus className="w-4 h-4 stroke-[2.5]" />
            )}
            {submitting
              ? 'Procesando...'
              : mode === 'login'
                ? 'Iniciar sesión'
                : 'Crear cuenta'}
          </button>
        </form>

        <div className="mt-4 pt-3.5 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onContinueAsGuest();
            }}
            className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <User className="w-3.5 h-3.5 text-slate-400" />
            Continuar como invitado
          </button>
        </div>
      </div>
    </div>
  );
}
