# Sprint final — plan d'implémentation

> **Pour les agents :** sous-compétence requise : superpowers:executing-plans (choix « natif » de la session). Étapes en cases à cocher (`- [ ]`).

**But :** un format de partie « Sprint final » qui ouvre la présidentielle au 15 février 2027 après une pré-campagne simulée par le moteur, se joue en 11 semaines au plus 12, au rythme rapide, et se termine sur un écran qui relance.

**Architecture :** le format `sprint` s'ajoute à `GAME_FORMATS` ; `createGame` reste inchangé dans sa forme (création au départ standard) ; une fonction pure du moteur, `simulatePrecampaign`, enchaîne `advanceWeek` jusqu'à `sprint.debut` avec le plan d'équipe (le planificateur des adversaires appliqué à un clone du joueur, comme la stratégie `ia` du banc) ; l'API et `@r2027/local-api` l'appellent après `createGame` et consignent un seul événement de journal. L'interface lit `player.format === 'sprint'` pour son rythme.

**Pile :** TypeScript, Zod, Vitest, React 19, Playwright, Capacitor 8.

**Spécification :** `docs/superpowers/specs/2026-12-07-sprint-final-design.md`

## Contraintes globales

- Jeu de règles **25.0.0** (`CURRENT_RULESET_KEY = 'presidentielle-2027@25.0.0'`), section `sprint` : `debut "2027-02-15"`, `statut "hypothese"`, `semainesMax 12`, `decisionsFacultativesParEquipe true` ; `progression.defi.format = "sprint"`.
- Format de sauvegarde **27**, moteur **0.27.0**, application **1.22.0** (`versionCode 24`).
- Moteur pur et déterministe ; même empreinte API ⇄ moteur local.
- Refus : `startDate` avec `format: 'sprint'` ⇒ 422 `date_imposee` (API et moteur local).
- Libellés : format « Sprint final », sous-titre « 10 à 15 minutes » ; journal « Pré-campagne menée par votre équipe (simulation) » ; facteurs de registre de la pré-campagne : ceux des actions habituelles (aucun facteur inventé).
- Aucune permission Android nouvelle.

## Points d'attention de la revue

1. Joueur écarté (parrainages) ou candidat réel inconnu pendant la pré-campagne : la simulation s'arrête proprement, la partie reste jouable en spectateur (test dans la tâche 2).
2. Observateur en sprint : pas de plan d'équipe, seule l'avance du temps (test tâche 2).
3. Défi du jour : le format imposé `sprint` passe par `creationParameters` sans date (test tâche 3).
4. Partie sprint rechargée depuis une sauvegarde automatique ou un export : l'événement de pré-campagne n'est pas rejoué, l'état suffit (test d'intégration tâche 3).
5. Cycles suivants (2032) : le sprint n'existe que pour le premier cycle ; `simulatePrecampaign` refuse un état hors cycle 2027 (test tâche 2).

---

### Tâche 1 : Format, jeu de règles 25.0.0, format de sauvegarde 27

**Fichiers :**
- Modifier : `packages/shared/src/game.ts` (`GAME_FORMATS`, `GameStateV26Schema` figé, `GameStateSchema` au format 27)
- Modifier : `packages/shared/src/ruleset.ts` (`SprintSchema`, contrôles), `packages/shared/src/progression.ts` (si le format du défi y est typé)
- Modifier : `packages/rulesets/src/presidentielle-2027.json` (version, `sprint`, `progression.defi.format`), `packages/rulesets/src/index.ts`
- Modifier : `packages/engine/src/core/versions.ts`, `packages/save-engine/src/versions.ts`
- Créer : `packages/save-engine/src/fixtures/v26-phase-26.json` (état réel produit par le moteur **avant** la montée de version : partie au format court, semaine 6, une décision en attente)
- Tests : `packages/rulesets/src/index.test.ts`, `packages/save-engine/src/versions.test.ts`

**Interfaces produites :**
- `GAME_FORMATS = ['complet', 'court', 'sprint'] as const`
- `Ruleset['sprint']: { debut: string; statut: 'hypothese'; regle: string; semainesMax: number; decisionsFacultativesParEquipe: boolean }`
- `sprintWeeks(ruleset: Ruleset): number` (dans `@r2027/shared`) : nombre de semaines jouées de `sprint.debut` au second tour du cycle 2027 inclus.

