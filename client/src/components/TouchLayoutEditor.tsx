import {
  ArrowDownUp,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Move,
  RotateCcw,
  Shield,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { soundEngine } from '../lib/soundEngine';
import {
  DEFAULT_ITEMS_BY_FORM,
  TOUCH_CONTROL_IDS,
  TOUCH_CONTROL_LABELS,
  TOUCH_FORM_FACTOR_LABELS,
  applyPresetToFormFactor,
  cloneTouchLayout,
  getTouchItemsForForm,
  type TouchControlId,
  type TouchLayoutConfig,
  type TouchLayoutPresetId,
} from '../lib/touchLayout';
import { resolveTouchItemStyle, useTouchViewport } from './TouchControls';

interface TouchLayoutEditorProps {
  layout: TouchLayoutConfig;
  onSave: (next: TouchLayoutConfig) => void;
  onClose: () => void;
}

function clampPct(val: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, val)) * 2) / 2;
}

function renderControlPreview(id: TouchControlId) {
  switch (id) {
    case 'joystick':
      return (
        <div className="relative w-[118px] h-[118px] rounded-full border bg-slate-950/45 border-white/30 backdrop-blur-md flex items-center justify-center pointer-events-none">
          <div className="absolute inset-2.5 rounded-full border border-dashed border-white/20" />
          <span className="absolute top-2 w-1.5 h-1.5 rounded-full bg-white/40" />
          <span className="absolute bottom-2 w-1.5 h-1.5 rounded-full bg-white/40" />
          <span className="absolute left-2 w-1.5 h-1.5 rounded-full bg-white/40" />
          <span className="absolute right-2 w-1.5 h-1.5 rounded-full bg-white/40" />
          <div className="w-11 h-11 rounded-full border-2 bg-white/25 border-white/65" />
        </div>
      );
    case 'sprint':
      return (
        <div className="h-9 px-3 rounded-full border bg-slate-950/60 text-cyan-200 border-cyan-400/55 backdrop-blur-md flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider pointer-events-none">
          <Zap className="w-3.5 h-3.5" />
          <span>Sprint</span>
        </div>
      );
    case 'forehand':
      return (
        <div className="w-[68px] h-[68px] rounded-full border-2 bg-slate-950/70 text-limefront border-limefront backdrop-blur-md flex flex-col items-center justify-center pointer-events-none">
          <ChevronRight className="w-7 h-7 stroke-[3] -mb-0.5" />
          <span className="text-[9px] font-black uppercase tracking-tight leading-none">Der</span>
        </div>
      );
    case 'backhand':
      return (
        <div className="w-[60px] h-[60px] rounded-full border-2 bg-slate-950/70 text-cyan-300 border-cyan-400 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none">
          <ChevronLeft className="w-6 h-6 stroke-[3] -mb-0.5" />
          <span className="text-[8.5px] font-black uppercase tracking-tight leading-none">Revés</span>
        </div>
      );
    case 'lob':
      return (
        <div className="w-[50px] h-[50px] rounded-full border bg-slate-950/65 text-white border-white/55 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none">
          <ArrowUp className="w-4 h-4 stroke-[2.8]" />
          <span className="text-[8px] font-black uppercase leading-none mt-0.5">Globo</span>
        </div>
      );
    case 'jump':
      return (
        <div className="w-[52px] h-[52px] rounded-full border-2 bg-slate-950/70 text-amber-300 border-amber-300/90 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none">
          <ArrowUp className="w-4 h-4 stroke-[2.8]" />
          <span className="text-[8px] font-extrabold uppercase leading-none mt-0.5">Saltar</span>
        </div>
      );
    case 'dive':
      return (
        <div className="w-[50px] h-[50px] rounded-full border-2 bg-slate-950/70 text-rose-300 border-rose-400/90 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none">
          <Shield className="w-4 h-4" />
          <span className="text-[8px] font-extrabold uppercase leading-none mt-0.5">Salvar</span>
        </div>
      );
    case 'effect':
      return (
        <div className="w-[48px] h-[48px] rounded-full border bg-slate-950/60 text-cyan-200 border-cyan-400/55 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none">
          <Sparkles className="w-4 h-4" />
          <span className="text-[7.5px] font-extrabold uppercase leading-none mt-0.5">Efecto</span>
        </div>
      );
    case 'lookBack':
      return (
        <div className="w-[44px] h-[44px] rounded-full border bg-slate-950/60 text-amber-200 border-amber-400/55 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none">
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="text-[7.5px] font-extrabold leading-none mt-0.5">180°</span>
        </div>
      );
  }
}

