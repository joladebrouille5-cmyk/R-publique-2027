import { z } from 'zod';
import { daysFromCivil, isoWeekday, parseIsoDate } from './dates';

/**
 * Sprint final (phase 27) : la partie s'ouvre à `debut`, après une pré-campagne simulée par le
 * moteur (le candidat du joueur y est mené par son équipe), et se termine au soir du second
 * tour. Paramètres de jeu (hypothèses), jamais présentés comme officiels.
 */
export const SprintRulesSchema = z
  .object({
    debut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    statut: z.literal('hypothese'),
    regle: z.string().min(1),
    /** Semaines jouées au plus, du début du sprint au soir du second tour. */
    semainesMax: z.number().int().min(1).max(30),
    /** Les décisions facultatives sont tranchées par l'équipe (option par défaut) à l'écran. */
    decisionsFacultativesParEquipe: z.boolean(),
  })
  .strict();
export type SprintRules = z.infer<typeof SprintRulesSchema>;

/** Identifiant du second tour du premier cycle dans le calendrier du jeu de règles. */
export const SPRINT_SECOND_TOUR_ID = 'presidentielle-2027-t2';

type SprintCalendar = {
  sprint: Pick<SprintRules, 'debut'>;
  calendrier: { scrutins: readonly { id: string; date: string }[] };
};

/**
 * Semaines jouées d'un sprint : de la semaine qui commence le lundi `debut` à celle du second
 * tour incluse (la partie avance par semaines du lundi au dimanche).
 */
export function sprintWeeks(ruleset: SprintCalendar): number {
  const start = parseIsoDate(ruleset.sprint.debut);
  const t2 = ruleset.calendrier.scrutins.find((s) => s.id === SPRINT_SECOND_TOUR_ID);
  const end = t2 ? parseIsoDate(t2.date) : null;
  if (!start || !end) return 0;
  const startDay = daysFromCivil(start);
  const mondayOfEnd = daysFromCivil(end) - (isoWeekday(end) - 1);
  return Math.floor((mondayOfEnd - startDay) / 7) + 1;
}

/** Numéro de la semaine jouée d'un sprint (1 la première) pour une date de partie. */
export function sprintWeekNumber(ruleset: SprintCalendar, date: string): number {
  const start = parseIsoDate(ruleset.sprint.debut);
  const now = parseIsoDate(date);
  if (!start || !now) return 0;
  return Math.floor((daysFromCivil(now) - daysFromCivil(start)) / 7) + 1;
}

/** Résumé de la pré-campagne menée par l'équipe (journal et première semaine du sprint). */
export const PrecampaignSummarySchema = z
  .object({
    semaines: z.number().int().min(0),
    /** Part du joueur au dernier sondage publié, avant et après (null en observateur ou sans sondage). */
    sondage: z
      .object({
        avant: z.number().min(0).max(1).nullable(),
        apres: z.number().min(0).max(1).nullable(),
      })
      .strict(),
    /** Présentations (parrainages) engagées en faveur du joueur : promesses, intentions et reçues. */
    parrainages: z.number().int().min(0),
    /** Départements où l'implantation du joueur atteint au moins 20. */
    departementsImplantes: z.number().int().min(0),
    budgetDepenseCentimes: z.number().int().min(0),
    actions: z.number().int().min(0),
  })
  .strict();
export type PrecampaignSummary = z.infer<typeof PrecampaignSummarySchema>;