- [ ] Étape 1 : générer la fixture `v26-phase-26.json` avec le moteur actuel (script jetable dans le bloc-notes, non commité) et l'ajouter.
- [ ] Étape 2 : tests qui échouent — `sprintWeeks(ruleset) === 11` et `<= ruleset.sprint.semainesMax` ; schéma refusant `debut` non lundi, `debut` après la clôture des présentations, ou `sprintWeeks > semainesMax` ; migration 26 → 27 de la fixture : valeurs inchangées, `saveSchemaVersion 27`, `rulesetVersion` courant, puis une semaine jouée.
- [ ] Étape 3 : implémenter (schéma, contrôles, JSON 25.0.0, `SAVE_SCHEMA_VERSION = 27`, `ENGINE_VERSION = '0.27.0'`, `migrateV26ToV27`).
- [ ] Étape 4 : `pnpm vitest run packages/shared packages/rulesets packages/save-engine` vert ; mettre à jour les tests qui figent la version 24.0.0.
- [ ] Étape 5 : commit « Phase 27 : format Sprint final, jeu de règles 25.0.0, format 27 ».

### Tâche 2 : Moteur — plan d'équipe, pré-campagne simulée, fin du sprint

**Fichiers :**
- Créer : `packages/engine/src/ai/team.ts` (plan d'équipe), `packages/engine/src/campaign/sprint.ts` (`simulatePrecampaign`), `packages/engine/src/campaign/sprint.test.ts`
- Modifier : `packages/engine/src/sim/equilibrage.ts` (la stratégie `ia` appelle `teamPlan`), `packages/engine/src/election/flow.ts` (fin au second tour pour `court` et `sprint`), `packages/engine/src/core/createGame.ts` (refus `date_imposee`), `packages/engine/src/index.ts`

**Interfaces produites :**
- `teamPlan(state: GameState, ruleset: Ruleset): PlannedAction[]` — corps actuel de la branche `ia` de `playerPlan` (clone JSON, `style 'equilibre'`, `toleranceRisque 0.4`, `objectif 'victoire'`).
- `simulatePrecampaign(state: GameState, ctx: EngineContext): { state: GameState; summary: PrecampaignSummary }`
- `PrecampaignSummary = { semaines: number; sondage: { avant: number | null; apres: number | null }; parrainages: number; departementsImplantes: number; budgetDepenseCentimes: number; actions: number }` (exporté par `@r2027/shared` pour l'interface)
- `GameCreationError` code `'date_imposee'`.

Règles de `simulatePrecampaign` : refuse (EngineInputError `sprint_hors_cycle`) si `player.format !== 'sprint'`, si `state.meta.week !== 0` ou si le cycle n'est pas celui de `ruleset.departSondages.cycle` ; boucle tant que `state.meta.date < ruleset.sprint.debut` et `!state.calendar.blockedBy` : actions = `teamPlan` si le joueur est en lice, sinon `[]` ; programme : deux propositions par semaine de `suggestedProgramme(position, [], ruleset)` jusqu'au minimum recommandé ; décisions = `defaultOptionId` de chaque décision en attente. `summary.sondage` = part du joueur au dernier sondage avant / après (null en observateur).

- [ ] Étape 1 : tests qui échouent —
  - non-régression : `playShortGame(..., 'ia', true)` donne la même empreinte avant et après l'extraction (graines `banc-1` à `banc-3`) ;
  - après `simulatePrecampaign`, `state.meta.date === '2027-02-15'`, `summary.semaines === 20`, joueur en lice, au moins un sondage publié ;
  - partie sprint jouée ensuite avec `teamPlan` jusqu'à `fin-de-partie` : au plus `ruleset.sprint.semainesMax` semaines après la pré-campagne, sur 30 graines (observateur et joueur, fictifs et réels) ; même empreinte finale que `playShortGame` en stratégie `ia` sur la même graine ;
  - déterminisme : deux appels, même empreinte ;
  - observateur : aucune action du joueur, la date arrive au 15 février ;
  - refus : format complet, semaine ≠ 0 ; `createGame({ format: 'sprint', startDate: '2026-10-05' })` ⇒ `date_imposee`.
- [ ] Étape 2 : vérifier qu'ils échouent (`pnpm vitest run packages/engine/src/campaign/sprint.test.ts`).
- [ ] Étape 3 : implémenter.
- [ ] Étape 4 : `pnpm vitest run packages/engine` vert (y compris `format.test.ts`).
- [ ] Étape 5 : commit « Phase 27 : pré-campagne menée par l'équipe et fin du sprint ».

### Tâche 3 : API et moteur local

**Fichiers :**
- Modifier : `apps/api/src/services/games.ts`, `packages/local-api/src/server.ts` (après `createGame` : `simulatePrecampaign` avec la base territoriale utilisée par l'avance, événement `precampagne_simulee` de nature `simulation`, payload `PrecampaignSummary`)
- Modifier : `packages/shared/src/progression.ts` si le défi impose un format (aucun changement de règle hors format)
- Tests : `apps/api/test/*.test.ts` (fichier des créations), `packages/local-api/src/local-api.test.ts`

- [ ] Étape 1 : tests qui échouent — création sprint : 201, `state.meta.date === '2027-02-15'`, un seul événement `precampagne_simulee` dans le journal ; `startDate` + sprint ⇒ 422 `date_imposee` ; défi du jour ⇒ format `sprint` ; même graine API et moteur local ⇒ même `stateHash` ; export puis import d'une partie sprint ⇒ état identique, pas de nouvel événement.
- [ ] Étape 2 : implémenter (la base territoriale vient de la même fonction que celle de `advance.ts`).
- [ ] Étape 3 : `pnpm test:integration` et `pnpm vitest run packages/local-api` verts ; mesurer la durée de création sprint (consignée dans le bilan).
- [ ] Étape 4 : commit « Phase 27 : création d'un sprint dans l'API et sur l'appareil ».

### Tâche 4 : Interface — lancer un sprint et le jouer vite

**Fichiers :**
- Modifier : `apps/web/src/screens/NewGame.tsx` (format « Sprint final — 10 à 15 minutes » en premier, champ de date masqué en sprint), `apps/web/src/screens/Home.tsx` (bouton « Sprint rapide » : ouvre l'assistant directement à l'étape du candidat avec le format sprint), `apps/web/src/labels.ts` (`FORMAT_LABELS.sprint`)
- Modifier : `apps/web/src/screens/Plateau.tsx` (en sprint : pas d'ouverture automatique des décisions facultatives, ligne « Votre équipe a tranché : … (modifier) » ; `TopBar` « Semaine n / N » avec `sprintWeeks`), `apps/web/src/plateau/Verdict.tsx` (prop `rapide` : une seule animation, détail en tiroir, pas d'étape de 520 ms par tuile)
- Créer : `apps/web/src/plateau/PrecampaignCard.tsx` (résumé de la pré-campagne en première semaine, mention « simulation »), `apps/web/src/plateau/SprintEnd.tsx` (fin de partie : élu, part des voix, rang, gain de niveau, succès, « Rejouer un sprint » = même candidat, mêmes choix, nouvelle graine ; « Nouvelle partie »)
- Modifier : `apps/web/src/screens/Journal.tsx` (rendu de `precampagne_simulee`), réglage « rythme rapide » dans Paramètres (zustand persistant, par défaut actif en sprint)
- Tests : `apps/web/src/screens/sprint.test.tsx` (états fabriqués avec le vrai moteur)

- [ ] Étape 1 : tests qui échouent — l'étape « Le format » liste « Sprint final » en premier et masque la date ; plateau sprint : « Semaine 1 / 11 », carte de pré-campagne avec « simulation », aucune décision facultative ouverte d'office, ligne de l'équipe présente ; verdict rapide : texte final rendu sans attendre de minuterie ; fin de partie sprint : « Rejouer un sprint » envoie une création avec les mêmes choix et sans graine.
- [ ] Étape 2 : implémenter.
- [ ] Étape 3 : `pnpm vitest run apps/web` vert ; `pnpm lint` et `pnpm typecheck`.
- [ ] Étape 4 : commit « Phase 27 : interface du Sprint final ».

### Tâche 5 : Bout en bout, banc, documentation, APK

**Fichiers :**
- Créer : `apps/web/e2e/sprint.spec.ts`
- Modifier : `docs/PLAN_DEVELOPPEMENT.md` (phase 27, bilan), `docs/RISQUES.md`, `docs/SOURCES.md` (hypothèse du 15 février), `README.md`, `apps/mobile/package.json` et `apps/mobile/android/app/build.gradle` (1.22.0, 24), notes de version de l'application si elles existent

- [ ] Étape 1 : e2e bureau et téléphone — Sprint rapide depuis l'écran-titre, carte de pré-campagne, jouer chaque semaine en posant la main proposée et « Jouer la semaine », traverser débat (fin simulée) et soirées, écran de fin, « Rejouer un sprint » crée une nouvelle partie ; compteur de clics : au plus 3 gestes par semaine hors débat et soirée ; audit axe-core du plateau sprint et de l'écran de fin.
- [ ] Étape 2 : `pnpm check`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm test:mobile` verts.
- [ ] Étape 3 : banc `sim:equilibrage` inchangé sur ses cibles (la stratégie `ia` étant identique à l'octet, référence non régénérée sauf écart).
- [ ] Étape 4 : APK `assembleDebug` si le SDK Android est disponible ; sinon le dire dans le bilan.
- [ ] Étape 5 : documentation et commit « Phase 27 : bout en bout, documentation, application 1.22.0 » ; push.
