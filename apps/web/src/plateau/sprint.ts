import {
  candidateName,
  sprintWeekNumber,
  sprintWeeks,
  type CreateGameRequest,
  type GameDetail,
  type GameState,
  type Ruleset,
} from '@r2027/shared';

// Sprint final (phase 27) : lectures de l'état pour l'interface, sans calcul du moteur.

/** « Semaine n / N » du sprint, ou null hors sprint. */
export function sprintCounter(
  state: GameState,
  ruleset: Pick<Ruleset, 'sprint' | 'calendrier'>,
): { numero: number; total: number } | null {
  if (state.player.format !== 'sprint') return null;
  const total = sprintWeeks(ruleset);
  return { numero: Math.min(total, sprintWeekNumber(ruleset, state.meta.date)), total };
}

/** Création d'un nouveau sprint avec les mêmes choix que la partie (nouvelle graine). */
export function replayRequest(
  game: Pick<GameDetail, 'name' | 'mode' | 'difficulty' | 'state'>,
): CreateGameRequest {
  const { state } = game;
  const actor = state.player.actorId ? state.actors[state.player.actorId] : undefined;
  const candidate = actor?.candidate;
  return {
    name: game.name,
    mode: game.mode,
    difficulty: game.difficulty,
    format: 'sprint',
    scenarioId: state.scenario,
    adversaires: state.player.adversaires,
    ...(state.player.adversaires === 'reels' ? { depart: state.player.depart } : {}),
    ...(state.player.orientation ? { orientationId: state.player.orientation } : {}),
    ...(game.mode === 'candidat_personnalise' && candidate
      ? {
          candidate: {
            prenom: candidate.prenom,
            nom: candidate.nom,
            parti: candidate.parti,
            positionnement: candidate.positionnement,
            parcours: candidate.parcours,
            profilId: candidate.profilId,
            photo: candidate.photo,
          },
        }
      : {}),
    ...(game.mode === 'candidat_reel' && candidate?.personnaliteId
      ? { personnaliteId: candidate.personnaliteId }
      : {}),
  };
}

export type SprintOutcome = {
  /** Nom du candidat élu, ou null si l'élection n'a pas eu lieu. */
  elu: string | null;
  joueurElu: boolean;
  /** Part des exprimés du joueur au premier tour (0 à 10 000), rang, nombre de candidats. */
  premierTour: { part: number; rang: number; candidats: number } | null;
  qualifie: boolean;
};

/** Issue d'un sprint terminé, lue dans les résultats de la partie. */
export function sprintOutcome(state: GameState): SprintOutcome {
  const final = state.elections.t2 ?? state.elections.t1;
  const winnerId = final?.winner ?? null;
  const playerId = state.player.actorId;
  const t1 = state.elections.t1;
  let premierTour: SprintOutcome['premierTour'] = null;
  if (t1 && playerId && t1.voix[playerId] !== undefined && t1.exprimes > 0) {
    const ranking = Object.entries(t1.voix).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    premierTour = {
      part: Math.round((t1.voix[playerId] * 10_000) / t1.exprimes),
      rang: ranking.findIndex(([id]) => id === playerId) + 1,
      candidats: ranking.length,
    };
  }
  return {
    elu: winnerId ? candidateName(state.actors[winnerId]!.candidate) : null,
    joueurElu: winnerId !== null && winnerId === playerId,
    premierTour,
    qualifie: playerId !== null && state.elections.t2?.voix[playerId] !== undefined,
  };
}
