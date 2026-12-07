import { calibrateSocle } from '../election/socle';
import {
  candidateName,
  DEFAULT_START_DATE,
  isoWeekday,
  parseIsoDate,
  RESOURCE_BOUNDS,
  rulesetKey,
  START_DATE_MAX,
  START_DATE_MIN,
  startingImplantation,
  type Actor,
  type CandidateInput,
  type Depart,
  type Difficulty,
  type GameFormat,
  type GameMode,
  type GameState,
  type OpponentSet,
  type RealPersonality,
  type Resources,
  type ResourcesV1,
  type Ruleset,
} from '@r2027/shared';
import { initialRelations } from '../ai/relations';
import { openingAccount } from '../campaign/finances';
import { orientationById } from '../campaign/orientation';
import { emptyParrainages, initialPromises } from '../campaign/parrainages';
import { FIRST_CYCLE } from '../presidency/dates';
import { entrantResources, entrantSourceOf } from '../presidency/succession';
import { compareStrings } from './ledger';
import { ENGINE_VERSION, SAVE_SCHEMA_VERSION } from './versions';

/** Identifiant de la campagne du joueur. */
export const PLAYER_ACTOR_ID = 'joueur';

export type CreateGameInput = {
  seed: string;
  mode: GameMode;
  difficulty: Difficulty;
  startDate?: string | undefined;
  candidate?: CandidateInput | undefined;
  /** Personnalité réelle incarnée (mode « candidat réel »). */
  personnaliteId?: string | undefined;
  /** Adversaires : fictifs (par défaut) ou personnalités réelles. */
  adversaires?: OpponentSet | undefined;
  /** Scénario de départ (phase 7) ; « standard » par défaut. */
  scenarioId?: string | undefined;
  /** Orientation stratégique du mouvement du joueur (phase 15), facultative. */
  orientationId?: string | undefined;
  /** Format de la partie (phase 20) : complet par défaut, ou court (fin au soir de l'élection). */
  format?: GameFormat | undefined;
  /** Point de départ avec des personnalités réelles (phase 24) ; par défaut : sondages actuels. */
  depart?: Depart | undefined;
};

export class GameCreationError extends Error {
  constructor(
    readonly code:
      | 'date_de_depart_invalide'
      | 'candidat_requis'
      | 'profil_inconnu'
      | 'personnalite_requise'
      | 'personnalite_inconnue'
      | 'scenario_inconnu'
      | 'orientation_inconnue'
      | 'orientation_sans_candidat'
      | 'depart_sans_personnalites'
      | 'date_imposee',
    message: string,
  ) {
    super(message);
    this.name = 'GameCreationError';
  }
}

/**
 * Ressources de départ bornées. Jauges Jeunesse et Dynamique (phase 9) : valeurs de départ du
 * jeu de règles, identiques pour tous les candidats, sauf si elles sont déjà fixées.
 */
const bounded = (
  ruleset: Ruleset,
  resources: ResourcesV1 & Partial<Pick<Resources, 'jeunesse' | 'dynamique'>>,
): Resources => {
  const result: Resources = { ...ruleset.numerique.initial, ...resources };
  for (const key of Object.keys(result) as (keyof Resources)[]) {
    const { min, max } = RESOURCE_BOUNDS[key];
    result[key] = Math.min(max, Math.max(min, result[key]));
  }
  return result;
};

/**
 * Candidat du joueur (§1.2) : ressources de départ selon la difficulté (§1.3), modifiées par
 * le profil choisi. Paramètres de jeu (hypothèses) ; aucun profil ne garantit la victoire.
 */
