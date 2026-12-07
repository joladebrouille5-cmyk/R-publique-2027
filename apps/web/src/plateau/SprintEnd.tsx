import type { GameDetail } from '@r2027/shared';
import { Link, useNavigate } from 'react-router';
import { useCreateGame } from '../api/hooks';
import { ErrorMessage } from '../components/ErrorMessage';
import { boutonOr, carton } from '../components/ui';
import { formatShare } from '../labels';
import { replayRequest, sprintOutcome } from './sprint';

// Sprint final (phase 27) : la fin de partie, et de quoi en relancer une aussitôt.

export function SprintEnd({ game }: { game: GameDetail }) {
  const outcome = sprintOutcome(game.state);
  const create = useCreateGame();
  const navigate = useNavigate();
  const observer = game.state.player.actorId === null;
  const title = outcome.joueurElu
    ? 'Vous êtes élu(e) président(e) de la République'
    : outcome.elu
      ? `${outcome.elu} est élu(e)`
      : 'Sprint terminé';
  const tour = game.state.elections.t2 ? 2 : 1;
  return (
    <section aria-labelledby="titre-fin-sprint" className={`${carton} space-y-3 p-4`}>
      <p className="text-xs font-bold tracking-wide uppercase">Sprint final terminé</p>
      <h2 id="titre-fin-sprint" className="font-display text-2xl font-extrabold">
        {title}
      </h2>
      {!observer && outcome.premierTour && (
        <p>
          Premier tour : <strong>{formatShare(outcome.premierTour.part)}</strong>,{' '}
          {outcome.premierTour.rang}
          {outcome.premierTour.rang === 1 ? 'er' : 'e'} sur {outcome.premierTour.candidats}
          {outcome.qualifie ? ' ; qualifié(e) pour le second tour.' : '.'}
        </p>
      )}
      {!observer && !outcome.premierTour && (
        <p>Votre candidature n’a pas atteint le premier tour.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={boutonOr}
          disabled={create.isPending}
          onClick={() =>
            create.mutate(replayRequest(game), {
              onSuccess: (next) => void navigate(`/parties/${next.id}/plateau`),
            })
          }
        >
          {create.isPending ? 'Préparation du sprint…' : 'Rejouer un sprint'}
        </button>
        <Link
          to={`/parties/${game.id}/soiree/${tour}`}
          className="min-h-11 content-center px-2 font-bold underline"
        >
          Revoir la soirée électorale
        </Link>
        <Link to="/" className="min-h-11 content-center px-2 font-bold underline">
          Palmarès et nouvelle partie
        </Link>
      </div>
      <p className="text-xs">
        « Rejouer » relance un sprint avec les mêmes choix (candidat, adversaires, niveau) et une
        nouvelle graine : la campagne sera différente.
      </p>
      {create.isError && <ErrorMessage error={create.error} />}
    </section>
  );
}
