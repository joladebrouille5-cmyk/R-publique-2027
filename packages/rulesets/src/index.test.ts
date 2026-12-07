import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addDays,
  daysFromCivil,
  DIFFICULTIES,
  figureExpertise,
  FREE_LICENSES,
  isoWeekday,
  parseIsoDate,
  QAG_CONTEXTS,
  QAG_THEME_CATEGORIES,
  RulesetSchema,
  sprintWeeks,
  type Ruleset,
} from '@r2027/shared';
import { describe, expect, it } from 'vitest';
import { CURRENT_RULESET_KEY, getRuleset, listRulesetKeys, UnknownRulesetError } from './index';
import assemblee from './assemblee-2026.json';
import economieReelle from './economie-2026.json';
import figures from './gouvernement-2027.json';
import legislatives2024 from './legislatives-2024.json';
import mediasReels from './medias-2027.json';
import personnalites from './personnalites-2027.json';
import raw from './presidentielle-2027.json';
import sondagesReels from './sondages-2027.json';

/** Jeu de règles complet (base + données importées), copié pour les tests de rejet. */
const full = () =>
  JSON.parse(
    JSON.stringify({
      ...raw,
      personnalites,
      figures,
      mediasReels,
      assemblee,
      economieReelle,
      legislatives2024,
      sondagesReels,
    }),
  ) as typeof raw & {
    personnalites: typeof personnalites;
    figures: typeof figures;
    mediasReels: typeof mediasReels;
    assemblee: typeof assemblee;
    economieReelle: typeof economieReelle;
    legislatives2024: typeof legislatives2024;
  };

const ruleset = getRuleset(CURRENT_RULESET_KEY);
const date = (id: string) =>
  [...ruleset.calendrier.scrutins, ...ruleset.calendrier.echeances].find((d) => d.id === id)!.date;
const weekday = (iso: string) => isoWeekday(parseIsoDate(iso)!);