export function createPlayerActor(
  difficulty: Difficulty,
  ruleset: Ruleset,
  candidate: CandidateInput,
): Actor {
  const profile = candidate.profilId
    ? ruleset.profilsDeDepart.find((p) => p.id === candidate.profilId)
    : undefined;
  if (candidate.profilId && !profile) {
    throw new GameCreationError(
      'profil_inconnu',
      `Profil de départ inconnu : ${candidate.profilId}`,
    );
  }
  const base = ruleset.jeu.ressourcesInitiales[difficulty];
  const modifiers = profile?.modificateurs ?? {};
  const resources = bounded(ruleset, {
    budgetCentimes: base.budgetCentimes + (modifiers.budgetCentimes ?? 0),
    militants: base.militants + (modifiers.militants ?? 0),
    notoriete: base.notoriete + (modifiers.notoriete ?? 0),
    popularite: base.popularite + (modifiers.popularite ?? 0),
    tempsHeures: ruleset.jeu.tempsHebdomadaireHeures,
  });
  const identity = {
    prenom: (candidate.prenom ?? '').trim(),
    nom: candidate.nom.trim(),
    parti: candidate.parti.trim(),
    positionnement: candidate.positionnement,
    parcours: (candidate.parcours ?? '').trim(),
    nature: 'personnalise' as const,
    profilId: candidate.profilId ?? null,
    personnaliteId: null,
    // Photo choisie par le joueur (phase 13), déjà contrôlée par le schéma de la requête.
    photo: candidate.photo ?? null,
  };
  return {
    id: PLAYER_ACTOR_ID,
    kind: 'joueur',
    label: `Campagne de ${candidateName(identity)}`,
    candidate: identity,
    style: null,
    toleranceRisque: null,
    resources,
    status: 'candidat',
    history: { popularite: [resources.popularite] },
    equipe: ruleset.jeu.equipeJoueur,
    implantation: [],
    objectif: null,
    programme: { propositions: [], revirements: 0 },
    parrainages: emptyParrainages(),
    finances: openingAccount(resources.budgetCentimes, ruleset),
    preparationDebat: 0,
    strategie: null,
  };
}

/**
 * Adversaires fictifs du jeu de règles ; leurs moyens dépendent de la difficulté (§1.3) : budget
 * et, depuis la phase 18, notoriété de départ (moins connus en Découverte, plus en Légende).
 */
export function createOpponents(difficulty: Difficulty, ruleset: Ruleset): Record<string, Actor> {
  const level = ruleset.ia[difficulty];
  const opponents: Record<string, Actor> = {};
  for (const c of ruleset.candidatsFictifs) {
    const resources = bounded(ruleset, {
      ...c.ressources,
      budgetCentimes: Math.round(c.ressources.budgetCentimes * level.multiplicateurBudget),
      notoriete: Math.round(c.ressources.notoriete * level.multiplicateurNotoriete),
      tempsHeures: ruleset.jeu.tempsHebdomadaireHeures,
    });
    opponents[c.id] = {
      id: c.id,
      kind: 'adversaire',
      label: `Campagne de ${c.prenom} ${c.nom}`,
      candidate: {
        prenom: c.prenom,
        nom: c.nom,
        parti: c.parti,
        positionnement: c.positionnement,
        parcours: c.parcours,
        nature: 'fictif',
        profilId: null,
        personnaliteId: null,
        photo: null,
      },
      style: c.style,
      toleranceRisque: c.toleranceRisque,
      resources,
      status: 'candidat',
      history: { popularite: [resources.popularite] },
      equipe: c.equipe,
      implantation: [...c.implantation],
      objectif: c.objectif,
      programme: { propositions: [...c.programme], revirements: 0 },
      parrainages: emptyParrainages(),
      finances: openingAccount(resources.budgetCentimes, ruleset),
      preparationDebat: 0,
      strategie: null,
    };
  }
  return opponents;
}

/** Fiche d'une personnalité réelle du jeu de règles ; erreur si elle n'existe pas. */
export function findPersonality(ruleset: Ruleset, id: string): RealPersonality {
  const personality = ruleset.personnalites.personnalites.find((p) => p.id === id);
  if (!personality) {
    throw new GameCreationError('personnalite_inconnue', `Personnalité inconnue : ${id}`);
  }
  return personality;
}

/**
 * Pression de gestion du joueur selon la difficulté (§1.3) : rapport entre les moyens de
 * départ du niveau choisi et ceux du niveau standard (appliqué aux moyens d'une personnalité).
 */
function playerScale(ruleset: Ruleset, difficulty: Difficulty) {
  const r = ruleset.jeu.ressourcesInitiales;
  const p = ruleset.jeu.promessesInitialesJoueur;
  return {
    budget: r[difficulty].budgetCentimes / r.standard.budgetCentimes,
    militants: r[difficulty].militants / r.standard.militants,
    promesses: p[difficulty] / p.standard,
  };
}

/**
 * Campagne d'une personnalité réelle (phase 5 bis), jouée par le joueur ou par l'IA : moyens de
 * départ selon les niveaux de sa fiche (hypothèses du jeu de règles), position estimée d'après
 * l'enquête CHES, aucun programme prêté par le jeu. Son comportement est simulé.
 */
