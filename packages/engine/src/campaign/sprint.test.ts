import {
  GameStateSchema,
  sprintWeekNumber,
  sprintWeeks,
  suggestedProgramme,
  type GameState,
} from '@r2027/shared';
import { describe, expect, it } from 'vitest';
import { teamPlan } from '../ai/team';
import { advanceWeek } from '../core/advanceWeek';
import { GameCreationError, PLAYER_ACTOR_ID } from '../core/createGame';
import { newGame, RULESET } from '../core/testing';
import { playerPlan } from '../sim/equilibrage';
import { concludeDebates, simulatePrecampaign } from './sprint';

// Phase 27 : Sprint final. Pré-campagne jouée par le moteur à la création (le joueur mené par son
// équipe), départ au 15 février 2027, fin au soir du second tour en 11 semaines jouées au plus.

const ctx = { ruleset: RULESET };
const sprint = (overrides: Parameters<typeof newGame>[0] = {}) =>
  simulatePrecampaign(newGame({ format: 'sprint', ...overrides }), ctx);

/** Joue le sprint jusqu'à la fin avec le plan de l'équipe ; renvoie l'état final et les semaines. */
function playSprint(start: GameState): { state: GameState; weeks: number } {
  let state = start;
  let weeks = 0;
  for (let i = 0; i < 30 && !state.calendar.blockedBy; i++) {
    state = concludeDebates(state, RULESET);
    state = advanceWeek(
      state,
      {
        actions: teamPlan(state, RULESET),
        decisions: state.pendingDecisions.map((d) => ({
          decisionId: d.id,
          optionId: d.defaultOptionId,
        })),
      },
      ctx,
    ).state;
    weeks++;
  }
  return { state, weeks };
}

describe('Sprint final (phase 27)', () => {
  it('ouvre la partie le lundi 15 février 2027 après 20 semaines menées par l’équipe', () => {
    const { state, summary } = sprint();
    expect(GameStateSchema.parse(state)).toEqual(state);
    expect(state.meta.date).toBe('2027-02-15');
    expect(state.player.format).toBe('sprint');
    expect(summary.semaines).toBe(20);
    expect(sprintWeekNumber(RULESET, state.meta.date)).toBe(1);
    expect(state.actors[PLAYER_ACTOR_ID]!.status).toBe('candidat');
    expect(state.polls.some((p) => p.kind === 'intentions_t1')).toBe(true);
    expect(summary.sondage.apres).not.toBeNull();
    expect(summary.actions).toBeGreaterThan(20);
    expect(summary.budgetDepenseCentimes).toBeGreaterThan(0);
    // Le programme de départ suggéré a été annoncé par l'équipe.
    const player = state.actors[PLAYER_ACTOR_ID]!;
    const suggested = suggestedProgramme(player.candidate.positionnement, [], RULESET);
    expect(player.programme.propositions.length).toBeGreaterThan(0);
    expect(player.programme.propositions.every((id) => suggested.includes(id))).toBe(true);
  });

  it('chaque semaine de la pré-campagne suit le plan d’équipe, comme la stratégie « ia » du banc', () => {
    const start = newGame({ format: 'sprint', seed: 'equipe' });
    expect(teamPlan(start, RULESET)).toEqual(playerPlan(start, RULESET, 'ia'));
    const once = simulatePrecampaign(start, ctx);
    expect(simulatePrecampaign(start, ctx)).toEqual(once);
  });

  it('tient en 11 semaines jouées au plus, jusqu’au soir du second tour (30 graines)', () => {
    expect(sprintWeeks(RULESET)).toBe(11);
    const setups = [
      { mode: 'candidat_personnalise' as const },
      { mode: 'observateur' as const },
      {
        mode: 'candidat_reel' as const,
        personnaliteId: 'reel-tondelier',
        adversaires: 'reels' as const,
      },
    ];
    for (let k = 0; k < 30; k++) {
      const setup = setups[k % setups.length]!;
      const { state: start } = sprint({ seed: `sprint-${k}`, ...setup });
      const { state, weeks } = playSprint(start);
      expect(state.calendar.blockedBy, `graine sprint-${k}`).toBe('fin-de-partie');
      expect(state.calendar.blockedMessage).toMatch(/^Partie terminée \(Sprint final\) : /);
      expect(state.quinquennat).toBeNull();
      expect(weeks, `graine sprint-${k}`).toBeLessThanOrEqual(RULESET.sprint.semainesMax);
    }
  }, 120_000);

  it('en observateur, personne ne joue pour le joueur', () => {
    const { state, summary } = sprint({ mode: 'observateur' });
    expect(state.meta.date).toBe('2027-02-15');
    expect(summary).toMatchObject({
      actions: 0,
      parrainages: 0,
      sondage: { avant: null, apres: null },
    });
  });

  it('refuse une date de départ choisie, une partie complète ou déjà commencée', () => {
    expect(() => newGame({ format: 'sprint', startDate: '2026-10-05' })).toThrow(
      expect.objectContaining({ code: 'date_imposee' }) as GameCreationError,
    );
    expect(() => simulatePrecampaign(newGame(), ctx)).toThrow(RangeError);
    const started = sprint().state;
    expect(() => simulatePrecampaign(started, ctx)).toThrow(RangeError);
  });
});