describe('jeu de règles presidentielle-2027', () => {
  it('est valide et enregistré sous sa clé', () => {
    expect(listRulesetKeys()).toContain(CURRENT_RULESET_KEY);
    expect(() => getRuleset('inexistant@0.0.0')).toThrow(UnknownRulesetError);
  });

  it('a un premier tour un dimanche et un second tour 14 jours plus tard', () => {
    const t1 = date('presidentielle-2027-t1');
    expect(weekday(t1)).toBe(7);
    expect(date('presidentielle-2027-t2')).toBe(addDays(t1, 14));
  });

  it('déduit correctement les échéances de leur règle (guide CNCCFP)', () => {
    const t1 = date('presidentielle-2027-t1');
    // Sixième vendredi précédant le premier tour : le vendredi précédant est t1 − 2 jours.
    expect(date('presentation-candidatures')).toBe(addDays(t1, -2 - 5 * 7));
    // Onzième vendredi suivant le premier tour : le premier vendredi suivant est t1 + 5 jours.
    expect(date('depot-comptes-campagne')).toBe(addDays(t1, 5 + 10 * 7));
    for (const id of ['presentation-candidatures', 'depot-comptes-campagne']) {
      expect(weekday(date(id))).toBe(5);
    }
  });

  it('étiquette chaque donnée avec un statut et une source', () => {
    for (const item of ruleset.calendrier.scrutins) expect(item.statut).not.toBe('hypothese');
    for (const item of [...ruleset.calendrier.scrutins, ...ruleset.calendrier.echeances]) {
      expect(ruleset.sources[item.sourceId]).toBeDefined();
    }
    // Échéances supposées : l'ouverture des présentations, liée à un décret non encore publié,
    // les débats télévisés (phase 10), hypothèses du jeu, et l'ouverture de la campagne officielle
    // (phase 20 : précédent de 2022, date officielle fixée par décret).
    const assumed = ruleset.calendrier.echeances.filter((e) => e.statut === 'hypothese');
    expect(assumed.map((e) => e.id).sort()).toEqual(
      [
        'debat-t1-principaux',
        'debat-t1-tous',
        'debat-t2',
        'ouverture-campagne-officielle',
        'ouverture-presentations',
      ].sort(),
    );
    for (const e of assumed.filter((x) => x.id !== 'ouverture-campagne-officielle'))
      expect(e.sourceId).toBe('conception-du-jeu');
    // Deux semaines avant le premier tour, un lundi, comme le 28 mars 2022 pour le 10 avril.
    const official = assumed.find((e) => e.id === 'ouverture-campagne-officielle')!;
    expect(official).toMatchObject({
      sourceId: 'wikipedia-presidentielle-2022',
      date: '2027-04-05',
    });
    expect(weekday(official.date)).toBe(1);
    expect(daysFromCivil(parseIsoDate(date('presidentielle-2027-t1'))!)).toBe(
      daysFromCivil(parseIsoDate(official.date)!) + 13,
    );
    expect(official.regle).toMatch(/fixée par décret/);
    expect(ruleset.medias.periodeElectorale).toEqual({
      echeanceId: 'ouverture-campagne-officielle',
      sourceId: 'arcom-temps-parole',
    });
    expect(assumed.find((e) => e.id === 'ouverture-presentations')!.regle).toMatch(
      /non encore publié/,
    );
    for (const e of assumed.filter((x) => x.id.startsWith('debat-')))
      expect(e.regle).toMatch(/^Hypothèse du jeu/);
    expect(ruleset.jeu.statut).toBe('hypothese');
    expect(ruleset.sources[ruleset.jeu.sourceId]?.url).toBeNull();
  });

  it('reprend les règles officielles de parrainage et de financement (SOURCES §5 et §6)', () => {
    expect(ruleset.parrainages).toMatchObject({
      statut: 'officiel',
      seuil: 500,
      departementsMin: 30,
      partMaxParDepartement: 0.1,
      clotureEcheanceId: 'presentation-candidatures',
    });
    expect(ruleset.finances).toMatchObject({
      statut: 'officiel',
      sourceId: 'cnccfp-guide-2027',
      plafondT1Centimes: 1_685_100_000,
      plafondT2Centimes: 2_250_900_000,
      donMaxCentimes: 460_000,
      donEspecesMaxCentimes: 15_000,
      avanceForfaitaireCentimes: 20_000_000,
      remboursement: { seuilExprimes: 0.05, tauxSousSeuil: 0.0475, tauxAuDessus: 0.475 },
    });
    const reservoir = Object.values(ruleset.parrainages.reservoir.departements);
    expect(reservoir).toHaveLength(101);
    expect(reservoir.reduce((sum, d) => sum + d.elus, 0)).toBe(34_875);
    expect(ruleset.parrainages.reservoir.statut).toBe('estimation');
  });

  it('couvre les 17 domaines du programme, avec des estimations étiquetées', () => {
    expect(ruleset.programme.statut).toBe('hypothese');
    expect(ruleset.programme.domaines).toHaveLength(17);
    for (const domaine of ruleset.programme.domaines) {
      expect(ruleset.programme.propositions.some((p) => p.domaine === domaine.id)).toBe(true);
    }
  });

  it('refuse un programme incohérent et une incompatibilité non réciproque', () => {
    expect(RulesetSchema.safeParse(full()).success).toBe(true);
    const missingDependency = full();
    missingDependency.candidatsFictifs[0]!.programme = ['emploi-garantie-emploi'];
    expect(RulesetSchema.safeParse(missingDependency).success).toBe(false);

    const oneWay = full();
    oneWay.programme.propositions.find((p) => p.id === 'ret-age-60')!.incompatibilites = [];
    expect(RulesetSchema.safeParse(oneWay).success).toBe(false);
  });

  it('refuse les références croisées incohérentes', () => {
    const broken = full();
    broken.calendrier.scrutins[0]!.sourceId = 'source-absente';
    expect(RulesetSchema.safeParse(broken).success).toBe(false);

    const badChoice = full();
    const event = badChoice.evenements.find((e) => e.choix.length > 0)!;
    event.choixParDefaut = 'choix-absent';
    expect(RulesetSchema.safeParse(badChoice).success).toBe(false);

    const duplicate = full();
    duplicate.actions.push(duplicate.actions[0]!);
    expect(RulesetSchema.safeParse(duplicate).success).toBe(false);
  });

  it('ne contient que des événements fictifs', () => {
    for (const event of ruleset.evenements) expect(event.nature).toBe('fictif');
  });

  it('verrouille Légende et le scénario d’outsider jusqu’à une victoire ; défi jamais verrouillé (phase 20)', () => {
    const { progression } = ruleset;
    expect(progression.statut).toBe('hypothese');
    expect(progression.deblocages.map((d) => [d.difficulte ?? d.scenarioId, d.victoires])).toEqual([
      ['legende', 1],
      ['outsider', 1],
    ]);
    expect(progression.defi).toEqual({
      difficulte: 'standard',
      format: 'sprint',
      formatsAnterieurs: ['court'],
      scenarioId: 'standard',
    });
    expect(progression.niveaux[0]).toMatchObject({ numero: 1, points: 0 });
    const badScenario = full();
    badScenario.progression.deblocages[1]!.scenarioId = 'absent';
    expect(RulesetSchema.safeParse(badScenario).success).toBe(false);
    const lockedDefi = full();
    lockedDefi.progression.defi.difficulte = 'legende';
    expect(RulesetSchema.safeParse(lockedDefi).success).toBe(false);
  });

  it('enchaîne des événements et prête des coups simulés aux adversaires (phase 20)', () => {
    const chained = ruleset.evenements.filter((e) => e.suites.length > 0);
    expect(chained.length).toBeGreaterThanOrEqual(6);
    // Suites selon le choix du joueur : une même décision peut mener à deux suites opposées.
    const rumeur = ruleset.evenements.find((e) => e.id === 'rumeur-financement')!;
    expect(rumeur.suites.map((f) => f.choix).sort()).toEqual(['dementir', 'transparence']);
    for (const event of ruleset.evenements.filter((e) => e.enSuiteSeulement))
      expect(event.probabiliteHebdomadaire, event.id).toBe(0);
    const coups = ruleset.evenements.filter((e) => e.famille === 'coup-adversaire');
    expect(coups.length).toBeGreaterThan(5);
    for (const coup of coups) {
      expect(coup.adversaire, coup.id).not.toBeNull();
      // Une action simulée du rival, jamais un propos : l'avertissement figure dans le texte.
      expect(coup.description, coup.id).toMatch(/[Cc]oup simulé par le jeu : aucun propos/);
      expect(`${coup.libelle} ${coup.description}`, coup.id).not.toMatch(
        /déclare|affirme|accuse|dénonce|« /,
      );
    }

    const unknown = full();
    unknown.evenements.find((e) => e.id === 'fuite-note')!.suites![0]!.evenement = 'absent';
    expect(RulesetSchema.safeParse(unknown).success).toBe(false);
    const badChoice = full();
    badChoice.evenements.find((e) => e.id === 'fuite-note')!.suites![0]!.choix = 'absent';
    expect(RulesetSchema.safeParse(badChoice).success).toBe(false);
    const orphan = full();
    orphan.evenements.find((e) => e.id === 'fuite-note')!.suites = [];
    expect(RulesetSchema.safeParse(orphan).success).toBe(false);
    const unnamed = full();
    unnamed.evenements.find((e) => e.id === 'tractage-adverse')!.libelle = 'Tractage massif';
    unnamed.evenements.find((e) => e.id === 'tractage-adverse')!.description = 'Sans rival.';
    expect(RulesetSchema.safeParse(unnamed).success).toBe(false);
  });

  it('ne présente que des adversaires et des instituts fictifs, déclarés comme tels', () => {
    for (const candidate of ruleset.candidatsFictifs) {
      expect(candidate.parcours).toMatch(/^Personnage fictif\./);
    }
    for (const institute of ruleset.sondages.instituts)
      expect(institute.libelle).toMatch(/\(fictif\)$/);
  });

  it('ordonne les cinq niveaux de difficulté, de Découverte à Légende (hypothèses)', () => {
    expect(DIFFICULTIES).toEqual(['decouverte', 'accessible', 'standard', 'expert', 'legende']);
    expect(ruleset.ia.statut).toBe('hypothese');
    for (let i = 1; i < DIFFICULTIES.length; i++) {
      const facile = DIFFICULTIES[i - 1]!;
      const dur = DIFFICULTIES[i]!;
      // Le joueur part avec moins à chaque niveau…
      const [avant, apres] = [
        ruleset.jeu.ressourcesInitiales[facile],
        ruleset.jeu.ressourcesInitiales[dur],
      ];
      for (const ressource of ['budgetCentimes', 'militants', 'popularite'] as const)
        expect(apres[ressource]).toBeLessThan(avant[ressource]);
      // … et, phase 24, une notoriété plus faible rapportée à celle de ses adversaires (en
      // Découverte, ceux-ci partent avec la moitié de la leur).
      const relative = (d: (typeof DIFFICULTIES)[number]) =>
        ruleset.jeu.ressourcesInitiales[d].notoriete / ruleset.ia[d].multiplicateurNotoriete;
      expect(relative(dur)).toBeLessThan(relative(facile));
      expect(ruleset.jeu.promessesInitialesJoueur[dur]).toBeLessThan(
        ruleset.jeu.promessesInitialesJoueur[facile],
      );
      // … et ses adversaires sont plus riches, plus actifs, plus précis et jamais moins connus.
      const [ia, iaDur] = [ruleset.ia[facile], ruleset.ia[dur]];
      expect(iaDur.multiplicateurBudget).toBeGreaterThan(ia.multiplicateurBudget);
      expect(iaDur.multiplicateurNotoriete).toBeGreaterThanOrEqual(ia.multiplicateurNotoriete);
      expect(iaDur.actionsParSemaine).toBeGreaterThan(ia.actionsParSemaine);
      expect(iaDur.temperature).toBeLessThan(ia.temperature);
      expect(ruleset.debats.ia.difficulte[dur]).toBeGreaterThan(
        ruleset.debats.ia.difficulte[facile],
      );
    }
    // Phase 24 : moyens du joueur recalés au banc d'équilibrage (docs/equilibrage).
    expect(ruleset.jeu.ressourcesInitiales.standard).toEqual({
      budgetCentimes: 800_000_000,
      militants: 1500,
      notoriete: 6000,
      popularite: 3600,
    });
    for (const niveau of ['accessible', 'standard', 'expert'] as const)
      expect(ruleset.ia[niveau].multiplicateurNotoriete).toBe(1);
    expect(ruleset.ia.expert).toEqual({
      multiplicateurBudget: 1.4,
      multiplicateurNotoriete: 1,
      actionsParSemaine: 4,
      temperature: 0.3,
    });
  });

  it('reprend les inscrits proclamés en 2022, étiquetés comme estimation pour 2027', () => {
    // Décision n° 2022-197 PDR (docs/SOURCES.md §3.2) : 48 752 339 inscrits au second tour.
    expect(ruleset.electorat.inscrits).toMatchObject({
      valeur: 48_752_339,
      statut: 'estimation',
      sourceId: 'cc-2022-197-pdr',
    });
    expect(ruleset.electorat.statutGroupes).toBe('hypothese');
    expect(ruleset.modele.statut).toBe('hypothese');
  });
});