export function createRealActor(
  personality: RealPersonality,
  difficulty: Difficulty,
  ruleset: Ruleset,
  asPlayer: boolean,
): Actor {
  const params = ruleset.personnalitesReelles;
  const means = params.organisation[personality.moyens.organisation];
  const scale = asPlayer
    ? playerScale(ruleset, difficulty)
    : { budget: ruleset.ia[difficulty].multiplicateurBudget, militants: 1, promesses: 1 };
  const notoriete = params.notoriete[personality.moyens.notoriete - 1]!;
  const resources = bounded(ruleset, {
    budgetCentimes: Math.round(means.budgetCentimes * scale.budget),
    militants: Math.round(means.militants * scale.militants),
    // Adversaire : notoriété de sa fiche, selon le niveau de difficulté (phase 18).
    notoriete: asPlayer
      ? notoriete
      : Math.round(notoriete * ruleset.ia[difficulty].multiplicateurNotoriete),
    popularite: asPlayer
      ? ruleset.jeu.ressourcesInitiales[difficulty].popularite
      : params.popularite,
    tempsHeures: ruleset.jeu.tempsHebdomadaireHeures,
  });
  const identity = {
    prenom: personality.prenom,
    nom: personality.nom,
    parti: personality.parti,
    positionnement: {
      economie: personality.position.economie,
      societe: personality.position.societe,
    },
    parcours: '',
    nature: 'reel' as const,
    profilId: null,
    personnaliteId: personality.id,
    photo: null,
  };
  return {
    id: asPlayer ? PLAYER_ACTOR_ID : personality.id,
    kind: asPlayer ? 'joueur' : 'adversaire',
    label: `Campagne de ${candidateName(identity)}`,
    candidate: identity,
    style: asPlayer ? null : params.style,
    toleranceRisque: asPlayer ? null : params.toleranceRisque,
    resources,
    status: 'candidat',
    history: { popularite: [resources.popularite] },
    equipe: means.equipe,
    implantation: [...personality.implantation.regions],
    objectif: asPlayer ? null : params.objectif,
    programme: { propositions: [], revirements: 0 },
    parrainages: emptyParrainages(),
    finances: openingAccount(resources.budgetCentimes, ruleset),
    preparationDebat: 0,
    strategie: null,
  };
}

/**
 * Promesses de parrainage de départ d'un candidat (jeu de règles, difficulté pour le joueur) ;
 * pour le joueur, à la première présidentielle de la partie, plus celles de l'orientation de son
 * mouvement (phase 15), jamais moins de zéro.
 */
function initialPromiseCount(state: GameState, ruleset: Ruleset, actor: Actor): number {
  const personalityId = actor.candidate.personnaliteId;
  let count: number;
  if (personalityId) {
    const personality = findPersonality(ruleset, personalityId);
    const base = ruleset.personnalitesReelles.organisation[personality.moyens.organisation];
    const scale =
      actor.kind === 'joueur' ? playerScale(ruleset, state.meta.difficulty).promesses : 1;
    count = Math.round(base.promessesInitiales * scale);
  } else {
    count =
      actor.kind === 'joueur'
        ? ruleset.jeu.promessesInitialesJoueur[state.meta.difficulty]
        : (ruleset.candidatsFictifs.find((c) => c.id === actor.id)?.promessesInitiales ?? 0);
  }
  const orientation =
    actor.kind === 'joueur' && state.player.orientation && state.cycle.annee === FIRST_CYCLE.annee
      ? orientationById(ruleset, state.player.orientation)
      : undefined;
  return Math.max(0, count + (orientation?.promesses ?? 0));
}

/**
 * Promesses de parrainage de départ : celles des partis (jeu de règles) et, pour le joueur,
 * selon la difficulté. Attribuées dans l'ordre des identifiants, dans la limite des élus libres,
 * aux seuls candidats en lice (pas à un président sortant inéligible).
 */
export function distributeInitialPromises(state: GameState, ruleset: Ruleset): void {
  for (const id of Object.keys(state.actors).sort(compareStrings)) {
    const actor = state.actors[id]!;
    if (actor.status !== 'candidat') continue;
    const total = initialPromiseCount(state, ruleset, actor);
    actor.parrainages.promesses = initialPromises(state, ruleset, total, actor.implantation);
  }
}

