import type { CourtThemeId, CourtVoteChoice, CourtVoteState } from '@frontenis/shared';
import { Check, Shuffle } from 'lucide-react';
import { getCourtThemeInfo } from '../lib/courtThemes';
import { CourtPreview } from './CourtPreview';

export interface CourtVoterMeta {
  id: string;
  nickname: string;
  team: 'A' | 'B';
}

interface CourtVoteSelectorProps {
  /** Las 2 opciones concretas sorteadas (el 3.er recuadro siempre es 'random'). */
  options: [CourtThemeId, CourtThemeId];
  /** Mapa de votos (online). En local basta pasar selectedChoice. */
  votes?: CourtVoteState['votes'];
  /** Elección actual del jugador local. */
  selectedChoice: CourtVoteChoice | null;
  /** Metadatos breves de los votantes para mostrar chips por equipo. */
  voters?: CourtVoterMeta[];
  /** Si el usuario puede emitir o cambiar voto (false para espectadores). */
  canVote: boolean;
  /** Título compacto del bloque. */
  label?: string;
  /** Callback al pulsar un recuadro. */
  onVote: (choice: CourtVoteChoice) => void;
}

/**
 * Selector de siguiente escenario al terminar el partido:
 * 3 recuadros con vista previa (2 canchas aleatorias + Aleatorio).
 */
export function CourtVoteSelector({
  options,
  votes = {},
  selectedChoice,
  voters = [],
  canVote,
  label = 'Siguiente cancha',
  onVote,
}: CourtVoteSelectorProps) {
  const choices: CourtVoteChoice[] = [options[0], options[1], 'random'];
  const voterById = new Map(voters.map((v) => [v.id, v]));

  const votesFor = (choice: CourtVoteChoice): CourtVoterMeta[] => {
    const list: CourtVoterMeta[] = [];
    for (const [pid, v] of Object.entries(votes)) {
      if (v !== choice) continue;
      list.push(
        voterById.get(pid) ?? {
          id: pid,
          nickname: 'Jugador',
          team: 'A',
        },
      );
    }
    return list;
  };

  const totalVotes = Object.keys(votes).length;

  return (
    <div className="rounded-2xl bg-slate-950/86 border border-white/15 backdrop-blur-md p-2.5 sm:p-3 [@media(max-height:520px)]:p-2">
      <div className="flex items-center justify-between gap-2 mb-2 [@media(max-height:520px)]:mb-1.5 px-0.5">
        <span className="font-display text-[11px] font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
          <Shuffle className="w-3.5 h-3.5 text-limefront" />
          {label}
        </span>
        {totalVotes > 0 && (
          <span className="font-mono text-[10px] font-bold text-slate-400 tabular-nums">
            {totalVotes} {totalVotes === 1 ? 'voto' : 'votos'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 [@media(max-height:520px)]:gap-1.5">
        {choices.map((choice) => {
          const isRandom = choice === 'random';
          const info = isRandom ? null : getCourtThemeInfo(choice);
          const accent = info?.accent ?? '#d9ff3f';
          const title = info?.label ?? 'Aleatorio';
          const cardVotes = votesFor(choice);
          const voteCount = cardVotes.length;
          const isSelected = selectedChoice === choice;

          return (
            <button
              key={choice}
              type="button"
              disabled={!canVote}
              onClick={() => {
                if (canVote) onVote(choice);
              }}
              aria-pressed={isSelected}
              aria-label={isRandom ? 'Votar cancha aleatoria' : `Votar cancha ${title}`}
              className={`group relative rounded-xl overflow-hidden border text-left transition ${
                canVote ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default'
              } ${
                isSelected
                  ? 'bg-white/12'
                  : 'border-white/12 bg-slate-900/75 hover:border-white/30'
              }`}
              style={
                isSelected
                  ? {
                      borderColor: accent,
                      boxShadow: `0 0 0 1px ${accent}66, 0 6px 20px -8px ${accent}99`,
                    }
                  : undefined
              }
            >
              {/* Recuadro de preview */}
              <div className="relative h-14 sm:h-20 [@media(max-height:520px)]:h-11 w-full overflow-hidden bg-slate-950">
                <CourtPreview
                  theme={choice}
                  className={canVote ? 'transition-transform duration-300 group-hover:scale-105' : ''}
                />
                {/* Sombra inferior para legibilidad */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-slate-950/90 to-transparent" />

                {/* Check de elección propia */}
                {isSelected && (
                  <span
                    className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full flex items-center justify-center shadow"
                    style={{ backgroundColor: accent }}
                  >
                    <Check className="w-2.5 h-2.5 text-slate-950 stroke-[3]" />
                  </span>
                )}

                {/* Contador de votos */}
                {voteCount > 0 && (
                  <span
                    className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-slate-950/85 border text-[10px] font-mono font-extrabold text-white flex items-center justify-center tabular-nums shadow"
                    style={{ borderColor: accent }}
                  >
                    {voteCount}
                  </span>
                )}

                {/* Avatares/iniciales compactos de votantes */}
                {cardVotes.length > 0 && (
                  <div className="absolute bottom-1 right-1 flex items-center -space-x-1">
                    {cardVotes.slice(0, 4).map((v) => (
                      <span
                        key={v.id}
                        title={v.nickname}
                        className={`w-4 h-4 rounded-full border border-slate-950 text-[8px] font-black flex items-center justify-center text-slate-950 ${
                          v.team === 'A' ? 'bg-limefront' : 'bg-orange-400'
                        }`}
                      >
                        {v.nickname.trim().charAt(0).toUpperCase() || '?'}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Pie del recuadro */}
              <div className="px-2 py-1.5 [@media(max-height:520px)]:px-1.5 [@media(max-height:520px)]:py-1 flex items-center justify-between gap-1 bg-slate-950/80">
                <span className="font-display text-[11px] sm:text-xs [@media(max-height:520px)]:text-[10px] font-bold text-white truncate">
                  {title}
                </span>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: accent }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
