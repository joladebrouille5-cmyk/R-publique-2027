import { advanceWeek, createGame, simulatePrecampaign, teamPlan } from '@r2027/engine';
import type { GameState, PrecampaignSummary } from '@r2027/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { Verdict } from '../plateau/Verdict';
import { replayRequest, sprintOutcome } from '../plateau/sprint';
import {
  concludeDebates,
  GAME_ID,
  gameFixture,
  healthHandler,
  mockApi,
  renderRoute,
  RULESET,
  RULESET_URL,
  rulesetHandler,
  TEST_CANDIDATE,
  wizardTo,
} from '../test/utils';
import { formatEuros } from '../labels';

// Phase 27 : Sprint final à l'écran. États produits par le vrai moteur (pré-campagne simulée,
// puis semaines jouées avec le plan de l'équipe) ; l'interface ne fait que les lire.

const JOURNAL_URL = `/api/games/${GAME_ID}/journal?limit=10`;

const { state: START, summary: SUMMARY } = simulatePrecampaign(
  createGame(
    {
      seed: 'sprint-web',
      mode: 'candidat_personnalise',
      difficulty: 'standard',
      format: 'sprint',
      candidate: TEST_CANDIDATE,
    },
    RULESET,
  ),
  { ruleset: RULESET },
);

function playToEnd(start: GameState): GameState {
  let state = start;
  for (let i = 0; i < 20 && !state.calendar.blockedBy; i++) {
    state = concludeDebates(state);
    state = advanceWeek(
      state,
      {
        actions: teamPlan(state, RULESET),
        decisions: state.pendingDecisions.map((d) => ({
          decisionId: d.id,
          optionId: d.defaultOptionId,
        })),
      },
      { ruleset: RULESET },
    ).state;
  }
  return state;
}

const handlers = (state: GameState, summary: PrecampaignSummary | null = SUMMARY) => ({
  'GET /api/health': healthHandler,
  'GET /api/rulesets/courant': rulesetHandler,
  [`GET ${RULESET_URL}`]: rulesetHandler,
  [`GET /api/games/${GAME_ID}`]: () => ({ body: gameFixture({}, state) }),
  [`GET ${JOURNAL_URL}`]: () => ({
    body: {
      entries: summary
        ? [
            {
              id: 'precampagne',
              week: state.meta.week,
              type: 'precampagne_simulee',
              nature: 'simule',
              createdAt: '2026-12-07T10:00:00.000Z',
              report: null,
              details: summary,
            },
          ]
        : [],
      nextBefore: null,
    },
  }),
});