export function TouchLayoutEditor({ layout, onSave, onClose }: TouchLayoutEditorProps) {
  const { formFactor, vpScale } = useTouchViewport();
  const [draft, setDraft] = useState<TouchLayoutConfig>(() => cloneTouchLayout(layout));
  const [selectedId, setSelectedId] = useState<TouchControlId>('forehand');
  const [editScope, setEditScope] = useState<'item' | 'global'>('item');
  const [toolbarPos, setToolbarPos] = useState<'top' | 'bottom'>('top');
  const [draggingId, setDraggingId] = useState<TouchControlId | null>(null);

  const dragStateRef = useRef<{
    id: TouchControlId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const activeItems = getTouchItemsForForm(draft, formFactor);
  const selectedItem = activeItems[selectedId];
  const hiddenCount = TOUCH_CONTROL_IDS.filter((id) => activeItems[id].hidden).length;

  const updateCurrentItem = (
    id: TouchControlId,
    patch: Partial<{ x: number; y: number; scale: number; opacity: number; hidden: boolean }>,
  ) => {
    setDraft((prev) => {
      const curProfile = prev.profiles[formFactor];
      const nextProfile = {
        ...curProfile,
        [id]: { ...curProfile[id], ...patch },
      };
      return {
        ...prev,
        profiles: {
          ...prev.profiles,
          [formFactor]: nextProfile,
        },
        items: formFactor === 'phone-landscape' ? nextProfile : prev.items,
      };
    });
  };

  const toggleItemHidden = (id: TouchControlId) => {
    soundEngine.playUiClick();
    const cur = getTouchItemsForForm(draft, formFactor)[id];
    updateCurrentItem(id, { hidden: !cur.hidden });
  };

  const showAllItems = () => {
    soundEngine.playUiClick();
    setDraft((prev) => {
      const curProfile = prev.profiles[formFactor];
      const nextProfile = { ...curProfile };
      for (const id of TOUCH_CONTROL_IDS) {
        nextProfile[id] = { ...curProfile[id], hidden: false };
      }
      return {
        ...prev,
        profiles: {
          ...prev.profiles,
          [formFactor]: nextProfile,
        },
        items: formFactor === 'phone-landscape' ? nextProfile : prev.items,
      };
    });
  };

  const handleControlPointerDown = (
    id: TouchControlId,
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedId(id);
    setDraggingId(id);

    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const item = getTouchItemsForForm(draft, formFactor)[id];
    const centerX = (item.x / 100) * vw;
    const centerY = (item.y / 100) * vh;

    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - centerX,
      offsetY: e.clientY - centerY,
    };
  };

  const handleControlPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const nextX = clampPct(((e.clientX - drag.offsetX) / vw) * 100, 6, 94);
    const nextY = clampPct(((e.clientY - drag.offsetY) / vh) * 100, 14, 93);

    updateCurrentItem(drag.id, { x: nextX, y: nextY });
  };

  const handleControlPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragStateRef.current = null;
    setDraggingId(null);
  };

  const applyPreset = (preset: TouchLayoutPresetId) => {
    soundEngine.playUiClick();
    setDraft((prev) => applyPresetToFormFactor(prev, formFactor, preset));
  };

  const resetSelectedItem = () => {
    soundEngine.playUiClick();
    updateCurrentItem(selectedId, { ...DEFAULT_ITEMS_BY_FORM[formFactor][selectedId] });
  };

  const handleSave = () => {
    soundEngine.playUiClick();
    onSave(draft);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/40 backdrop-blur-[2px] touch-none select-none overflow-hidden">
      {/* Cuadrícula guía de alineación */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
        <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
        <div className="absolute inset-y-0 left-1/4 w-px border-l border-dashed border-white/10" />
        <div className="absolute inset-y-0 left-3/4 w-px border-l border-dashed border-white/10" />
        <div className="absolute inset-3 sm:inset-4 rounded-2xl border border-dashed border-white/15" />
      </div>

      {/* PANEL DE CONTROL FLOTANTE (movible arriba/abajo para pantallas bajas, centrado sin conflicto con transform) */}
      <div
        className={`fixed inset-x-0 z-30 flex justify-center px-2.5 sm:px-4 pointer-events-none ${
          toolbarPos === 'top' ? 'top-2 sm:top-3' : 'bottom-2 sm:bottom-3'
        }`}
      >
        <div className="pointer-events-auto w-full max-w-xl rounded-2xl hud-glass border border-white/20 p-2.5 sm:p-3 shadow-hud animate-pop-in">
        {/* Fila 1: Título + Formato activo + Presets + Mover barra + Guardar/Cerrar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-white/10">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-limefront/20 text-limefront flex items-center justify-center shrink-0">
              <Move className="w-3.5 h-3.5" />
            </div>
            <span className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white leading-none">
              Editor
            </span>
            <span className="px-1.5 py-0.5 rounded-md bg-cyan-400/20 border border-cyan-400/40 text-cyan-200 text-[9px] font-extrabold uppercase tracking-wider leading-none">
              {TOUCH_FORM_FACTOR_LABELS[formFactor]}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'default', label: 'Diestro' },
                { id: 'lefty', label: 'Zurdo' },
                { id: 'compact', label: 'Compacto' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="px-2 py-1 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-[10px] font-bold text-slate-200 hover:text-white transition"
              >
                {p.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setToolbarPos((p) => (p === 'top' ? 'bottom' : 'top'));
              }}
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition"
              title={toolbarPos === 'top' ? 'Mover barra abajo' : 'Mover barra arriba'}
              aria-label="Cambiar posición de la barra"
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition"
              title="Cancelar"
              aria-label="Cancelar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-7 px-2.5 rounded-lg bg-limefront hover:brightness-110 text-slate-950 font-display font-extrabold text-[11px] uppercase tracking-wide flex items-center gap-1 transition"
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              <span>Guardar</span>
            </button>
          </div>
        </div>

        {/* Fila 2: Ámbito (Botón vs Global) + Sliders compactos */}
        <div className="pt-2 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-950/75 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setEditScope('item');
                }}
                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition ${
                  editScope === 'item'
                    ? 'bg-limefront text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {TOUCH_CONTROL_LABELS[selectedId]}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setEditScope('global');
                }}
                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition ${
                  editScope === 'global'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Global
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-300">
              {editScope === 'item' && (
                <>
                  <button
                    type="button"
                    onClick={() => toggleItemHidden(selectedId)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-sans font-bold transition ${
                      selectedItem.hidden
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
                        : 'bg-white/8 hover:bg-white/15 border-white/10 text-slate-200'
                    }`}
                    title={selectedItem.hidden ? 'Mostrar botón en el HUD' : 'Ocultar botón del HUD'}
                  >
                    {selectedItem.hidden ? (
                      <Eye className="w-3 h-3" />
                    ) : (
                      <EyeOff className="w-3 h-3" />
                    )}
                    <span>{selectedItem.hidden ? 'Mostrar' : 'Ocultar'}</span>
                  </button>
                  <span>
                    {Math.round(selectedItem.x)}%, {Math.round(selectedItem.y)}%
                  </span>
                </>
              )}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={showAllItems}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-400/45 text-[10px] font-sans font-bold text-cyan-200 transition"
                  title="Volver a mostrar todos los botones ocultos"
                >
                  <Eye className="w-3 h-3" />
                  <span>Mostrar ({hiddenCount})</span>
                </button>
              )}
              <button
                type="button"
                onClick={editScope === 'item' ? resetSelectedItem : () => applyPreset('default')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/8 hover:bg-white/15 border border-white/10 text-[10px] font-sans font-bold text-slate-200 transition"
                title={editScope === 'item' ? 'Restablecer este botón' : 'Restablecer formato'}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {/* Slider Tamaño */}
            <div className="flex items-center gap-1.5">
              <Maximize2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              {editScope === 'item' ? (
                <>
                  <input
                    type="range"
                    min={0.65}
                    max={1.5}
                    step={0.05}
                    value={selectedItem.scale}
                    onChange={(e) =>
                      updateCurrentItem(selectedId, { scale: Number(e.target.value) })
                    }
                    className="flex-1 min-w-0 accent-cyan-400"
                    aria-label="Tamaño del botón seleccionado"
                  />
                  <span className="w-8 text-right font-mono text-[10px] font-bold text-white tabular-nums">
                    {Math.round(selectedItem.scale * 100)}%
                  </span>
                </>
              ) : (
                <>
                  <input
                    type="range"
                    min={0.7}
                    max={1.4}
                    step={0.05}
                    value={draft.globalScale}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, globalScale: Number(e.target.value) }))
                    }
                    className="flex-1 min-w-0 accent-cyan-400"
                    aria-label="Tamaño global de botones"
                  />
                  <span className="w-8 text-right font-mono text-[10px] font-bold text-white tabular-nums">
                    {Math.round(draft.globalScale * 100)}%
                  </span>
                </>
              )}
            </div>

            {/* Slider Opacidad */}
            <div className="flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-limefront shrink-0" />
              {editScope === 'item' ? (
                <>
                  <input
                    type="range"
                    min={0.25}
                    max={1.0}
                    step={0.05}
                    value={selectedItem.opacity}
                    onChange={(e) =>
                      updateCurrentItem(selectedId, { opacity: Number(e.target.value) })
                    }
                    className="flex-1 min-w-0 accent-[#d9ff3f]"
                    aria-label="Opacidad del botón seleccionado"
                  />
                  <span className="w-8 text-right font-mono text-[10px] font-bold text-white tabular-nums">
                    {Math.round(selectedItem.opacity * 100)}%
                  </span>
                </>
              ) : (
                <>
                  <input
                    type="range"
                    min={0.2}
                    max={1.0}
                    step={0.02}
                    value={draft.globalOpacity}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, globalOpacity: Number(e.target.value) }))
                    }
                    className="flex-1 min-w-0 accent-[#d9ff3f]"
                    aria-label="Opacidad global de botones"
                  />
                  <span className="w-8 text-right font-mono text-[10px] font-bold text-white tabular-nums">
                    {Math.round(draft.globalOpacity * 100)}%
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* CONTROLES ARRASTRABLES EN VIVO */}
      {TOUCH_CONTROL_IDS.map((id) => {
        const st = resolveTouchItemStyle(id, draft, formFactor, vpScale);
        const isSelected = selectedId === id;
        const isDragging = draggingId === id;

        return (
          <div
            key={id}
            onPointerDown={(e) => handleControlPointerDown(id, e)}
            onPointerMove={handleControlPointerMove}
            onPointerUp={handleControlPointerUp}
            onPointerCancel={handleControlPointerUp}
            style={{
              left: st.left,
              top: st.top,
              transform: st.transform,
            }}
            className={`absolute z-20 cursor-grab active:cursor-grabbing ${
              isDragging ? 'z-30' : ''
            }`}
            role="button"
            tabIndex={0}
            aria-label={`Mover ${TOUCH_CONTROL_LABELS[id]}`}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 3 : 1;
              const cur = activeItems[id];
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setSelectedId(id);
                updateCurrentItem(id, { x: clampPct(cur.x - step, 6, 94) });
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setSelectedId(id);
                updateCurrentItem(id, { x: clampPct(cur.x + step, 6, 94) });
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedId(id);
                updateCurrentItem(id, { y: clampPct(cur.y - step, 14, 93) });
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedId(id);
                updateCurrentItem(id, { y: clampPct(cur.y + step, 14, 93) });
              }
            }}
          >
            <div
              className={`relative rounded-full p-1 transition-shadow ${
                isSelected
                  ? 'ring-2 ring-limefront shadow-[0_0_24px_rgba(217,255,63,0.45)]'
                  : st.hidden
                    ? 'ring-1 ring-dashed ring-amber-400/50'
                    : 'ring-1 ring-white/20 hover:ring-white/50'
              }`}
            >
              <div style={{ opacity: st.hidden ? 0.25 : st.opacity }}>
                {renderControlPreview(id)}
              </div>
              {/* Botón rápido para ocultar / volver a mostrar cada control individual */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedId(id);
                  toggleItemHidden(id);
                }}
                className={`absolute -top-2 -right-2 z-30 w-6 h-6 rounded-full border flex items-center justify-center shadow-md transition ${
                  st.hidden
                    ? 'bg-amber-400 text-slate-950 border-white hover:brightness-110'
                    : 'bg-slate-950/90 text-slate-200 border-white/30 hover:bg-rose-500 hover:text-white hover:border-rose-300'
                }`}
                title={st.hidden ? `Mostrar ${TOUCH_CONTROL_LABELS[id]}` : `Ocultar ${TOUCH_CONTROL_LABELS[id]}`}
                aria-label={st.hidden ? `Mostrar ${TOUCH_CONTROL_LABELS[id]}` : `Ocultar ${TOUCH_CONTROL_LABELS[id]}`}
              >
                {st.hidden ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3 h-3" />
                )}
              </button>
              {isSelected && (
                <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded bg-limefront text-slate-950 font-mono text-[9px] font-extrabold shadow">
                  {TOUCH_CONTROL_LABELS[id]}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
