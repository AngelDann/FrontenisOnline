import type { ChatSenderRole, RoomChatMessage } from '@frontenis/shared';
import { Crown, Eye, MessageSquare, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../lib/soundEngine';

interface RoomChatProps {
  messages: RoomChatMessage[];
  localPlayerId: string;
  variant: 'embedded' | 'floating';
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  unreadCount?: number;
  bottomOffsetClass?: string;
  onSend: (text: string) => void;
}

const QUICK_PHRASES = ['¡Buen punto!', '¡Qué remate!', '¡Suerte!', '¡Vamos!', 'GG'];

function roleBadge(role: ChatSenderRole) {
  if (role === 'A') {
    return (
      <span className="px-1 py-0.5 rounded bg-limefront/20 text-limefront font-mono text-[9px] font-extrabold leading-none">
        A
      </span>
    );
  }
  if (role === 'B') {
    return (
      <span className="px-1 py-0.5 rounded bg-orange-400/20 text-orange-300 font-mono text-[9px] font-extrabold leading-none">
        B
      </span>
    );
  }
  if (role === 'spectator') {
    return (
      <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-cyan-400/20 text-cyan-200 text-[9px] font-bold leading-none">
        <Eye className="w-2.5 h-2.5" />
        Gradas
      </span>
    );
  }
  return null;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function RoomChat({
  messages,
  localPlayerId,
  variant,
  open = true,
  onOpenChange,
  unreadCount = 0,
  bottomOffsetClass = 'bottom-3 sm:bottom-4',
  onSend,
}: RoomChatProps) {
  const [draft, setDraft] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Auto-scroll al último mensaje
  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, open]);

  // Enfocar input automáticamente al abrir en modo flotante
  useEffect(() => {
    if (variant === 'floating' && open) {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [variant, open]);

  // Actualizar reloj ligero para desvanecer vistas previas cuando el chat flotante está cerrado
  useEffect(() => {
    if (variant !== 'floating' || open) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1200);
    return () => window.clearInterval(id);
  }, [variant, open, messages.length]);

  const submitMessage = (raw?: string) => {
    const text = (raw ?? draft).trim();
    if (!text) return;
    onSend(text);
    if (raw === undefined) setDraft('');
    soundEngine.playUiClick();
  };

  const renderMessageRow = (msg: RoomChatMessage) => {
    if (msg.role === 'system') {
      return (
        <div
          key={msg.id}
          className="text-[10px] text-slate-400 italic text-center py-0.5 px-1"
        >
          {msg.text}
        </div>
      );
    }

    const isMine = msg.senderId === localPlayerId;
    return (
      <div
        key={msg.id}
        className={`rounded-lg px-2 py-1 text-xs leading-snug break-words ${
          isMine ? 'bg-limefront/12 border border-limefront/20' : 'bg-white/5 border border-white/5'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 mb-0.5">
          <div className="flex items-center gap-1 min-w-0">
            {roleBadge(msg.role)}
            <span
              className={`font-bold text-[11px] truncate ${
                isMine ? 'text-limefront' : 'text-white'
              }`}
            >
              {msg.senderName}
            </span>
            {msg.isHost && <Crown className="w-2.5 h-2.5 text-amber-300 shrink-0" />}
          </div>
          <span className="font-mono text-[9px] text-slate-500 shrink-0">
            {formatTime(msg.timestamp)}
          </span>
        </div>
        <div className="text-slate-200 text-[11.5px]">{msg.text}</div>
      </div>
    );
  };

  if (variant === 'embedded') {
    return (
      <div className="rounded-xl bg-slate-900/65 border border-white/10 p-3 mb-4 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-display font-bold text-xs uppercase tracking-wider text-slate-300">
            <MessageSquare className="w-3.5 h-3.5 text-limefront" />
            <span>Chat de sala</span>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            {messages.length} {messages.length === 1 ? 'msg' : 'msgs'}
          </span>
        </div>

        <div
          ref={listRef}
          className="h-32 overflow-y-auto scroll-thin space-y-1.5 pr-1 rounded-lg bg-slate-950/50 p-2 border border-white/5"
        >
          {messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[11px] text-slate-500">
              Saluda a la sala o coordina los turnos aquí.
            </div>
          ) : (
            messages.map(renderMessageRow)
          )}
        </div>

        <div className="flex flex-wrap gap-1">
          {QUICK_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => submitMessage(phrase)}
              className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 hover:text-white transition"
            >
              {phrase}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMessage();
          }}
          className="flex gap-1.5"
        >
          <input
            ref={inputRef}
            type="text"
            value={draft}
            maxLength={220}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Escribe un mensaje..."
            className="flex-1 rounded-lg bg-slate-950/90 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="px-3 rounded-lg bg-limefront hover:brightness-110 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center justify-center transition"
            aria-label="Enviar mensaje"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    );
  }

  // Modo flotante en partido (para jugadores y espectadores)
  const recentPreview = !open
    ? messages.filter((m) => nowMs - m.timestamp < 6500).slice(-3)
    : [];

  return (
    <div
      className={`fixed left-2.5 sm:left-4 ${bottomOffsetClass} z-30 pointer-events-none flex flex-col items-start gap-1.5 max-w-[calc(100vw-1.5rem)]`}
    >
      {!open ? (
        <>
          {recentPreview.length > 0 && (
            <div className="w-64 sm:w-72 space-y-1">
              {recentPreview.map((msg) => (
                <div
                  key={msg.id}
                  className="px-2.5 py-1 rounded-lg bg-slate-950/75 border border-white/10 backdrop-blur-sm text-[11px] text-slate-100 shadow-sm truncate"
                >
                  {msg.role === 'system' ? (
                    <span className="italic text-slate-400">{msg.text}</span>
                  ) : (
                    <>
                      <span className="mr-1 align-middle">{roleBadge(msg.role)}</span>
                      <span className="font-bold text-white mr-1">{msg.senderName}:</span>
                      <span className="text-slate-200">{msg.text}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenChange?.(true);
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-white/15 hover:border-limefront/50 text-xs font-bold text-white backdrop-blur-md shadow-hud transition"
            title="Abrir chat de sala (T)"
          >
            <MessageSquare className="w-3.5 h-3.5 text-limefront" />
            <span>Chat</span>
            <span className="hidden sm:inline font-mono text-[10px] px-1 py-0.5 rounded bg-white/10 text-slate-300">
              T
            </span>
            {unreadCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-limefront text-slate-950 font-mono text-[10px] font-black flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </>
      ) : (
        <div className="pointer-events-auto w-72 sm:w-80 rounded-2xl bg-slate-950/88 border border-white/15 backdrop-blur-md shadow-hud p-2.5 flex flex-col gap-2 animate-pop-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-display font-bold text-xs uppercase tracking-wider text-white">
              <MessageSquare className="w-3.5 h-3.5 text-limefront" />
              <span>Chat de sala</span>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onOpenChange?.(false);
              }}
              className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition"
              title="Cerrar chat (Esc)"
              aria-label="Cerrar chat"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            ref={listRef}
            className="h-40 overflow-y-auto scroll-thin space-y-1.5 pr-1 rounded-xl bg-slate-900/70 p-2 border border-white/5"
          >
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[11px] text-slate-500">
                Sin mensajes aún.
              </div>
            ) : (
              messages.map(renderMessageRow)
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {QUICK_PHRASES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => submitMessage(phrase)}
                className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-slate-300 hover:text-white transition"
              >
                {phrase}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitMessage();
            }}
            className="flex gap-1.5"
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              maxLength={220}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  (e.currentTarget as HTMLInputElement).blur();
                  onOpenChange?.(false);
                }
              }}
              placeholder="Escribe y pulsa Enter..."
              className="flex-1 rounded-lg bg-slate-900/95 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-limefront"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="px-2.5 rounded-lg bg-limefront hover:brightness-110 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center justify-center transition"
              aria-label="Enviar mensaje"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
