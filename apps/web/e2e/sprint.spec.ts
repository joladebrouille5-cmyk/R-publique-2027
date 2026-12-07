import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { GameDetailSchema } from '@r2027/shared';
import { advanceViaApi, fillCandidate, gameIdOf, settled, wizardTo } from './helpers';

// Sprint final (phase 27) : « Sprint rapide » depuis l'écran-titre, pré-campagne menée par
// l'équipe, deux semaines jouées au plateau en peu de gestes, fin au soir du second tour et
// « Rejouer un sprint ». Audits d'accessibilité et aucune page plus large que l'écran.

async function audit(page: Page, label: string, include?: string) {
  await settled(page);
  const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  const result = await (include ? builder.include(include) : builder).analyze();
  expect(result.violations.map((v) => `${label} — ${v.id} : ${v.help}`)).toEqual([]);
}

async function noOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, label).toBeLessThanOrEqual(0);
}

/**
 * Une semaine du sprint au plateau : chaque décision ouverte en carte plein écran reçoit son
 * premier choix (un geste), « Jouer la semaine » (un geste), puis « Semaine suivante » sur le
 * verdict rendu d'un coup (un geste). Renvoie les gestes, dont les réponses aux décisions.
 */
async function playWeek(
  page: Page,
  numero: number,
): Promise<{ gestures: number; decisions: number }> {
  let gestures = 0;
  let decisions = 0;
  const play = page.getByRole('button', { name: `Jouer la semaine ${numero}` });
  await expect(play).toBeVisible();
  for (let i = 0; i < 6 && !(await play.isEnabled()); i++) {
    const choices = page.getByRole('dialog').getByRole('list', { name: 'Choix possibles' });
    await expect(choices).toBeVisible();
    await choices.getByRole('button').first().click();
    gestures++;
    decisions++;
  }
  await play.click();
  gestures++;
  const verdict = page.getByRole('dialog', { name: `Verdict de la semaine ${numero}` });
  await expect(verdict).toBeVisible();
  await expect(verdict.getByRole('button', { name: 'Tout afficher' })).toHaveCount(0);
  if (numero === 1) await audit(page, 'Verdict rapide', '[role="dialog"]');
  await verdict.getByRole('button', { name: 'Semaine suivante' }).click();
  gestures++;
  await expect(verdict).toBeHidden();
  return { gestures, decisions };
}

test('un Sprint final de bout en bout, puis « Rejouer un sprint »', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await expect(page.getByText(/Serveur connecté/)).toBeVisible();
  await page.getByRole('link', { name: /Sprint rapide/ }).click();
  await fillCandidate(page, 'Sprinteur');
  await wizardTo(page, 'Le format');
  await expect(page.getByRole('radio', { name: /Sprint final/ })).toBeChecked();
  await page.getByText('Options avancées').click();
  await expect(page.getByLabel('Date de départ')).toHaveCount(0);
  await page.getByLabel('Graine (facultative)').fill('e2e-sprint');
  const started = Date.now();
  await page.getByRole('button', { name: 'Créer la partie' }).click();
  await page.waitForURL(/\/parties\/[0-9a-f-]{36}\/plateau$/);
  // La pré-campagne (une vingtaine de semaines simulées) ne fait pas attendre le joueur.
  expect(Date.now() - started).toBeLessThan(15_000);

  // Première semaine : compteur du sprint et bilan de l'équipe, présenté comme une simulation.
  await expect(page.getByText(/^Semaine 1/).first()).toHaveText(/Semaine 1\s*\/\s*11/);
  const card = page.getByRole('region', { name: 'Sprint final : votre équipe vous passe la main' });
  await expect(card).toContainText('Simulation du jeu');
  await expect(card.getByText('Semaines menées')).toBeVisible();
  await noOverflow(page, 'plateau du sprint');
  await audit(page, 'Plateau du sprint');
  await card.getByRole('button', { name: 'À vous de jouer' }).click();
  await expect(card).toBeHidden();

  // Deux semaines au plateau : trois gestes au plus chacune, en plus des décisions de la semaine.
  for (const numero of [1, 2]) {
    const { gestures, decisions } = await playWeek(page, numero);
    expect(gestures - decisions, `semaine ${numero}`).toBeLessThanOrEqual(3);
  }
  await expect(page.getByText(/^Semaine 3/).first()).toHaveText(/Semaine 3\s*\/\s*11/);

  // Le reste du sprint par l'API (même session), jusqu'au soir du second tour.
  const id = gameIdOf(page);
  const end = await advanceViaApi(page, () => false);
  expect(end.state.calendar.blockedBy).toBe('fin-de-partie');
  expect(end.week - 20).toBeLessThanOrEqual(12);
  await page.reload();
  const fin = page.getByRole('region', { name: /est élu\(e\)|Vous êtes élu\(e\)/ });
  await expect(fin.getByText('Sprint final terminé')).toBeVisible();
  await expect(fin.getByRole('link', { name: 'Revoir la soirée électorale' })).toBeVisible();
  await noOverflow(page, 'fin du sprint');
  await audit(page, 'Fin du sprint');

  // Rejouer : un nouveau sprint, mêmes choix, autre partie, de nouveau en semaine 1.
  await fin.getByRole('button', { name: 'Rejouer un sprint' }).click();
  await page.waitForURL((url) => /\/plateau$/.test(url.pathname) && !url.pathname.includes(id));
  await expect(page.getByText(/^Semaine 1/).first()).toHaveText(/Semaine 1\s*\/\s*11/);
  const replay = GameDetailSchema.parse(
    await (await page.request.get(`/api/games/${gameIdOf(page)}`)).json(),
  );
  expect(replay.state.player.format).toBe('sprint');
  expect(replay.seed).not.toBe(end.seed);
  expect(replay.state.actors[replay.state.player.actorId!]!.candidate.nom).toBe('Sprinteur');
});