/**
 * Moyens de départ d'un candidat, recalculés comme à la création de la partie (budget,
 * militants, notoriété) : ils dotent chaque candidat au début d'une nouvelle présidentielle
 * (phase 6, P6-08).
 */
export function initialMeans(state: GameState, ruleset: Ruleset, actor: Actor): Resources {
  const { difficulty } = state.meta;
  const personalityId = actor.candidate.personnaliteId;
  if (personalityId) {
    const personality = findPersonality(ruleset, personalityId);
    return createRealActor(personality, difficulty, ruleset, actor.kind === 'joueur').resources;
  }
  if (actor.kind === 'joueur') {
    const { prenom, nom, parti, positionnement, parcours, profilId } = actor.candidate;
    return createPlayerActor(difficulty, ruleset, {
      prenom,
      nom,
      parti,
      positionnement,
      parcours,
      profilId,
    }).resources;
  }
  // Candidat entré lors d'une présidentielle suivante (phase 23) : moyens d'un entrant.
  const entrant = entrantSourceOf(actor);
  if (entrant) return entrantResources(ruleset, entrant);
  return createOpponents(difficulty, ruleset)[actor.id]?.resources ?? actor.resources;
}

export function createGame(input: CreateGameInput, ruleset: Ruleset): GameState {
  if (input.mode === 'candidat_personnalise' && !input.candidate) {
    throw new GameCreationError('candidat_requis', 'Créez votre candidat pour jouer dans ce mode.');
  }
  if (input.mode === 'candidat_reel' && !input.personnaliteId) {
    throw new GameCreationError(
      'personnalite_requise',
      'Choisissez la personnalité que vous incarnez dans ce mode.',
    );
  }
  // Orientation stratégique (phase 15) : seulement pour un candidat du joueur.
  const orientation = input.orientationId
    ? orientationById(ruleset, input.orientationId)
    : undefined;
  if (input.orientationId && !orientation) {
    throw new GameCreationError(
      'orientation_inconnue',
      `Orientation stratégique inconnue : ${input.orientationId}`,
    );
  }
  if (orientation && input.mode === 'observateur') {
    throw new GameCreationError(
      'orientation_sans_candidat',
      'Le mode observateur n’a pas de mouvement à orienter : choisissez un candidat.',
    );
  }
  // Départ « Sondages actuels » (phase 24) : il faut des personnalités réelles en lice.
  const withReal = input.adversaires === 'reels';
  if (input.depart === 'sondages' && !withReal) {
    throw new GameCreationError(
      'depart_sans_personnalites',
      'Le départ « Sondages actuels » demande des personnalités réelles comme adversaires.',
    );
  }
  const depart: Depart = input.depart ?? (withReal ? 'sondages' : 'equitable');
  const scenarioId = input.scenarioId ?? 'standard';
  const scenario = ruleset.scenarios.find((s) => s.id === scenarioId);
  if (!scenario) {
    throw new GameCreationError('scenario_inconnu', `Scénario inconnu : ${scenarioId}`);
  }
  const personality =
    input.mode === 'candidat_reel' ? findPersonality(ruleset, input.personnaliteId!) : null;
  const adversaires: OpponentSet = input.adversaires ?? 'fictifs';

  // Sprint final (phase 27) : la campagne part du départ standard, la pré-campagne est simulée
  // jusqu'au début du sprint du jeu de règles ; la date ne se choisit pas.
  if (input.format === 'sprint' && input.startDate !== undefined) {
    throw new GameCreationError(
      'date_imposee',
      'Le Sprint final commence à la date fixée par le jeu : la date de départ ne se choisit pas.',
    );
  }
  const startDate = input.startDate ?? DEFAULT_START_DATE;
  const civil = parseIsoDate(startDate);
  if (!civil) {
    throw new GameCreationError('date_de_depart_invalide', `Date invalide : ${startDate}`);
  }
  if (isoWeekday(civil) !== 1) {
    throw new GameCreationError(
      'date_de_depart_invalide',
      'La partie avance par semaines : la date de départ doit être un lundi.',
    );
  }
  if (startDate < START_DATE_MIN || startDate > START_DATE_MAX) {
    throw new GameCreationError(
      'date_de_depart_invalide',
      `La date de départ doit être comprise entre le ${START_DATE_MIN} et le ${START_DATE_MAX}.`,
    );
  }

  // Adversaires : fictifs, ou toutes les personnalités réelles sauf celle que le joueur incarne.
  const actors =
    adversaires === 'reels'
      ? Object.fromEntries(
          ruleset.personnalites.personnalites
            .filter((p) => p.id !== personality?.id)
            .map((p) => [p.id, createRealActor(p, input.difficulty, ruleset, false)]),
        )
      : createOpponents(input.difficulty, ruleset);
  if (input.mode === 'candidat_personnalise') {
    actors[PLAYER_ACTOR_ID] = createPlayerActor(input.difficulty, ruleset, input.candidate!);
  } else if (personality) {
    actors[PLAYER_ACTOR_ID] = createRealActor(personality, input.difficulty, ruleset, true);
  }
  // Orientation du mouvement (phase 15) : écarts sur les moyens de départ du joueur (hypothèses).
  const player = actors[PLAYER_ACTOR_ID];
  if (orientation && player) {
    const m = orientation.modificateurs;
    player.resources = bounded(ruleset, {
      ...player.resources,
      budgetCentimes: player.resources.budgetCentimes + (m.budgetCentimes ?? 0),
      militants: player.resources.militants + (m.militants ?? 0),
      notoriete: player.resources.notoriete + (m.notoriete ?? 0),
      popularite: player.resources.popularite + (m.popularite ?? 0),
      jeunesse: player.resources.jeunesse + (m.jeunesse ?? 0),
      dynamique: player.resources.dynamique + (m.dynamique ?? 0),
    });
    player.history = { popularite: [player.resources.popularite] };
    player.finances = openingAccount(player.resources.budgetCentimes, ruleset);
  }
  // Scénario de départ : écarts sur les moyens du joueur et de ses adversaires (hypothèses).
  for (const actor of Object.values(actors)) {
    const modifiers =
      actor.kind === 'joueur' ? scenario.campagne.joueur : scenario.campagne.adversaires;
    if (Object.keys(modifiers).length === 0) continue;
    actor.resources = bounded(ruleset, {
      ...actor.resources,
      budgetCentimes: actor.resources.budgetCentimes + (modifiers.budgetCentimes ?? 0),
      militants: actor.resources.militants + (modifiers.militants ?? 0),
      notoriete: actor.resources.notoriete + (modifiers.notoriete ?? 0),
      popularite: actor.resources.popularite + (modifiers.popularite ?? 0),
    });
    actor.history = { popularite: [actor.resources.popularite] };
    actor.finances = openingAccount(actor.resources.budgetCentimes, ruleset);
  }
  const state: GameState = {
    meta: {
      seed: input.seed,
      week: 0,
      date: startDate,
      startDate,
      phase: 'campagne',
      difficulty: input.difficulty,
      engineVersion: ENGINE_VERSION,
      rulesetVersion: rulesetKey(ruleset),
      saveSchemaVersion: SAVE_SCHEMA_VERSION,
    },
    player: {
      mode: input.mode,
      actorId: input.mode === 'observateur' ? null : PLAYER_ACTOR_ID,
      adversaires,
      orientation: orientation?.id ?? null,
      format: input.format ?? 'complet',
      depart,
    },
    actors,
    scheduled: [],
    pendingDecisions: [],
    eventHistory: {},
    suites: [],
    succession: null,
    socle: null,
    // Phase 25 : implantation de départ de chaque candidat, par département.
    implantation: Object.fromEntries(
      Object.values(actors).map((actor) => [actor.id, startingImplantation(actor, ruleset)]),
    ),
    opinion: null,
    polls: [],
    sondagesBase: {},
    elections: { t1: null, t2: null, consignes: [], debate: null, debateDetail: null },
    calendar: { blockedBy: null, blockedMessage: null },
    campagne: { parrainages: 'modelise', finances: 'complet' },
    medias: null,
    relations: initialRelations(actors),
    alliances: [],
    cycle: { ...FIRST_CYCLE },
    quinquennat: null,
    historique: { presidentielles: [], quinquennats: [] },
    parlement: null,
    economie: null,
    legislatives: null,
    scenario: scenario.id,
    consequences: [],
    numerique: { publications: [], passages: {} },
    debats: { seances: [] },
    negociations: [],
    succes: [],
  };
  distributeInitialPromises(state, ruleset);
  // Phase 24 : socle « Sondages actuels », calibré sur les sondages publiés (cycle 2027).
  if (depart === 'sondages' && state.cycle.annee === ruleset.departSondages.cycle) {
    state.socle = calibrateSocle(state, ruleset);
  }
  return state;
}
