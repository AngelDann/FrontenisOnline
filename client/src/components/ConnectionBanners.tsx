import { useEffect, useState } from 'react';
import type { PlayTier, RoomState, Team } from '@frontenis/shared';

export interface RejoinOffer {
  code: string;
  status: 'lobby' | 'playing' | 'finished';
  reserved: boolean;
  playTier?: PlayTier;
}

interface Props {
  room: RoomState | null;
  /** Solo mostrar avisos de la partida cuando se está en la pantalla de juego online. */
  inOnlineMatch: boolean;
  /** false cuando se perdió conexión con el servidor y Socket.IO está reconectando. */
  serverOnline?: boolean;
  /** true cuando se está intentando restaurar una sala tras recargar o caer la red. */
  reconnectingRoom?: boolean;
  rejoinOffer: RejoinOffer | null;
  onRejoin: (code: string) => void;
  onDismissRejoin: () => void;
  localPlayerId?: string;
  localTeam?: Team;
  onSurrenderVote?: (accept: boolean) => void;
}

function secondsLeft(until: number | null | undefined, now: number): number {
  if (!until) return 0;
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function ConnectionBanners({
  room,
  inOnlineMatch,
  serverOnline = true,
  reconnectingRoom = false,
  rejoinOffer,
  onRejoin,
  onDismissRejoin,
  localPlayerId,
  localTeam,
  onSurrenderVote,
}: Props) {
  const [now, setNow] = useState(() => Date.now());
  const needsTick = Boolean(
    room?.paused ||
      room?.surrenderVote ||
      room?.slots.some((s) => s.disconnectedUntil) ||
      rejoinOffer,
  );

  useEffect(() => {
    if (!needsTick) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [needsTick]);

  const banners: Array<{ key: string; tone: 'warn' | 'info'; text: string }> = [];

  if (!serverOnline && (room || inOnlineMatch || reconnectingRoom)) {
    banners.push({
      key: 'self-reconnecting',
      tone: 'warn',
      text: 'Reconectando…',
    });
  } else if (reconnectingRoom && !room) {
    banners.push({
      key: 'restoring-room',
      tone: 'info',
      text: 'Restaurando sala…',
    });
  }

  if (room && inOnlineMatch) {
    if (room.paused) {
      banners.push({
        key: 'paused',
        tone: 'warn',
        text: `Pausa · ${room.paused.nickname} (${secondsLeft(room.paused.until, now)}s)`,
      });
    } else {
      for (const slot of room.slots) {
        if (!slot.disconnectedUntil || !slot.player) continue;
        const left = secondsLeft(slot.disconnectedUntil, now);
        if (left <= 0) continue;
        banners.push({
          key: `slot-${slot.slotIndex}`,
          tone: 'info',
          text: `${slot.player.nickname} · COM cubre (${left}s)`,
        });
      }
    }
  }

  const showRejoin = Boolean(rejoinOffer && !room);
  const mySurrenderVote =
    room &&
    inOnlineMatch &&
    room.surrenderVote &&
    localTeam &&
    room.surrenderVote.team === localTeam
      ? room.surrenderVote
      : null;
  const iVotedYes = Boolean(
    mySurrenderVote && localPlayerId && mySurrenderVote.yesIds.includes(localPlayerId),
  );

  if (banners.length === 0 && !showRejoin && !mySurrenderVote) return null;

  return (
    <div className="fixed inset-x-0 top-3 z-[80] flex flex-col gap-2 items-center pointer-events-none px-3">
      {banners.map((b) => (
        <div
          key={b.key}
          className={`pointer-events-auto max-w-md rounded-full px-4 py-1.5 text-xs font-bold shadow-hud border animate-pop-in ${
            b.tone === 'warn'
              ? 'hud-glass border-amber-400/70 text-amber-200'
              : 'hud-glass border-white/20 text-slate-100'
          }`}
        >
          {b.text}
        </div>
      ))}
      {mySurrenderVote && (
        <div className="pointer-events-auto max-w-md rounded-2xl px-4 py-2 text-xs shadow-hud border border-amber-300/70 hud-glass text-white flex items-center gap-2.5 animate-pop-in">
          <span className="font-semibold">
            {iVotedYes
              ? `Rendición pendiente (${secondsLeft(mySurrenderVote.expiresAt, now)}s)`
              : `¿Rendirse? (${secondsLeft(mySurrenderVote.expiresAt, now)}s)`}
          </span>
          {!iVotedYes && onSurrenderVote && (
            <>
              <button
                type="button"
                onClick={() => onSurrenderVote(true)}
                className="rounded-lg bg-amber-400 text-slate-950 px-2.5 py-1 font-extrabold hover:brightness-110 transition"
              >
                Sí
              </button>
              <button
                type="button"
                onClick={() => onSurrenderVote(false)}
                className="rounded-lg bg-white/10 text-white px-2.5 py-1 font-bold hover:bg-white/20 transition"
              >
                No
              </button>
            </>
          )}
        </div>
      )}
      {showRejoin && rejoinOffer && (
        <div className="pointer-events-auto max-w-md rounded-2xl px-4 py-2.5 text-xs shadow-hud border border-emerald-400/60 hud-glass text-white flex items-center gap-2.5 animate-pop-in">
          <span className="font-semibold">
            Sala <span className="font-mono text-emerald-300">{rejoinOffer.code}</span>
            {rejoinOffer.reserved ? ' reservada' : ' activa'}
          </span>
          <button
            type="button"
            onClick={() => onRejoin(rejoinOffer.code)}
            className="rounded-lg bg-emerald-400 text-slate-950 px-3 py-1 font-extrabold hover:brightness-110 transition"
          >
            Volver
          </button>
          <button
            type="button"
            onClick={onDismissRejoin}
            className="rounded-lg px-1.5 py-1 text-slate-400 hover:text-white transition"
            aria-label="Descartar"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
