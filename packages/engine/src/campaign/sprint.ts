import {
  debateAwaitingPlayer,
  suggestedProgramme,
  type GameState,
  type PrecampaignSummary,
  type Ruleset,
} from '@r2027/shared';
import { teamPlan } from '../ai/team';
import { advanceWeek, type EngineContext } from '../core/advanceWeek';
import { PLAYER_ACTOR_ID } from '../core/createGame';
import { playDebate } from '../election/debats';

// Sprint final (phase 27) : la campagne de septembre au début du sprint est jouée par le moteur
// à la création, le candidat du joueur étant mené par son équipe (plan d'équipe : planificateur
// des adversaires, mêmes règles, même difficulté ; programme de départ suggéré annoncé deux
// propositions par semaine ; options par défaut des décisions). Pur et déterministe.

/** Seuil d'implantation compté dans le résumé (« départements implantés »). */
const IMPLANTED = 20;
/** Semaines simulées au plus (garde-fou : le contrôle du jeu de règles borne déjà la fenêtre). */
const MAX_WEEKS = 40;

function lastFirstRoundShare(state: GameState): number | null {
  const id = state.player.actorId;
  if (!id) return null;
  const poll = [...state.polls].reverse().find((p) => p.kind === 'intentions_t1');
  const result = poll?.results.find((r) => r.actorId === id);
  return result ? result.value / 10_000 : null;
}

function engagedSponsors(state: GameState): number {
  const actor = state.player.actorId ? state.actors[state.player.actorId] : undefined;
  if (!actor) return 0;
  const sum = (record: Partial<Record<string, number>>) =>
    Object.values(record).reduce<number>((total, n) => total + (n ?? 0), 0);
  const { promesses, intentions, recues } = actor.parrainages;
  return sum(promesses) + sum(intentions) + sum(recues);
}

/** Débat de la semaine qui attendrait le joueur : conclu par la fin simulée, comme au banc. */
export function concludeDebates(state: GameState, ruleset: Ruleset): GameState {
  let current = state;
  for (let i = 0; i < 4; i++) {
    const debate = debateAwaitingPlayer(current);
    if (!debate) return current;
    current = playDebate(current, ruleset, debate.id, {
      action: 'finir',
      sequence: debate.enCours?.index ?? 0,
    }).state;
  }
  return current;
}

/**
 * Joue la pré-campagne d'une partie au format « Sprint final » jusqu'au lundi du début du sprint
 * (`ruleset.sprint.debut`). Refuse une partie qui n'est pas un sprint tout juste créée au premier
 * cycle.
 */
export function simulatePrecampaign(
  start: GameState,
  context: EngineContext,
): { state: GameState; summary: PrecampaignSummary } {
  const { ruleset } = context;
  if (start.player.format !== 'sprint')
    throw new RangeError('Pré-campagne simulée réservée au Sprint final');
  if (start.meta.week !== 0 || start.cycle.annee !== ruleset.departSondages.cycle)
    throw new RangeError('Pré-campagne simulée : partie déjà commencée ou hors du premier cycle');

  const player = start.player.actorId ? start.actors[start.player.actorId] : undefined;
  const toAnnounce =
    player && start.player.actorId === PLAYER_ACTOR_ID
      ? suggestedProgramme(player.candidate.positionnement, player.programme.propositions, ruleset)
      : [];
  const avant = lastFirstRoundShare(start);
  const budgetAvant = player?.finances.depenses ?? 0;
  let state = start;
  let actions = 0;
  for (let i = 0; i < MAX_WEEKS; i++) {
    if (state.meta.date >= ruleset.sprint.debut || state.calendar.blockedBy) break;
    state = concludeDebates(state, ruleset);
    const actor = state.player.actorId ? state.actors[state.player.actorId] : undefined;
    const playing =
      actor !== undefined && (actor.status === 'candidat' || actor.status === 'qualifie');
    const planned = playing ? teamPlan(state, ruleset) : [];
    const ajouter = playing && state.meta.phase === 'campagne' ? toAnnounce.splice(0, 2) : [];
    state = advanceWeek(
      state,
      {
        actions: planned,
        decisions: state.pendingDecisions.map((d) => ({
          decisionId: d.id,
          optionId: d.defaultOptionId,
        })),
        ...(ajouter.length > 0 ? { programme: { ajouter, retirer: [] } } : {}),
      },
      context,
    ).state;
    actions += planned.length;
  }

  const actor = state.player.actorId ? state.actors[state.player.actorId] : undefined;
  const implantation = state.player.actorId ? state.implantation[state.player.actorId] : undefined;
  return {
    state,
    summary: {
      semaines: state.meta.week - start.meta.week,
      sondage: { avant, apres: lastFirstRoundShare(state) },
      parrainages: engagedSponsors(state),
      departementsImplantes: implantation
        ? Object.values(implantation).filter((v) => v >= IMPLANTED).length
        : 0,
      budgetDepenseCentimes: Math.max(0, (actor?.finances.depenses ?? 0) - budgetAvant),
      actions,
    },
  };
}