describe('personnalités réelles (phase 5 bis)', () => {
  const list = ruleset.personnalites.personnalites;
  const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public');

  it('a l’empreinte déclarée par le jeu de règles : une réimportation impose une nouvelle version', () => {
    const hash = createHash('sha256').update(JSON.stringify(personnalites)).digest('hex');
    expect(ruleset.personnalitesReelles.empreinte).toBe(hash);
    expect(ruleset.personnalitesReelles.statut).toBe('hypothese');
  });

  it('retient les candidatures décidées le 21/10/2026, et liste les autres avec leur motif', () => {
    expect(list.map((p) => p.id)).toEqual([
      'reel-arthaud',
      'reel-asselineau',
      'reel-attal',
      'reel-becht',
      'reel-bertrand',
      'reel-bouamrane',
      'reel-dupont-aignan',
      'reel-glucksmann',
      'reel-le-pen',
      'reel-lisnard',
      'reel-melenchon',
      'reel-philippe',
      'reel-retailleau',
      'reel-roussel',
      'reel-ruffin',
      'reel-tondelier',
      'reel-zemmour',
      // Phase 25 ter : ajout à la main (candidature du 9 novembre 2026), après les fiches importées.
      'reel-riner',
    ]);
    expect(ruleset.personnalites.nonIntegrees.length).toBeGreaterThan(0);
    for (const n of ruleset.personnalites.nonIntegrees) expect(n.motif).toMatch(/CHES/);
  });

  it('source chaque fiche : candidature datée, position étiquetée, sources importées avec empreinte', () => {
    for (const p of list) {
      expect(p.candidature.source.url).toMatch(/^https:\/\//);
      // Fiches importées : candidature antérieure à la vérification ; ajout à la main de la phase
      // 25 ter : candidature du 9 novembre 2026, ajoutée le 10.
      expect(
        p.candidature.date <=
          (p.id === 'reel-riner' ? '2026-11-10' : ruleset.personnalites.verifieLe),
      ).toBe(true);
      expect(p.position.statut).toBe(
        p.position.methode === 'parti' || p.position.methode === 'parti_soutien'
          ? 'estimation'
          : 'hypothese',
      );
      expect(p.position.detail.length).toBeGreaterThan(10);
    }
    const ids = ruleset.personnalites.sources.map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining(['wikipedia-candidatures-2027', 'ches-2024', 'wikidata-partis']),
    );
  });

  it('ne reprend que des photos sous licence libre, créditées, présentes et sans fichier orphelin', () => {
    const files = new Set<string>();
    for (const p of list) {
      if (p.photo) {
        expect(p.photo.licence).toMatch(FREE_LICENSES);
        expect(p.photo.auteur.length).toBeGreaterThan(0);
        expect(existsSync(join(PUBLIC, p.photo.fichier))).toBe(true);
        files.add(p.photo.fichier.split('/')[1]!);
      } else {
        expect(p.photoAbsente).toMatch(/\S/);
      }
    }
    expect(new Set(readdirSync(join(PUBLIC, 'personnalites')))).toEqual(files);
  });

  it('refuse une fiche sans source de candidature ou avec une licence non libre', () => {
    const noSource = full();
    (noSource.personnalites.personnalites[0]!.candidature as { source: unknown }).source = null;
    expect(RulesetSchema.safeParse(noSource).success).toBe(false);
    const nonFree = full();
    nonFree.personnalites.personnalites.find((p) => p.photo)!.photo!.licence = 'CC BY-NC 4.0';
    expect(RulesetSchema.safeParse(nonFree).success).toBe(false);
  });
});

