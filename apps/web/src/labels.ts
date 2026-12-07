import type {
  GameFormat,
  AiObjective,
  CandidateStatus,
  DataStatus,
  Depart,
  EconomicIndicator,
  Difficulty,
  FactorSource,
  GameMode,
  GamePhase,
  OpponentSet,
  Poll,
  PositionMethod,
  ReceiptKind,
  RefusalOrigin,
  ResourceKey,
  StrategyPriority,
} from '@r2027/shared';

export const MODE_LABELS: Record<GameMode, string> = {
  candidat_reel: 'Candidat réel',
  candidat_personnalise: 'Candidat personnalisé',
  observateur: 'Observateur',
};

export const OPPONENT_SET_LABELS: Record<OpponentSet, string> = {
  fictifs: 'Adversaires fictifs',
  reels: 'Personnalités réelles',
};

/** Point de départ d'une partie avec des personnalités réelles (phase 24). */
export const DEPART_LABELS: Record<Depart, string> = {
  sondages: 'Sondages actuels',
  equitable: 'Départ équitable',
};

/** Étiquette fixe du départ « Sondages actuels » (phase 24). */
export const DEPART_SONDAGES_NOTICE =
  'Simulation : point de départ issu des sondages publiés, la suite est simulée';

/** Méthode de placement d'une personnalité réelle sur les axes (enquête d'experts CHES). */
export const POSITION_METHOD_LABELS: Record<PositionMethod, string> = {
  parti: 'position estimée de son parti',
  parti_soutien: 'position estimée du parti qui soutient sa candidature',
  ancien_parti: 'hypothèse : position d’un ancien parti',
  famille: 'hypothèse : moyenne de sa famille politique',
  sans_parti: 'hypothèse : sans parti, milieu de l’échelle du jeu',
};

/** Format de la partie (phase 20). */
export const FORMAT_LABELS: Record<GameFormat, string> = {
  complet: 'Complet',
  court: 'Court',
  sprint: 'Sprint final',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  decouverte: 'Découverte',
  accessible: 'Accessible',
  standard: 'Standard',
  expert: 'Expert',
  legende: 'Légende',
};

/** Niveaux de difficulté (phase 18) : un mot sur la tuile, une phrase en tête de la fiche. */
export const DIFFICULTY_TAGLINES: Record<Difficulty, string> = {
  decouverte: 'Pour apprendre',
  accessible: 'Indulgent',
  standard: 'Recommandé',
  expert: 'Exigeant',
  legende: 'Sans filet',
};

export const DIFFICULTY_DESCRIPTIONS: Record<Difficulty, string> = {
  decouverte:
    'Pour découvrir le jeu : des moyens confortables face à des adversaires plus discrets.',
  accessible: 'Une campagne indulgente : adversaires moins efficaces, gestion plus souple.',
  standard: 'L’équilibre recommandé : la campagne telle que le jeu l’a pensée.',
  expert: 'Adversaires redoutables, ressources plus contraintes.',
  legende:
    'Sans filet : des moyens maigres, des adversaires impitoyables et plus connus au départ.',
};

export const PHASE_LABELS: Record<GamePhase, string> = {
  campagne: 'Campagne présidentielle',
  entre_deux_tours: 'Entre-deux-tours',
  presidence: 'Présidence',
  legislatives: 'Législatives',
  bilan: 'Bilan',
};

const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' });
const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

/** Date de jeu ISO (AAAA-MM-JJ) → « lundi 28 septembre 2026 ». */
export function formatGameDate(iso: string): string {
  return longDate.format(new Date(`${iso}T00:00:00Z`));
}

/** Horodatage réel (création, mise à jour). */
export function formatTimestamp(iso: string): string {
  return dateTime.format(new Date(iso));
}

// --- Ressources, facteurs et statuts des données (phase 2) ---

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  budgetCentimes: 'Budget',
  tempsHeures: 'Temps disponible',
  militants: 'Militants',
  notoriete: 'Notoriété',
  popularite: 'Popularité',
  jeunesse: 'Jeunesse (18-34 ans)',
  dynamique: 'Dynamique (buzz)',
};

const euros = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
const integer = new Intl.NumberFormat('fr-FR');
const twoDecimals = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Valeur d'une ressource dans son unité d'affichage (les valeurs internes sont entières). */
export function formatResource(resource: ResourceKey, value: number): string {
  switch (resource) {
    case 'budgetCentimes':
      return euros.format(value / 100);
    case 'tempsHeures':
      return `${integer.format(value)} h`;
    case 'militants':
      return integer.format(value);
    case 'notoriete':
    case 'popularite':
    case 'jeunesse':
    case 'dynamique':
      return `${twoDecimals.format(value / 100)} %`;
  }
}

