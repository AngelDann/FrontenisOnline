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
      text: 'Conexión perdida. Reconectando automáticamente sin perder tu sesión…',
    });
  } else if (reconnectingRoom && !room) {
    banners.push({
      key: 'restoring-room',
      tone: 'info',
      text: 'Restaurando tu sala anterior…',
    });
  }

  if (room && inOnlineMatch) {
    if (room.paused) {
      banners.push({
        key: 'paused',
        tone: 'warn',
        text: `Partida en pausa: ${room.paused.nickname} perdió la conexión. Si no vuelve en ${secondsLeft(room.paused.until, now)} s pierde por abandono.`,
      });
    } else {
      for (const slot of room.slots) {
        if (!slot.disconnectedUntil || !slot.player) continue;
        const left = secondsLeft(slot.disconnectedUntil, now);
        if (left <= 0) continue;
        banners.push({
          key: `slot-${slot.slotIndex}`,
          tone: 'info',
          text: `${slot.player.nickname} se desconectó. Un COM lo cubre; su lugar se reserva ${left} s.`,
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
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] flex flex-col gap-2 items-center pointer-events-none px-3">
      {banners.map((b) => (
        <div
          key={b.key}
          className={`pointer-events-auto max-w-xl rounded-xl px-4 py-2 text-sm font-semibold shadow-lg border backdrop-blur ${
            b.tone === 'warn'
              ? 'bg-amber-500/90 text-black border-amber-300'
              : 'bg-slate-900/90 text-white border-slate-600'
          }`}
        >
          {b.text}
        </div>
      ))}
      {mySurrenderVote && (
        <div className="pointer-events-auto max-w-xl rounded-xl px-4 py-2.5 text-sm shadow-lg border border-amber-300 bg-amber-500/95 text-slate-950 flex items-center gap-3">
          <span className="font-semibold">
            {iVotedYes
              ? `Esperando a tu compañero para rendirse (${secondsLeft(mySurrenderVote.expiresAt, now)} s)…`
              : `Tu compañero propone rendirse (${secondsLeft(mySurrenderVote.expiresAt, now)} s).`}
          </span>
          {!iVotedYes && onSurrenderVote && (
            <>
              <button
                type="button"
                onClick={() => onSurrenderVote(true)}
                className="rounded-lg bg-slate-950 text-white px-3 py-1 font-bold hover:bg-slate-800"
              >
                Aceptar
              </button>
              <button
                type="button"
                onClick={() => onSurrenderVote(false)}
                className="rounded-lg bg-white/80 text-slate-900 px-3 py-1 font-bold hover:bg-white"
              >
                Seguir
              </button>
            </>
          )}
        </div>
      )}
      {showRejoin && rejoinOffer && (
        <div className="pointer-events-auto max-w-xl rounded-xl px-4 py-3 text-sm shadow-lg border border-emerald-300 bg-emerald-600/95 text-white flex items-center gap-3">
          <span className="font-semibold">
            {rejoinOffer.reserved
              ? `Tu lugar sigue reservado en la sala ${rejoinOffer.code}.`
              : `Sigues en la sala ${rejoinOffer.code}.`}
          </span>
          <button
            type="button"
            onClick={() => onRejoin(rejoinOffer.code)}
            className="rounded-lg bg-white text-emerald-800 px-3 py-1 font-bold hover:bg-emerald-50"
          >
            Volver
          </button>
          <button
            type="button"
            onClick={onDismissRejoin}
            className="rounded-lg px-2 py-1 text-white/80 hover:text-white"
            aria-label="Descartar"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