describe('Sprint final : création', () => {
  it('« Sprint rapide » choisit le format Sprint, en premier, sans date de départ à saisir', async () => {
    const calls = mockApi({
      ...handlers(START),
      'POST /api/games': () => ({ status: 201, body: gameFixture({}, START) }),
    });
    renderRoute('/nouvelle-partie?format=sprint');
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 2, name: 'La partie' });
    expect(screen.queryByLabelText('Date de départ')).toBeNull();
    await wizardTo(user, 'Votre candidat');
    await user.type(screen.getByLabelText(/^Nom \*/), 'Martin');
    await user.type(screen.getByLabelText(/^Parti ou mouvement/), 'Parti du renouveau');
    await wizardTo(user, 'Le format');
    const group = screen.getByRole('group', { name: /Format/ });
    const radios = within(group).getAllByRole('radio');
    expect((radios[0] as HTMLInputElement).value).toBe('sprint');
    expect(radios[0]).toBeChecked();
    const recap = screen.getByRole('complementary', { name: 'Récapitulatif' });
    expect(recap).toHaveTextContent('FormatSprint final');
    expect(recap).toHaveTextContent('après la pré-campagne de votre équipe');
    await user.click(screen.getByRole('button', { name: 'Créer la partie' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const body = calls.find((c) => c.method === 'POST')!.body as Record<string, unknown>;
    expect(body).toMatchObject({ format: 'sprint', mode: 'candidat_personnalise' });
    expect(body).not.toHaveProperty('startDate');
  });
});

describe('Sprint final : plateau', () => {
  it('affiche « Semaine 1 / 11 » et le bilan de la pré-campagne, étiqueté simulation', async () => {
    expect(START.meta.date).toBe(RULESET.sprint.debut);
    mockApi(handlers(START));
    renderRoute(`/parties/${GAME_ID}/plateau`);
    const user = userEvent.setup();
    const card = await screen.findByRole('region', {
      name: 'Sprint final : votre équipe vous passe la main',
    });
    expect(screen.getByText('Sprint final', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText(/^Semaine 1/)).toHaveTextContent('Semaine 1 / 11');
    expect(screen.getByRole('button', { name: 'Jouer la semaine 1' })).toBeInTheDocument();
    expect(card).toHaveTextContent('Simulation du jeu');
    await within(card).findByText('Semaines menées');
    const value = (term: string) =>
      within(card).getByText(term, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(value('Semaines menées')).toBe(String(SUMMARY.semaines));
    expect(value('Cartes jouées')).toBe(String(SUMMARY.actions));
    expect(value('Dépenses')).toBe(formatEuros(SUMMARY.budgetDepenseCentimes));
    await user.click(within(card).getByRole('button', { name: 'À vous de jouer' }));
    expect(
      screen.queryByRole('region', { name: 'Sprint final : votre équipe vous passe la main' }),
    ).toBeNull();
  });

  it('termine au soir du second tour : écran de fin et « Rejouer un sprint » avec les mêmes choix', async () => {
    const end = playToEnd(START);
    expect(end.calendar.blockedBy).toBe('fin-de-partie');
    const outcome = sprintOutcome(end);
    const calls = mockApi({
      ...handlers(end, null),
      'POST /api/games': () => ({ status: 201, body: gameFixture({}, START) }),
    });
    renderRoute(`/parties/${GAME_ID}/plateau`);
    const user = userEvent.setup();
    const section = await screen.findByRole('region', {
      name: outcome.joueurElu
        ? 'Vous êtes élu(e) président(e) de la République'
        : `${outcome.elu} est élu(e)`,
    });
    expect(within(section).getByText('Sprint final terminé')).toBeInTheDocument();
    expect(
      within(section).getByRole('link', { name: 'Revoir la soirée électorale' }),
    ).toHaveAttribute('href', `/parties/${GAME_ID}/soiree/${end.elections.t2 ? 2 : 1}`);
    await user.click(within(section).getByRole('button', { name: 'Rejouer un sprint' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const body = calls.find((c) => c.method === 'POST')!.body as Record<string, unknown>;
    expect(body).toEqual(
      JSON.parse(JSON.stringify(replayRequest(gameFixture({}, end)))) as Record<string, unknown>,
    );
    expect(body).toMatchObject({
      format: 'sprint',
      difficulty: 'standard',
      candidate: { nom: TEST_CANDIDATE.nom, parti: TEST_CANDIDATE.parti },
    });
    expect(body).not.toHaveProperty('seed');
  }, 60_000);
});

describe('Sprint final : verdict rapide', () => {
  it('rend tout le verdict d’un coup, sans minuterie ni bouton « Tout afficher »', () => {
    vi.useFakeTimers();
    try {
      const { state, report } = advanceWeek(
        START,
        {
          actions: teamPlan(START, RULESET),
          decisions: START.pendingDecisions.map((d) => ({
            decisionId: d.id,
            optionId: d.defaultOptionId,
          })),
        },
        { ruleset: RULESET },
      );
      render(
        <MemoryRouter>
          <Verdict
            report={report}
            state={state}
            gameId="partie"
            rapide
            semaine={1}
            onDone={() => undefined}
          />
        </MemoryRouter>,
      );
      act(() => undefined);
      expect(screen.getByRole('dialog', { name: 'Verdict de la semaine 1' })).toBeVisible();
      expect(report.week).toBe(START.meta.week);
      expect(screen.queryByRole('button', { name: 'Tout afficher' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
