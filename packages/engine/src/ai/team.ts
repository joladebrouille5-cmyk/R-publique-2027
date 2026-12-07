import type { GameState, PlannedAction, Ruleset } from '@r2027/shared';
import { PLAYER_ACTOR_ID } from '../core/createGame';
import { planOpponentActions } from './opponents';

/**
 * Plan de l'équipe du joueur (phase 27, d'abord stratégie `ia` du banc de la phase 24) : le
 * joueur cloné en adversaire équilibré, planifié par le même planificateur que les adversaires,
 * avec les mêmes règles et le même niveau de difficulté ; seul son plan est gardé. Vide si le
 * joueur n'est pas en lice.
 */
export function teamPlan(state: GameState, ruleset: Ruleset): PlannedAction[] {
  const player = state.actors[PLAYER_ACTOR_ID];
  if (!player || (player.status !== 'candidat' && player.status !== 'qualifie')) return [];
  const copy = JSON.parse(JSON.stringify(state)) as GameState;
  const clone = copy.actors[PLAYER_ACTOR_ID]!;
  clone.kind = 'adversaire';
  clone.style = 'equilibre';
  clone.toleranceRisque = 0.4;
  clone.objectif = 'victoire';
  return (
    planOpponentActions(copy, ruleset).find((p) => p.actorId === PLAYER_ACTOR_ID)?.planned ?? []
  );
}
