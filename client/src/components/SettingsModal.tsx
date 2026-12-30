import { Eye, Gamepad2, Keyboard, Mouse, Music, Video, Volume2, VolumeX, X } from 'lucide-react';
import { gamepadManager, type GamepadInfo } from '../game/GamepadManager';
import type { GameSettings } from '../lib/storage';
import { soundEngine } from '../lib/soundEngine';

interface SettingsModalProps {
  settings: GameSettings;
  gamepadInfo: GamepadInfo;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, gamepadInfo, onChange, onClose }: SettingsModalProps) {
  const update = (patch: Partial<GameSettings>) => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    onChange({ ...settings, ...patch });
  };

  const handleTestSfx = () => {
    soundEngine.unlock();
    soundEngine.play({ kind: 'hit_rasante', intensity: 0.9 });
    window.setTimeout(() => soundEngine.play({ kind: 'wall_frontis', intensity: 0.85 }), 160);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl hud-glass p-6 shadow-hud animate-pop-in">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Controles y Audio</h2>
            <p className="text-xs text-slate-300">Cambia el esquema o mezcla música y efectos</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Esquema de controles para PC
            </span>
            <div className="grid grid-cols-1 gap-2.5 mt-2">
              <button
                type="button"
                onClick={() => update({ controlScheme: 'mouse-keyboard' })}
                className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  settings.controlScheme === 'mouse-keyboard'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Mouse className="w-5 h-5 shrink-0 mt-0.5 text-limefront" />
                <div>
                  <div className="font-bold text-sm">Teclado + Mouse</div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    WASD/Flechas moverte · Shift (Correr con estamina) · Espacio (Efecto +) · Mouse apunta Frontis o Pared Izq · Mantén Clic Izq (Revés) o Clic Der (Derecha) para enfocar y cargar fuerza · Q/E/F/R/C + Rueda cámara 360°
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => update({ controlScheme: 'keyboard-only' })}
                className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  settings.controlScheme === 'keyboard-only'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Keyboard className="w-5 h-5 shrink-0 mt-0.5 text-cyan-300" />
                <div>
                  <div className="font-bold text-sm">Solo Teclado (estilo arcade)</div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    WASD/Flechas moverte · Shift (Correr con estamina) · J / 1 / Z (Revés) · K / 2 / X (Derecha) · U / 3 (Globo) · Espacio / L (Efecto +) · Mantén para cargar fuerza
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => update({ controlScheme: 'gamepad' })}
                className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                  settings.controlScheme === 'gamepad'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Gamepad2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-300" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">Mando / Gamepad (Xbox · PlayStation · PC)</span>
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    Stick Izq/D-Pad moverte · LB/L1 (Correr con estamina) · RB/R1 (Efecto +) · Stick Der mira/360° · Mantén LT/L2 (Revés) o RT/R2 (Derecha) para enfocar y cargar fuerza · B/Y (Globo) · L3 (Atrás) · R3 (Centrar)
                  </div>
                  <div
                    className={`inline-flex items-center gap-1.5 mt-2 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      gamepadInfo.connected
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                        : 'bg-white/5 text-slate-400 border border-white/10'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        gamepadInfo.connected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                      }`}
                    />
                    {gamepadInfo.connected
                      ? `Conectado: ${gamepadInfo.name ?? 'Mando estándar'}`
                      : 'Conecta un mando y pulsa un botón'}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {settings.controlScheme === 'gamepad' && (
            <div className="rounded-xl bg-slate-900/60 border border-white/10 p-3.5 space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                  <span className="font-semibold uppercase tracking-wider">Zona muerta del stick</span>
                  <span className="font-mono text-white">{Math.round(settings.gamepadDeadzone * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.4}
                  step={0.01}
                  value={settings.gamepadDeadzone}
                  onChange={(e) =>
                    onChange({ ...settings, gamepadDeadzone: Number(e.target.value) })
                  }
                  className="w-full accent-[#d9ff3f]"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <span className="text-xs font-semibold text-white">Vibración del mando</span>
                <div className="flex items-center gap-2">
                  {gamepadInfo.connected && (
                    <button
                      type="button"
                      onClick={() => gamepadManager.rumble(0.7, 160, true)}
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-slate-200 transition"
                    >
                      Probar vibración
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => update({ gamepadVibration: !settings.gamepadVibration })}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      settings.gamepadVibration
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {settings.gamepadVibration ? 'Activa' : 'Apagada'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Vista de cámara */}
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Vista de cámara (tecla V en partido)
            </span>
            <div className="grid grid-cols-2 gap-2.5 mt-2">
              <button
                type="button"
                onClick={() => update({ cameraMode: 'third-person' })}
                className={`p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                  settings.cameraMode === 'third-person'
                    ? 'border-limefront bg-limefront/15 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Video className="w-4 h-4 shrink-0 mt-0.5 text-limefront" />
                <div>
                  <div className="font-bold text-xs">Tercera persona (3P)</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">Órbita libre 360° (Q/E/F/Rueda)</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => update({ cameraMode: 'first-person' })}
                className={`p-3 rounded-xl border text-left transition flex items-start gap-2.5 ${
                  settings.cameraMode === 'first-person'
                    ? 'border-cyan-400 bg-cyan-500/20 text-white'
                    : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                }`}
              >
                <Eye className="w-4 h-4 shrink-0 mt-0.5 text-cyan-300" />
                <div>
                  <div className="font-bold text-xs">Primera persona (1P)</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">Ojos 1.53 m · Libre 360° (F/Q/E/R/C)</div>
                </div>
              </button>
            </div>
          </div>

          {settings.controlScheme === 'mouse-keyboard' && (
            <div>
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                <span className="font-semibold uppercase tracking-wider">Sensibilidad mira</span>
                <span className="font-mono text-white">{settings.mouseSensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.1}
                value={settings.mouseSensitivity}
                onChange={(e) => update({ mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-[#d9ff3f]"
              />
            </div>
          )}

          {/* Sección de Audio: Música + SFX */}
          <div className="rounded-xl bg-slate-900/60 border border-white/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Music className="w-4 h-4 text-limefront" />
                Música adaptativa por puntaje (7 pistas)
              </div>
              <button
                type="button"
                onClick={() => update({ musicEnabled: !settings.musicEnabled })}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  settings.musicEnabled
                    ? 'bg-limefront text-slate-950'
                    : 'bg-slate-700 text-slate-300'
                }`}
              >
                {settings.musicEnabled ? 'Activa' : 'Apagada'}
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                <span>Volumen música</span>
                <span className="font-mono text-white">{Math.round(settings.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                disabled={!settings.musicEnabled || settings.muted}
                onChange={(e) =>
                  onChange({ ...settings, musicVolume: Number(e.target.value) })
                }
                className="w-full accent-[#d9ff3f] disabled:opacity-40"
              />
            </div>

            <div className="pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                <span className="flex items-center gap-1.5 text-white font-semibold text-xs">
                  <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
                  Volumen efectos (SFX)
                </span>
                <span className="font-mono text-white">{Math.round(settings.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                disabled={settings.muted}
                onChange={(e) =>
                  onChange({ ...settings, sfxVolume: Number(e.target.value) })
                }
                className="w-full accent-cyan-400 disabled:opacity-40"
              />
              <button
                type="button"
                onClick={handleTestSfx}
                disabled={settings.muted}
                className="mt-2 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 text-[11px] font-semibold text-slate-100 transition"
              >
                Probar sonido de golpe
              </button>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-medium text-white">
                {settings.muted ? (
                  <VolumeX className="w-4 h-4 text-rose-300" />
                ) : (
                  <Volume2 className="w-4 h-4 text-slate-300" />
                )}
                Silenciar todo
              </span>
              <button
                type="button"
                onClick={() => update({ muted: !settings.muted })}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  settings.muted
                    ? 'bg-rose-500/80 text-white'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {settings.muted ? 'Silenciado' : 'Activo'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900/60 border border-white/10">
            <span className="text-sm font-medium text-white">Mostrar guía de teclas en partido</span>
            <button
              type="button"
              onClick={() => update({ showControlsHint: !settings.showControlsHint })}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                settings.showControlsHint
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-slate-700 text-slate-300'
              }`}
            >
              {settings.showControlsHint ? 'Sí' : 'Ocultar'}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition"
        >
          Listo
        </button>
      </div>
    </div>
  );
}