/** Variation signée : « −30 000 € », « +0,45 pt », « +12 ». */
export function formatDelta(resource: ResourceKey, delta: number): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '±';
  const magnitude = Math.abs(delta);
  switch (resource) {
    case 'budgetCentimes':
      return `${sign}${euros.format(magnitude / 100)}`;
    case 'tempsHeures':
      return `${sign}${integer.format(magnitude)} h`;
    case 'militants':
      return `${sign}${integer.format(magnitude)}`;
    case 'notoriete':
    case 'popularite':
    case 'jeunesse':
    case 'dynamique':
      return `${sign}${twoDecimals.format(magnitude / 100)} pt`;
  }
}

export const DATA_STATUS_LABELS: Record<DataStatus, string> = {
  officiel: 'officielle',
  annonce: 'annoncée, décret non publié',
  deduit: 'déduite d’une règle',
  estimation: 'estimation',
  hypothese: 'hypothèse de jeu',
};

export const FACTOR_SOURCE_LABELS: Record<FactorSource, string> = {
  action: 'Action',
  risque: 'Aléa d’action',
  evenement: 'Événement',
  decision: 'Décision',
  differe: 'Effet différé',
  opinion: 'Dynamique de l’opinion',
  calendrier: 'Calendrier',
  limite: 'Borne',
  durable: 'Conséquence durable',
  debat: 'Débat télévisé',
};

export const PORTEE_LABELS = { locale: 'locale', regionale: 'régionale', nationale: 'nationale' };

export const JOURNAL_TYPE_LABELS: Record<string, string> = {
  semaine_resolue: 'Semaine résolue',
  partie_creee: 'Partie créée',
  partie_importee: 'Partie importée',
  sauvegarde_creee: 'Sauvegarde manuelle',
  sauvegarde_restauree: 'Sauvegarde restaurée',
  migration_de_sauvegarde: 'Migration du format de sauvegarde',
  precampagne_simulee: 'Pré-campagne simulée (Sprint final)',
};

// --- Élection (phase 3) ---

export const CANDIDATE_STATUS_LABELS: Record<CandidateStatus, string> = {
  candidat: 'En campagne',
  qualifie: 'Qualifié(e) au second tour',
  elimine: 'Éliminé(e)',
  elu: 'Élu(e)',
  battu: 'Battu(e) au second tour',
  ecarte: 'Écarté(e) : parrainages insuffisants',
  retire: 'Retiré(e) : ralliement',
  ineligible: 'Inéligible : deux mandats consécutifs (Constitution, art. 6)',
};

// --- Campagne (phase 5) ---

export const RECEIPT_LABELS: Record<ReceiptKind, string> = {
  parti: 'Contribution du parti',
  apportPersonnel: 'Apport personnel du candidat',
  dons: 'Dons de personnes physiques',
  emprunts: 'Emprunts bancaires',
  avance: 'Avance forfaitaire de l’État',
  autres: 'Autres recettes',
};

export const REFUSAL_LABELS: Record<RefusalOrigin, string> = {
  personne_morale: 'Don d’une personne morale',
  depassement: 'Part au-delà du maximum légal',
  especes: 'Espèces au-delà du seuil',
};

export const PRIORITY_LABELS: Record<StrategyPriority, string> = {
  parrainages: 'Parrainages',
  financement: 'Financement',
  notoriete: 'Notoriété',
  popularite: 'Conquête d’électeurs',
  mobilisation: 'Mobilisation',
  debat: 'Préparation du débat',
};

export const OBJECTIVE_LABELS: Record<AiObjective, string> = {
  victoire: 'Gagner l’élection',
  qualification: 'Se qualifier au second tour',
  visibilite: 'Faire entendre ses idées',
};

export const CONFIDENCE_LABELS = {
  faible: 'faible',
  moyenne: 'moyenne',
  elevee: 'élevée',
} as const;

/** Montant en centimes → « 1 234 567 € ». */
export function formatEuros(centimes: number): string {
  return euros.format(centimes / 100);
}