describe('figures nominables au gouvernement (phase 11)', () => {
  const list = ruleset.figures.figures;
  const equipe = ruleset.quinquennat.equipe;
  const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public');

  it('a l’empreinte déclarée par le jeu de règles : une réimportation impose une nouvelle version', () => {
    const hash = createHash('sha256').update(JSON.stringify(figures)).digest('hex');
    expect(equipe.empreinte).toBe(hash);
    expect(equipe.fichier).toBe('gouvernement-2027.json');
    expect(equipe.statut).toBe('hypothese');
  });

  it('propose les figures demandées et d’autres partis, sans doublon avec les candidats', () => {
    const ids = list.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(['figure-bardella', 'figure-tanguy']));
    // Au moins une figure pour chacun des grands partis cités par l'utilisateur.
    for (const groupe of ['rn', 'lfi-nfp', 'epr', 'soc', 'dr', 'ecos', 'dem'])
      expect(list.some((f) => f.groupe === groupe)).toBe(true);
    const candidates = new Set(
      ruleset.personnalites.personnalites.map((p) => `${p.prenom} ${p.nom}`.toLowerCase()),
    );
    for (const f of list) expect(candidates.has(`${f.prenom} ${f.nom}`.toLowerCase())).toBe(false);
  });

  it('source chaque fiche : révision de l’article, identifiant Wikidata, fonctions datées', () => {
    for (const f of list) {
      expect(f.article).toMatch(
        /^https:\/\/fr\.wikipedia\.org\/w\/index\.php\?title=.+&oldid=\d+$/,
      );
      expect(f.wikidata).toMatch(/^Q\d+$/);
      expect(f.fonctions.length).toBeGreaterThan(0);
      expect(f.position.detail.length).toBeGreaterThan(10);
      expect(f.position.statut).toBe(f.position.methode === 'parti' ? 'estimation' : 'hypothese');
    }
    expect(ruleset.figures.sources.map((s) => s.id)).toEqual(
      expect.arrayContaining(['wikipedia-figures', 'wikidata-figures', 'ches-2024']),
    );
  });

  it('estime la compétence comme la somme de ses facteurs, étiquetée « estimation »', () => {
    for (const f of list) {
      const sum = f.competence.facteurs.reduce((s, x) => s + x.valeur, 0);
      expect(Math.round(sum * 100) / 100).toBe(f.competence.valeur);
      expect(f.competence.statut).toBe('estimation');
      expect(f.competence.valeur).toBeGreaterThanOrEqual(0.3);
      expect(f.competence.valeur).toBeLessThanOrEqual(0.9);
    }
    // Un ancien Premier ministre est au moins aussi compétent que toute autre figure (méthode).
    const pms = list.filter((f) => f.fonctions.some((x) => x.nature === 'premier-ministre'));
    expect(pms.length).toBeGreaterThan(0);
    for (const pm of pms) expect(pm.notoriete.niveau).toBe(3);
  });

  it('ne prête aucun propos ni aucune citation : seulement des fonctions et des faits', () => {
    for (const f of list) {
      expect(Object.keys(f).sort()).toEqual(
        [
          'article',
          'competence',
          'fonctions',
          'groupe',
          'id',
          'nom',
          'notoriete',
          'parti',
          'photo',
          'photoAbsente',
          'position',
          'prenom',
          'wikidata',
        ].sort(),
      );
      const texts = [
        ...f.fonctions.map((x) => x.libelle),
        f.notoriete.motif,
        ...f.competence.facteurs.map((x) => x.libelle),
      ];
      for (const text of texts) {
        expect(text).not.toMatch(/[«»“”"]/);
        expect(text).not.toMatch(
          /\b(déclare|a déclaré|affirme|estime que|selon lui|selon elle)\b/i,
        );
      }
    }
  });

  it('ne reprend que des photos sous licence libre, créditées, présentes et sans fichier orphelin', () => {
    const files = new Set<string>();
    for (const f of list) {
      if (f.photo) {
        expect(f.photo.licence).toMatch(FREE_LICENSES);
        expect(f.photo.auteur.length).toBeGreaterThan(0);
        expect(existsSync(join(PUBLIC, f.photo.fichier))).toBe(true);
        files.add(f.photo.fichier.split('/')[1]!);
      } else expect(f.photoAbsente).toMatch(/\S/);
    }
    expect(new Set(readdirSync(join(PUBLIC, 'gouvernement')))).toEqual(files);
  });

  it('associe figures et candidats réels à des groupes existants, et chaque crise à un poste', () => {
    const groups = new Set(ruleset.assemblee.groupes.map((g) => g.id));
    for (const f of list) if (f.groupe) expect(groups.has(f.groupe)).toBe(true);
    for (const r of ruleset.figures.rattachements) expect(groups.has(r.groupe)).toBe(true);
    const posts = new Set(ruleset.quinquennat.postes.map((p) => p.id));
    for (const id of equipe.postesRegaliens) expect(posts.has(id)).toBe(true);
    for (const c of ruleset.crises) if (c.poste) expect(posts.has(c.poste)).toBe(true);
  });

  it('refuse un groupe, un poste régalien ou un poste de crise inconnu', () => {
    const group = full();
    group.figures.figures[0]!.groupe = 'inconnu';
    expect(RulesetSchema.safeParse(group).success).toBe(false);
    const post = full();
    post.quinquennat.equipe.postesRegaliens = ['inconnu'];
    expect(RulesetSchema.safeParse(post).success).toBe(false);
    const crisis = full();
    (crisis.crises[0] as { poste: string | null }).poste = 'inconnu';
    expect(RulesetSchema.safeParse(crisis).success).toBe(false);
  });
});

describe('vivier élargi et expertise ministérielle (phase 14)', () => {
  const list = ruleset.figures.figures;
  const expertise = ruleset.quinquennat.equipe.expertise;

  it('compte au moins 60 personnalités, toutes avec une photo, et publie les fiches écartées', () => {
    expect(list.length).toBeGreaterThanOrEqual(60);
    expect(list.every((f) => f.photo !== null)).toBe(true);
    const ids = new Set(list.map((f) => f.id));
    for (const e of ruleset.figures.ecartees) {
      expect(ids.has(e.id)).toBe(false);
      expect(e.motif).toMatch(/\S/);
    }
    // Chaque photo choisie hors de la première de Wikidata porte le motif de ce choix.
    for (const f of list) if (f.photo?.choix) expect(f.photo.choix.length).toBeGreaterThan(20);
  });

  it('garde toutes les figures des jeux de règles précédents (parties en cours)', () => {
    const ids = new Set(list.map((f) => f.id));
    for (const id of [
      'figure-bardella',
      'figure-tanguy',
      'figure-chenu',
      'figure-ciotti',
      'figure-panot',
      'figure-bompard',
      'figure-coquerel',
      'figure-borne',
      'figure-darmanin',
      'figure-braun-pivet',
      'figure-lecornu',
      'figure-faure',
      'figure-vallaud',
      'figure-delga',
      'figure-wauquiez',
      'figure-pecresse',
      'figure-chatelain',
      'figure-jadot',
      'figure-bayrou',
      'figure-fesneau',
      'figure-estrosi',
      'figure-brossat',
    ])
      expect(ids.has(id)).toBe(true);
  });

  it('donne une table d’expertise pour chaque ministère, et des experts pour chacun', () => {
    const posts = ruleset.quinquennat.postes.map((p) => p.id);
    expect(expertise.postes.map((e) => e.posteId).sort()).toEqual([...posts].sort());
    expect(expertise.secretaireEtat).toBeLessThan(expertise.ministre);
    expect(expertise.plafond).toBeLessThanOrEqual(1);
    for (const posteId of posts) {
      const experts = list.filter((f) =>
        figureExpertise(f, expertise).some((e) => e.posteId === posteId),
      );
      expect(experts.length, posteId).toBeGreaterThan(0);
    }
  });

  it('refuse une table d’expertise sur un poste inconnu ou en double', () => {
    const unknown = full();
    unknown.quinquennat.equipe.expertise.postes[0]!.posteId = 'inconnu';
    expect(RulesetSchema.safeParse(unknown).success).toBe(false);
    const twice = full();
    twice.quinquennat.equipe.expertise.postes.push(twice.quinquennat.equipe.expertise.postes[0]!);
    expect(RulesetSchema.safeParse(twice).success).toBe(false);
  });
});

describe('médias réels (phase 5 ter)', () => {
  const media = ruleset.mediasReels;
  const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public');

  it('a l’empreinte déclarée par le jeu de règles : une réimportation impose une nouvelle version', () => {
    const hash = createHash('sha256').update(JSON.stringify(mediasReels)).digest('hex');
    expect(ruleset.medias.empreinte).toBe(hash);
    expect(ruleset.medias.statut).toBe('hypothese');
  });

  it('remplace les organes fictifs par des organes réels, chacun avec sa mesure d’audience sourcée', () => {
    const sourceIds = new Set(media.sources.map((s) => s.id));
    expect(media.organes.length).toBeGreaterThanOrEqual(20);
    for (const type of ['television', 'radio', 'presse'] as const) {
      const ofType = media.organes.filter((o) => o.type === type);
      expect(ofType.length).toBeGreaterThan(0);
      const total = ofType.reduce((sum, o) => sum + o.audience.partDuType, 0);
      expect(total).toBeCloseTo(1, 3);
    }
    for (const o of media.organes) {
      expect(sourceIds.has(o.audience.sourceId)).toBe(true);
      expect(o.article).toMatch(
        /^https:\/\/fr\.wikipedia\.org\/w\/index\.php\?title=.+&oldid=\d+$/,
      );
      expect(JSON.stringify(o)).not.toMatch(/fictif/);
    }
    for (const s of media.sources) expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('donne à chaque chaîne et station des temps de parole totalisant 100 %, rien à la presse', () => {
    for (const o of media.organes) {
      if (o.type === 'presse') {
        expect(o.tempsDeParole).toBeNull();
        continue;
      }
      const t = o.tempsDeParole!;
      const total = Object.values(t.parts).reduce((sum, v) => sum + v, t.autres);
      expect(Math.abs(total - 1)).toBeLessThanOrEqual(0.002);
      expect(t.partisSecondes).toBeGreaterThan(0);
    }
    expect(media.periodeArcom.debut < media.periodeArcom.fin).toBe(true);
  });

  it('rattache chaque personnalité réelle à un parti mesuré, ou à l’exposition moyenne avec un motif', () => {
    expect(media.rattachements.map((r) => r.personnaliteId).sort()).toEqual(
      ruleset.personnalites.personnalites.map((p) => p.id).sort(),
    );
    for (const r of media.rattachements) expect(r.motif.length).toBeGreaterThan(5);
  });

  it('présente des émissions réelles avec chaîne et présentateurs sourcés, sans aucun propos', () => {
    expect(media.emissions.length).toBeGreaterThan(0);
    const ids = new Set(media.organes.map((o) => o.id));
    for (const e of media.emissions) {
      expect(ids.has(e.organeId)).toBe(true);
      expect(e.presentateurs.length).toBeGreaterThan(0);
      expect(e.article).toMatch(/&oldid=\d+$/);
      expect(Object.keys(e).sort()).toEqual(
        [
          'article',
          'autresOrganes',
          'diffusion',
          'id',
          'organeId',
          'presentateurs',
          'titre',
        ].sort(),
      );
    }
    expect(ruleset.actions.find((a) => a.id === 'emission-politique')!.cible).toBe('emission');
  });

  it('ne reprend que des logos sous licence libre, crédités, présents et sans fichier orphelin', () => {
    const files = new Set<string>();
    for (const o of media.organes) {
      if (o.logo) {
        expect(o.logo.licence).toMatch(FREE_LICENSES);
        expect(o.logo.auteur.length).toBeGreaterThan(0);
        expect(existsSync(join(PUBLIC, o.logo.fichier))).toBe(true);
        files.add(o.logo.fichier.split('/')[1]!);
      } else {
        expect(o.logoAbsent).toMatch(/\S/);
      }
    }
    expect(new Set(readdirSync(join(PUBLIC, 'medias')))).toEqual(files);
  });

  it('refuse un logo non libre, des parts qui ne font pas 100 % ou une émission sans présentateur', () => {
    const nonFree = full();
    nonFree.mediasReels.organes.find((o) => o.logo)!.logo!.licence = 'Marque déposée';
    expect(RulesetSchema.safeParse(nonFree).success).toBe(false);

    const parts = full();
    const tv = parts.mediasReels.organes.find((o) => o.tempsDeParole)!;
    tv.tempsDeParole!.autres += 0.05;
    expect(RulesetSchema.safeParse(parts).success).toBe(false);

    const noHost = full();
    noHost.mediasReels.emissions[0]!.presentateurs = [];
    expect(RulesetSchema.safeParse(noHost).success).toBe(false);

    const unknownOutlet = full();
    unknownOutlet.mediasReels.emissions[0]!.organeId = 'chaine-inconnue';
    expect(RulesetSchema.safeParse(unknownOutlet).success).toBe(false);

    const pressMeasured = full();
    const press = pressMeasured.mediasReels.organes.find((o) => o.type === 'presse')!;
    (press as { tempsDeParole: unknown }).tempsDeParole = tv.tempsDeParole;
    expect(RulesetSchema.safeParse(pressMeasured).success).toBe(false);
  });
});

describe('réseaux et nouveaux médias (phase 9)', () => {
  const rules = ruleset.numerique;

  it('relie chaque format réel à une action, à des exemples sourcés et à des paramètres étiquetés', () => {
    expect(rules.statut).toBe('hypothese');
    for (const format of rules.formats) {
      expect(ruleset.actions.filter((a) => a.format === format.id)).toHaveLength(1);
      for (const exemple of format.exemples) {
        const source = ruleset.sources[exemple.sourceId]!;
        expect(source.url).toMatch(/^https:\/\/fr\.wikipedia\.org\/w\/index\.php\?.*oldid=\d+/);
        expect(source.consulteLe).not.toBeNull();
      }
    }
    // Chaque action numérique agit sur au moins une des deux jauges, et son risque est déclaré.
    for (const action of ruleset.actions.filter((a) => a.format)) {
      expect(
        action.effets.some((e) => e.ressource === 'jeunesse' || e.ressource === 'dynamique'),
      ).toBe(true);
      expect(action.risque).not.toBeNull();
    }
  });

  it('ne prête aucun propos à une personne réelle : comptes inventés, réactions sans nom', () => {
    const names = [
      ...ruleset.personnalites.personnalites.flatMap((p) => [p.nom, `${p.prenom} ${p.nom}`]),
      ...ruleset.mediasReels.emissions.flatMap((e) => e.presentateurs),
      ...ruleset.candidatsFictifs.map((c) => c.nom),
      ...rules.formats.flatMap((f) => f.exemples.map((e) => e.nom)),
    ].map((n) => n.toLowerCase());
    const partisans = Object.values(rules.reactionsPartisanes).flatMap((p) => [
      ...p.soutien,
      ...p.opposition,
    ]);
    const texts = [
      ...rules.formats.flatMap((f) => Object.values(f.reactions).flat()),
      ...Object.values(rules.reactionsCommunes).flat(),
      ...partisans,
    ];
    for (const text of [...texts, ...rules.comptes]) {
      for (const name of names) expect(text.toLowerCase()).not.toContain(name);
    }
    // Phase 11 : banque massive (plus de 100 modèles), sans doublon ; seul le parti du
    // candidat est inséré, dans les réactions de militants et d'opposants.
    expect(texts.length).toBeGreaterThanOrEqual(100);
    expect(new Set(texts).size).toBe(texts.length);
    expect(rules.comptes.length).toBeGreaterThanOrEqual(40);
    for (const text of texts)
      for (const marker of text.match(/\{[^}]*\}/g) ?? []) expect(marker).toBe('{parti}');
    expect(partisans.every((t) => t.includes('{parti}') || !/[{}]/.test(t))).toBe(true);
  });

  it('refuse une marque inconnue dans les réactions (phase 11)', () => {
    const bad = full();
    bad.numerique.reactionsCommunes.positif = [
      ...bad.numerique.reactionsCommunes.positif,
      'Bravo {candidat} !',
    ];
    expect(RulesetSchema.safeParse(bad).success).toBe(false);
    const badParty = full();
    badParty.numerique.reactionsPartisanes.centre.soutien = [
      ...badParty.numerique.reactionsPartisanes.centre.soutien,
      'Vive {candidat} de {parti}',
    ];
    expect(RulesetSchema.safeParse(badParty).success).toBe(false);
  });

  it('refuse un format sans action, une action d’un format inconnu ou un groupe non pondéré', () => {
    const orphan = full();
    orphan.actions = orphan.actions.filter((a) => a.id !== 'live-twitch');
    expect(RulesetSchema.safeParse(orphan).success).toBe(false);
    const unknown = full();
    (unknown.actions.find((a) => a.id === 'decryptage') as { format?: string }).format = 'absent';
    expect(RulesetSchema.safeParse(unknown).success).toBe(false);
    const weights = full();
    delete (weights.numerique.modele.jeunesse as Record<string, number>)['eloignes'];
    expect(RulesetSchema.safeParse(weights).success).toBe(false);
  });
});

describe('quinquennat (phase 6)', () => {
  const q = ruleset.quinquennat;
  const days = (a: string, b: string) =>
    daysFromCivil(parseIsoDate(b)!) - daysFromCivil(parseIsoDate(a)!);

  it('déduit les dates du mandat de la proclamation de 2022 et de l’article 6', () => {
    expect(q.mandat).toMatchObject({
      dureeAnnees: 5,
      mandatsConsecutifsMax: 2,
      statut: 'officiel',
      sourceId: 'constitution-art-6',
    });
    // Mandat proclamé « à compter du 14 mai 2022 à 0 heure » (décision n° 2022-197 PDR).
    expect(q.investiture).toMatchObject({
      date: '2027-05-14',
      statut: 'deduit',
      sourceId: 'cc-2022-197-pdr',
    });
    expect(q.finMandat).toMatchObject({ date: '2032-05-13', statut: 'deduit' });
    expect(addDays(q.finMandat.date, 1)).toBe(`2032${q.investiture.date.slice(4)}`);
    for (const id of ['constitution-art-6', 'constitution-art-7']) {
      expect(ruleset.sources[id]!.url).toMatch(
        /^https:\/\/fr\.wikipedia\.org\/w\/index\.php\?title=Article_\d_.+&oldid=\d+$/,
      );
      expect(ruleset.sources[id]!.titre).toMatch(/Légifrance non relu/);
    }
  });

  it('place chaque premier tour un dimanche, dans la fenêtre de l’article 7', () => {
    const t1 = date('presidentielle-2027-t1');
    const t2 = date('presidentielle-2027-t2');
    expect(q.cycles.map((c) => [c.annee, c.statut])).toEqual([
      [2032, 'hypothese'],
      [2037, 'hypothese'],
    ]);
    for (const cycle of [{ annee: 2027, decalageSemaines: 0 }, ...q.cycles]) {
      const first = addDays(t1, 7 * cycle.decalageSemaines);
      expect(first.slice(0, 4)).toBe(String(cycle.annee));
      expect(weekday(first)).toBe(7);
      expect(addDays(t2, 7 * cycle.decalageSemaines)).toBe(addDays(first, 14));
      // « Vingt jours au moins et trente-cinq jours au plus avant l'expiration des pouvoirs du
      // président en exercice », qui expirent à la veille du 14 mai à minuit.
      const expiry = `${cycle.annee}${q.investiture.date.slice(4)}`;
      expect(days(first, expiry)).toBeGreaterThanOrEqual(20);
      expect(days(first, expiry)).toBeLessThanOrEqual(35);
    }
  });

  it('ne propose que des profils fictifs déclarés, plus nombreux que les postes', () => {
    expect(q.profils.length).toBeGreaterThan(q.postes.length);
    for (const p of q.profils) {
      expect(p.nature).toBe('fictif');
      expect(p.parcours).toMatch(/^Personnage fictif\./);
    }
    const names = new Set(
      ruleset.personnalites.personnalites.map((p) => `${p.prenom} ${p.nom}`.toLowerCase()),
    );
    for (const p of q.profils) expect(names.has(`${p.prenom} ${p.nom}`.toLowerCase())).toBe(false);
    expect(q.acceptation.statut).toBe('hypothese');
    expect(q.opinion.statut).toBe('hypothese');
  });

  it('refuse une action du président coûteuse, mal ciblée, ou un remaniement absent', () => {
    const costly = full();
    costly.quinquennat.actions[0]!.cout.budgetCentimes = 100;
    expect(RulesetSchema.safeParse(costly).success).toBe(false);
    const media = full();
    (media.quinquennat.actions[0] as { cible: string | null }).cible = 'media';
    expect(RulesetSchema.safeParse(media).success).toBe(false);
    const noReshuffle = full();
    noReshuffle.quinquennat.actions = noReshuffle.quinquennat.actions.filter(
      (a) => !('institution' in a),
    );
    expect(RulesetSchema.safeParse(noReshuffle).success).toBe(false);
    const clash = full();
    clash.quinquennat.actions[0]!.id = clash.actions[0]!.id;
    expect(RulesetSchema.safeParse(clash).success).toBe(false);
  });
});

describe('Assemblée nationale (phase 6)', () => {
  const an = ruleset.assemblee;

  it('a l’empreinte déclarée par le jeu de règles : une réimportation impose une nouvelle version', () => {
    const hash = createHash('sha256').update(JSON.stringify(assemblee)).digest('hex');
    expect(ruleset.parlement.empreinte).toBe(hash);
    expect(ruleset.parlement.fichier).toBe('assemblee-2026.json');
  });

  it('reprend les groupes et sièges de la 17e législature, sans aucun nom de député', () => {
    expect(an.legislature).toBe(17);
    expect(an.groupes.reduce((sum, g) => sum + g.sieges, 0) + an.vacants).toBe(577);
    expect(an.groupes.map((g) => g.sigle)).toEqual(
      expect.arrayContaining(['RN', 'EPR', 'LFI-NFP', 'SOC', 'DR', 'EcoS', 'Dem', 'HOR']),
    );
    for (const g of an.groupes)
      expect(Object.keys(g).sort()).toEqual(
        [
          'ches',
          'id',
          'libelle',
          'nonInscrits',
          'position',
          'positionDetail',
          'positionStatut',
          'sieges',
          'sigle',
        ].sort(),
      );
    const source = an.sources.find((s) => s.id === 'an-deputes-en-exercice')!;
    expect(source.url).toMatch(/^https:\/\/data\.assemblee-nationale\.fr\//);
    expect(source.licence).toMatch(/Licence Ouverte/);
    expect(source.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('positionne chaque groupe d’après CHES (estimation) ou une hypothèse motivée', () => {
    for (const g of an.groupes) {
      expect(g.positionStatut).toBe(g.ches ? 'estimation' : 'hypothese');
      if (g.ches) expect(g.positionDetail).toMatch(/enquête CHES 2024/);
      else expect(g.positionDetail).toMatch(/hypothèse de jeu/);
    }
  });

  it('cite les règles de la Constitution et étiquette les paramètres de jeu', () => {
    const p = ruleset.parlement;
    expect(p.regles).toMatchObject({
      statut: 'officiel',
      sourceIds: ['constitution-art-28', 'constitution-art-45', 'constitution-art-49'],
      signaturesCensure: 0.1,
      autres49_3ParSession: 1,
      moisOuvertureSession: 10,
    });
    for (const id of p.regles.sourceIds) expect(ruleset.sources[id]!.url).toMatch(/oldid=\d+$/);
    for (const block of [p.calendrier, p.vote, p.concessions, p.senat, p.censure, p.reformes])
      expect(block.statut).toBe('hypothese');
    expect(p.vote.seuilOpposition).toBeLessThan(p.vote.seuilSoutien);
  });
});

describe('économie et crises (phase 6)', () => {
  it('a l’empreinte déclarée par le jeu de règles : une réimportation impose une nouvelle version', () => {
    const hash = createHash('sha256').update(JSON.stringify(economieReelle)).digest('hex');
    expect(ruleset.economie.empreinte).toBe(hash);
    expect(ruleset.economie.fichier).toBe('economie-2026.json');
  });

  it('source chaque valeur de départ dans une série de l’Insee, avec sa période et son statut', () => {
    const real = ruleset.economieReelle;
    for (const source of real.sources) {
      expect(source.url).toMatch(/^https:\/\/www\.insee\.fr\/fr\/statistiques\/serie\/\d{9}$/);
      expect(source.titre).toMatch(/^Insee — .+ \(idbank \d{9}\)$/);
      expect(source.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    for (const indicator of Object.values(real.indicateurs)) {
      expect(['estimation', 'deduit']).toContain(indicator.statut);
      expect(indicator.periode.length).toBeGreaterThan(3);
    }
    expect(real.indicateurs.deficit.valeur).toBeLessThan(0);
    expect(real.indicateurs.dette.valeur).toBeGreaterThan(0);
    expect(ruleset.economie.statut).toBe('hypothese');
  });

  it('ne contient que des crises fictives, déclarées comme telles', () => {
    expect(ruleset.crises.length).toBeGreaterThanOrEqual(6);
    for (const crisis of ruleset.crises) {
      expect(crisis.nature).toBe('fictif');
      expect(crisis.description).toMatch(/^Crise fictive inventée pour le jeu\./);
      expect(crisis.choix.map((c) => c.id)).toContain(crisis.choixParDefaut);
    }
    const unknownDefault = full();
    unknownDefault.crises[0]!.choixParDefaut = 'absent';
    expect(RulesetSchema.safeParse(unknownDefault).success).toBe(false);
  });
});

describe('législatives (phase 6)', () => {
  it('a l’empreinte déclarée par le jeu de règles : une réimportation impose une nouvelle version', () => {
    const hash = createHash('sha256').update(JSON.stringify(legislatives2024)).digest('hex');
    expect(ruleset.legislatives.empreinte).toBe(hash);
    expect(ruleset.legislatives.fichier).toBe('legislatives-2024.json');
  });

  it('cite les règles de la Constitution et du code électoral, et étiquette le reste', () => {
    const l = ruleset.legislatives;
    expect(l.regles).toMatchObject({
      statut: 'officiel',
      premierTourInscrits: 0.25,
      qualificationInscrits: 0.125,
      delaiMinJours: 20,
      delaiMaxJours: 40,
      moratoireJours: 365,
      dureeAnnees: 5,
    });
    for (const id of l.regles.sourceIds) expect(ruleset.sources[id]!.url).toMatch(/oldid=\d+$/);
    expect(l.finLegislature).toMatchObject({ date: '2029-06-19', statut: 'deduit' });
    expect(l.echeance.statut).toBe('hypothese');
    expect(weekday(l.echeance.t1)).toBe(7);
    expect(addDays(l.echeance.t1, 7)).toBe(l.echeance.t2);
    expect(l.modele.statut).toBe('hypothese');
    for (const source of ruleset.legislatives2024.sources) {
      expect(source.licence).toMatch(/Licence Ouverte/);
      expect(source.url).toMatch(/^https:\/\/static\.data\.gouv\.fr\//);
    }
  });

  it('rattache chaque nuance de 2024 et chaque groupe de l’Assemblée à un seul bloc', () => {
    const orphan = full();
    orphan.legislatives.blocs[0]!.nuances = orphan.legislatives.blocs[0]!.nuances.filter(
      (n) => n !== 'UG',
    );
    expect(RulesetSchema.safeParse(orphan).success).toBe(false);
    const twice = full();
    twice.legislatives.blocs[1]!.groupes.push('rn');
    expect(RulesetSchema.safeParse(twice).success).toBe(false);
  });
});

describe('contenu approfondi (phase 7)', () => {
  const copy = () => JSON.parse(JSON.stringify(ruleset)) as Ruleset;

  it('propose un scénario de référence neutre et des scénarios fictifs étiquetés', () => {
    const [reference, ...others] = ruleset.scenarios;
    expect(reference).toMatchObject({ id: 'standard', nature: 'reference', statut: 'hypothese' });
    expect(others.length).toBeGreaterThanOrEqual(3);
    for (const scenario of others) {
      expect(scenario.nature).toBe('fictif');
      expect(scenario.description).toMatch(/fictif|fictive/i);
    }
  });

  it('étiquette chaque crise comme fictive et borne ses conséquences durables', () => {
    expect(ruleset.crises.length).toBeGreaterThanOrEqual(14);
    expect(ruleset.evenements.length).toBeGreaterThanOrEqual(12);
    for (const crisis of ruleset.crises) {
      expect(crisis.nature).toBe('fictif');
      expect(crisis.description).toMatch(/^Crise fictive inventée pour le jeu\./);
    }
    const durables = ruleset.crises.flatMap((c) => [c.durable, ...c.choix.map((x) => x.durable)]);
    expect(durables.filter(Boolean).length).toBeGreaterThan(10);
  });

  it('refuse un scénario de référence actif, une fragilité vers une crise inconnue', () => {
    const active = copy();
    active.scenarios[0]!.quinquennat.crises = 2;
    expect(RulesetSchema.safeParse(active).success).toBe(false);
    const unknown = copy();
    unknown.crises[0]!.choix[0]!.durable = {
      libelle: 'Test',
      semaines: 4,
      economie: [],
      popularite: 0,
      vulnerabilites: [{ crise: 'crise-inexistante', multiplicateur: 2 }],
    };
    expect(RulesetSchema.safeParse(unknown).success).toBe(false);
    const twoReferences = copy();
    twoReferences.scenarios[1]!.nature = 'reference';
    expect(RulesetSchema.safeParse(twoReferences).success).toBe(false);
  });

  describe('débats télévisés (phase 10)', () => {
    const { debats } = ruleset;
    const date = (id: string) => ruleset.calendrier.echeances.find((e) => e.id === id)!.date;
    const [t1, t2] = ruleset.calendrier.scrutins.map((s) => s.date) as [string, string];

    it('date les débats du premier tour après la clôture des présentations, avant le vote', () => {
      const closing = date('presentation-candidatures');
      for (const seance of debats.seances) {
        const day = date(seance.echeanceId);
        if (seance.tour === 1) {
          expect(day > closing && day < t1).toBe(true);
        } else {
          expect(day > t1 && day < t2).toBe(true);
          expect(seance.invites.mode).toBe('finalistes');
        }
      }
      expect(debats.seances.filter((s) => s.tour === 1)).toHaveLength(2);
      expect(debats.statut).toBe('hypothese');
    });

    it('n’écrit aucune réplique ni réaction nommant une personnalité réelle ou un candidat', () => {
      const lines = [
        ...Object.values(debats.repliques).flatMap((v) =>
          Array.isArray(v) ? v : Object.values(v).flat(),
        ),
        ...Object.values(debats.reactions).flat(),
      ];
      expect(lines.length).toBeGreaterThan(30);
      const names = [
        ...ruleset.personnalites.personnalites.map((p) => p.nom),
        ...ruleset.candidatsFictifs.map((c) => c.nom),
      ];
      for (const line of lines) for (const name of names) expect(line).not.toContain(name);
      // Seuls les marqueurs connus sont remplacés par le moteur.
      for (const line of lines)
        for (const marker of line.match(/\{[^}]*\}/g) ?? [])
          expect(['{proposition}', '{theme}']).toContain(marker);
    });

    it('refuse une chaîne inconnue, un thème inconnu, un deuxième débat d’entre-deux-tours', () => {
      const channel = copy();
      channel.debats.seances[0]!.mediaId = 'chaine-inexistante';
      expect(RulesetSchema.safeParse(channel).success).toBe(false);
      const theme = copy();
      theme.debats.seances[0]!.themes = ['theme-inexistant'];
      expect(RulesetSchema.safeParse(theme).success).toBe(false);
      const twice = copy();
      twice.debats.seances.push({ ...twice.debats.seances.at(-1)!, id: 'debat-t2-bis' });
      expect(RulesetSchema.safeParse(twice).success).toBe(false);
    });

    it('fait de l’interview longue un fort levier de sympathie, noté comme un passage', () => {
      const legend = ruleset.actions.find((a) => a.id === 'interview-longue')!;
      const gain = (r: string) =>
        legend.effets.filter((e) => e.ressource === r).reduce((s, e) => s + e.base, 0);
      // Le plus fort gain de popularité de toutes les actions de campagne.
      const best = Math.max(
        ...ruleset.actions
          .filter((a) => a.id !== legend.id)
          .map((a) =>
            a.effets.filter((e) => e.ressource === 'popularite').reduce((s, e) => s + e.base, 0),
          ),
      );
      expect(gain('popularite')).toBeGreaterThan(best);
      expect(gain('notoriete')).toBeGreaterThan(0);
      expect(gain('jeunesse')).toBeGreaterThan(0);
      // Phase 11 : passage noté (posture, préparation, lassitude), sans risque tiré au sort.
      expect(ruleset.prestations.actions).toContain(legend.id);
      expect(legend.risque!.libelle).toMatch(/simulé/);
      // L'effet du risque s'étale sur plusieurs semaines.
      expect(new Set(legend.risque!.effets.map((e) => e.delaiSemaines)).size).toBeGreaterThan(1);
    });
  });
});

describe('présidentielle suivante : candidatures et bilan (phase 23)', () => {
  const { succession } = ruleset;

  it('suit le jeu de règles courant', () => {
    expect(CURRENT_RULESET_KEY).toBe(`presidentielle-2027@${ruleset.version}`);
  });

  it('a des paramètres de succession étiquetés comme hypothèses, aux valeurs de la spécification', () => {
    expect(succession.statut).toBe('hypothese');
    expect(succession.note.length).toBeGreaterThan(20);
    expect(succession.delaiDecisionSemaines).toBe(4);
    expect(succession.maxCandidats).toBe(12);
    expect(succession.maxSuccesseurs).toBeLessThanOrEqual(succession.maxCandidats);
    expect(succession.representation.sortant).toEqual({
      base: 0.5,
      pente: 1.5,
      pivot: 3000,
      min: 0.1,
      max: 0.95,
    });
    expect(succession.representation.finaliste).toBe(0.85);
    expect(succession.representation.elimine).toEqual({
      base: 0.25,
      pente: 2,
      min: 0.15,
      max: 0.8,
    });
    expect(succession.representation.autre).toBe(0.3);
    expect(succession.transmissionMilitants).toBe(0.6);
    expect(succession.bilan).toEqual({
      pivotPopularite: 3500,
      poidsPopularite: 1.2,
      poidsNote: 0.3,
      poidsChomage: 0.15,
      max: 0.6,
      heritier: 0.5,
      ministre: 0.25,
    });
  });

  it('borne les probabilités dans [0, 1] et refuse des bornes inversées', () => {
    const { sortant, elimine } = succession.representation;
    for (const p of [
      sortant.min,
      sortant.max,
      elimine.min,
      elimine.max,
      succession.representation.finaliste,
      succession.representation.autre,
      succession.ministreProbabilite,
      succession.transmissionMilitants,
    ]) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
    const inverted = full();
    inverted.succession.representation.sortant.min = 0.99;
    expect(RulesetSchema.safeParse(inverted).success).toBe(false);
    const tooMany = full();
    tooMany.succession.maxSuccesseurs = 13;
    expect(RulesetSchema.safeParse(tooMany).success).toBe(false);
  });
});

describe('rééquilibrage : sondages réels et départ « Sondages actuels » (phase 24)', () => {
  it('a introduit le départ « Sondages actuels » (jeu de règles 22.0.0 et suivants)', () => {
    expect(ruleset.departSondages.statut).toBe('hypothese');
  });

  it('cite pour chaque enquête son institut, son commanditaire, son terrain, son échantillon et sa source', () => {
    const { sondagesReels } = ruleset;
    expect(sondagesReels.source.revision).toBe(240992329);
    expect(sondagesReels.enquetes).toHaveLength(5);
    const ids = new Set(ruleset.personnalites.personnalites.map((p) => p.id));
    for (const e of sondagesReels.enquetes) {
      expect(e.echantillon).toBeGreaterThan(500);
      expect(e.terrain.debut <= e.terrain.fin).toBe(true);
      expect(e.source).toMatch(/^https:\/\/(www\.commission-des-sondages\.fr|www\.tf1info\.fr)\//);
      for (const id of Object.keys(e.intentions)) expect(ids.has(id), id).toBe(true);
    }
    for (const d of sondagesReels.duels) expect(d.partA + d.partB).toBe(10_000);
  });

  it('a des paramètres de départ étiquetés comme hypothèses', () => {
    expect(ruleset.departSondages.statut).toBe('hypothese');
    expect(ruleset.departSondages.socleMinimal).toBe(50);
    expect(ruleset.departSondages.cycle).toBe(2027);
  });

  it('retient les réglages du banc d’équilibrage (hypothèses documentées)', () => {
    expect(ruleset.modele.saturationProximite).toBe(0.4);
    expect(ruleset.modele.fideliteCamp).toBe(0);
    expect(ruleset.modele.note).toContain('Phase 24');
    expect(ruleset.departSondages).toMatchObject({
      decroissance: 0.985,
      decroissanceSecondTour: 0.95,
    });
    expect(ruleset.rattrapageNotoriete.statut).toBe('hypothese');
    expect(ruleset.programme.minimumRecommande).toBe(8);
    const boussole = ruleset.candidatsFictifs.find((c) => c.id === 'adv-boussole')!;
    expect(boussole.ressources).toMatchObject({ notoriete: 3500, budgetCentimes: 400_000_000 });
  });
});

describe('implantation par département et combos (phase 25)', () => {
  it('a introduit l’implantation au jeu de règles 23.0.0 (inchangée depuis)', () => {
    expect(ruleset.implantation.depart).toBe(30);
  });

  it('étiquette l’implantation et les combos comme hypothèses, aux valeurs de la spécification', () => {
    expect(ruleset.implantation).toMatchObject({
      statut: 'hypothese',
      depart: 30,
      plafond: 100,
      erosion: 1,
      gains: {
        meeting: 12,
        'grand-meeting': 20,
        tournee: 6,
        'porte-a-porte': 8,
        recrutement: 6,
        'elus-locaux': 10,
      },
      regionGrandMeeting: 5,
      regionTournee: true,
      deplacementPresident: 8,
      poids: 0.5,
      pivot: 15,
      alpha: 0.6,
    });
    expect(ruleset.combos).toMatchObject({
      statut: 'hypothese',
      serie: { deuxieme: 0.25, suivantes: 0.5 },
      bastion: { cartesMin: 2, multiplicateur: 1.5 },
      tourDeRegion: { departementsMin: 3, gain: 5 },
    });
    // Chaque carte qui fait gagner de l'implantation existe et se pose sur un département.
    for (const id of Object.keys(ruleset.implantation.gains)) {
      const action = ruleset.actions.find((a) => a.id === id)!;
      expect(action.cible, id).toBe('departement');
      expect(action.famille, id).toBe('terrain');
    }
  });

  it('range chaque carte de campagne dans sa famille', () => {
    const families = {
      terrain: [
        'meeting',
        'grand-meeting',
        'tournee',
        'porte-a-porte',
        'recrutement',
        'elus-locaux',
      ],
      medias: ['interview', 'emission-politique', 'interview-longue', 'decryptage'],
      numerique: ['numerique', 'vague-video-courte', 'live-twitch'],
      organisation: [
        'collecte',
        'emprunt-bancaire',
        'preparation-debat',
        'negocier-soutien',
        'negocier-soutien-ministere',
      ],
    };
    for (const [famille, ids] of Object.entries(families))
      for (const id of ids)
        expect(ruleset.actions.find((a) => a.id === id)?.famille, id).toBe(famille);
    // Les cinq cartes Terrain sans cible d'avant la phase 25 peuvent se jouer sans département.
    for (const id of ['meeting', 'grand-meeting', 'tournee', 'porte-a-porte', 'recrutement'])
      expect(ruleset.actions.find((a) => a.id === id)?.cibleFacultative, id).toBe(true);
    expect(ruleset.actions.find((a) => a.id === 'elus-locaux')?.cibleFacultative).toBeUndefined();
  });
});

describe('mandat présidentiel approfondi (phase 25 ter)', () => {
  const qag = ruleset.parlement.qag;

  it('les règles du mandat restent celles de la phase 25 ter dans le jeu de règles courant', () => {
    expect(ruleset.parlement.qag.banques.length).toBeGreaterThan(0);
  });

  it('au moins quatre banques de répliques QAG, aux identifiants uniques', () => {
    expect(qag.banques.length).toBeGreaterThanOrEqual(4);
    const ids = [
      ...qag.reponses.map((r) => r.id),
      ...qag.banques.flatMap((b) => b.reponses.map((r) => r.id)),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(qag.banques.map((b) => b.id)).size).toBe(qag.banques.length);
  });

  it('des effets variés : ministre, Premier ministre, pas seulement tension et popularité', () => {
    const replies = qag.banques.flatMap((b) => b.reponses);
    expect(replies.some((r) => r.ministre)).toBe(true);
    expect(replies.some((r) => r.premierMinistre)).toBe(true);
    expect(replies.some((r) => r.economie.length > 0)).toBe(true);
    // Chaque banque compte au moins une réplique qui touche un membre du gouvernement.
    for (const bank of qag.banques)
      expect(
        bank.reponses.some((r) => r.ministre || r.premierMinistre),
        bank.id,
      ).toBe(true);
  });

  it('chaque nature de sujet et chaque état de l’Assemblée a au moins une banque dédiée', () => {
    for (const context of QAG_CONTEXTS.filter((c) => c !== 'tous'))
      expect(
        qag.banques.some((b) => b.contextes.includes(context)),
        context,
      ).toBe(true);
    for (const theme of qag.themes) expect(QAG_THEME_CATEGORIES).toContain(theme.categorie);
  });

  it('suivi des décisions : 2 à 5 semaines, part différée, hypothèses', () => {
    expect(ruleset.urgences.suivi).toMatchObject({ delaiMin: 2, delaiMax: 5 });
    expect(ruleset.urgences.suivi.partDifferee).toBeGreaterThan(0);
    expect(ruleset.urgences.suivi.partDifferee).toBeLessThan(1);
    expect(ruleset.urgences.statut).toBe('hypothese');
  });
});

describe('Teddy Riner, candidat sans parti (phase 25 ter)', () => {
  const riner = ruleset.personnalites.personnalites.find((p) => p.id === 'reel-riner')!;

  it('fiche sourcée : candidature datée, faits seulement, aucun propos ni programme', () => {
    expect(riner).toMatchObject({
      prenom: 'Teddy',
      nom: 'Riner',
      parti: 'Sans parti',
      candidature: { statut: 'declaree', date: '2026-11-09' },
    });
    expect(riner.candidature.source.url).toMatch(/^https:\/\/www\.rts\.ch\//);
    expect(riner.fonctions).toEqual(['Judoka en activité, quintuple champion olympique']);
    expect(JSON.stringify(riner)).not.toMatch(/[«»“”]/);
  });

  it('notoriété haute, implantation nulle, aucune organisation, position hypothèse au centre', () => {
    expect(riner.moyens).toMatchObject({ notoriete: 3, organisation: 'aucune' });
    expect(riner.implantation).toEqual({ departements: [], regions: [], faits: [] });
    expect(riner.position).toMatchObject({
      economie: 0,
      societe: 0,
      statut: 'hypothese',
      methode: 'sans_parti',
      partisReference: [],
      ches: null,
    });
    // Photo sous licence libre, créditée (Wikimedia Commons).
    expect(riner.photo).toMatchObject({
      fichier: 'personnalites/reel-riner.webp',
      auteur: 'Georges Biard',
      licence: 'CC BY-SA 3.0',
    });
    expect(ruleset.mediasReels.rattachements.some((r) => r.personnaliteId === riner.id)).toBe(true);
  });
});

describe('Sprint final (phase 27)', () => {
  it('passe au jeu de règles 25.0.0', () => {
    expect(ruleset.version).toBe('25.0.0');
    expect(CURRENT_RULESET_KEY).toBe('presidentielle-2027@25.0.0');
  });

  it('ouvre le sprint le lundi 15 février 2027, hypothèse, pour 11 semaines jouées', () => {
    expect(ruleset.sprint).toMatchObject({
      debut: '2027-02-15',
      statut: 'hypothese',
      semainesMax: 12,
      decisionsFacultativesParEquipe: true,
    });
    expect(sprintWeeks(ruleset)).toBe(11);
    expect(sprintWeeks(ruleset)).toBeLessThanOrEqual(ruleset.sprint.semainesMax);
  });

  it('le défi du jour se joue en Sprint final ; les défis au format court restent comptés', () => {
    expect(ruleset.progression.defi.format).toBe('sprint');
    expect(ruleset.progression.defi.formatsAnterieurs).toEqual(['court']);
  });

  it('refuse un début de sprint qui n’est pas un lundi, trop tardif ou trop long', () => {
    const data = JSON.parse(JSON.stringify(ruleset)) as Record<string, unknown> & {
      sprint: { debut: string; semainesMax: number };
    };
    const issues = (patch: (d: typeof data) => void) => {
      const copy = JSON.parse(JSON.stringify(data)) as typeof data;
      patch(copy);
      const result = RulesetSchema.safeParse(copy);
      return result.success ? [] : result.error.issues.map((i) => i.message);
    };
    expect(issues(() => undefined)).toEqual([]);
    expect(issues((d) => (d.sprint.debut = '2027-02-16')).join()).toMatch(/doit être un lundi/);
    expect(issues((d) => (d.sprint.debut = '2027-03-15')).join()).toMatch(
      /clôture des présentations/,
    );
    expect(issues((d) => (d.sprint.semainesMax = 10)).join()).toMatch(/11 semaines jouées/);
  });
});