/** Millions d'euros (estimation de jeu) → « 2,5 Md€ / an », « 300 M€ / an », « économie de 3 Md€ ». */
export function formatAnnualCost(millions: number): string {
  const magnitude = Math.abs(millions);
  const text =
    magnitude >= 1_000
      ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(magnitude / 1_000)} Md€`
      : `${integer.format(magnitude)} M€`;
  if (millions < 0) return `économie de ${text} par an`;
  return millions === 0 ? 'sans coût budgétaire' : `${text} par an`;
}

export const POLL_KIND_LABELS: Record<Poll['kind'], string> = {
  intentions_t1: 'Intentions de vote au premier tour',
  intentions_t2: 'Intentions de vote au second tour',
  popularite: 'Cote de popularité',
};

/**
 * Facteurs du modèle d'opinion, tels qu'expliqués au joueur (phase 11) : chaque libellé du
 * moteur renvoie aux faits qui le font bouger. Les libellés absents (ralliements, consignes,
 * débats, reste de la décomposition) s'affichent tels quels.
 */
export const POLL_FACTOR_LABELS: Record<string, string> = {
  Popularité: 'Popularité (actions, événements, crises)',
  Notoriété: 'Notoriété (déplacements, médias, meetings)',
  'Dynamique de campagne': 'Dynamique (pente de la popularité sur trois semaines)',
  Médias: 'Couverture médiatique de la semaine',
  Programme: 'Programme publié',
  Crédibilité: 'Crédibilité du chiffrage',
  'Proximité idéologique': 'Proximité idéologique',
  Incertitude: 'Aléa de l’opinion (simulé, amorti sur 12 semaines)',
};

export function pollFactorLabel(label: string): string {
  return POLL_FACTOR_LABELS[label] ?? label;
}

/** Familles d'événements de campagne (phase 11). */
export const EVENT_FAMILY_LABELS = {
  'fait-divers': 'Fait divers',
  polemique: 'Polémique',
  opportunite: 'Opportunité',
  'vie-de-campagne': 'Vie de campagne',
  'coup-adversaire': 'Coup adverse',
} as const;

/**
 * Niveau d'un passage dans les médias (phase 11) : un passage décevant rapporte moins que
 * l'effet attendu ; sous le seuil d'incident, l'aléa de l'action se produit en plus.
 */
export const PRESTATION_LABELS = {
  reussie: 'Passage réussi',
  correcte: 'Passage correct',
  ratee: 'Passage décevant',
} as const;

export const POSTURE_LABELS = {
  offensive: 'offensive',
  pedagogique: 'pédagogique',
  rassembleuse: 'rassembleuse',
} as const;

/** Score ou raison d'un passage : « +12 », « −8 », « 0 ». */
export function formatPoints(value: number): string {
  return value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0';
}

/** Variation d'un sondage à l'autre, en centièmes de point → « +1,20 pt », « stable », « — ». */
export function formatPollDelta(variation: number | null): string {
  if (variation === null) return '—';
  return variation === 0 ? 'stable' : formatDelta('popularite', variation);
}

/** Part en centièmes de point (0 à 10 000) → « 23,45 % ». */
export function formatShare(value: number): string {
  return `${twoDecimals.format(value / 100)} %`;
}

/** Part d'un total entier → « 23,45 % » (deux décimales, arrondi). */
export function formatRatio(part: number, total: number): string {
  return total > 0 ? formatShare(Math.round((part * 10_000) / total)) : '—';
}

/** Nombre entier avec séparateurs français : « 48 752 339 ». */
export function formatCount(value: number): string {
  return integer.format(value);
}

/** Axe économique (−100 gauche … +100 droite) et sociétal (−100 progressiste … +100 conservateur). */
export function describePosition(position: { economie: number; societe: number }): string {
  const axis = (value: number, left: string, right: string) =>
    value === 0 ? 'centre' : `${value < 0 ? left : right} ${Math.abs(value)}`;
  return `économie : ${axis(position.economie, 'gauche', 'droite')} · société : ${axis(position.societe, 'progressiste', 'conservateur')}`;
}

/** Indicateurs économiques (phase 6) : libellé et unité d'affichage. */
export const INDICATOR_LABELS: Record<EconomicIndicator, { label: string; unit: string }> = {
  croissance: { label: 'Croissance du PIB (sur un an)', unit: ' %' },
  inflation: { label: 'Inflation (sur un an)', unit: ' %' },
  chomage: { label: 'Taux de chômage', unit: ' %' },
  deficit: { label: 'Solde public', unit: ' % du PIB' },
  dette: { label: 'Dette publique', unit: ' % du PIB' },
  pouvoirAchat: { label: 'Pouvoir d’achat (indice 100 au début du quinquennat)', unit: '' },
  confiance: { label: 'Confiance des ménages (moyenne de long terme : 100)', unit: '' },
  tensions: { label: 'Tensions sociales (indicateur de jeu, 0 à 100)', unit: '' },
};

const centiemes = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Valeur d'un indicateur (centièmes) avec son unité : « 8,30 % », « −5,00 % du PIB ». */
export function formatIndicator(indicator: EconomicIndicator, value: number): string {
  return `${centiemes.format(value / 100).replace('-', '−')}${INDICATOR_LABELS[indicator].unit}`;
}

/** Variation signée d'un indicateur : « +0,12 », « −0,05 ». */
export function formatIndicatorDelta(value: number): string {
  const text = centiemes.format(Math.abs(value) / 100);
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}
