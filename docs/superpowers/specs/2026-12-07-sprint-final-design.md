# Phase 27 — Le « Sprint final » : une présidentielle en 10 à 15 minutes

Demande de l'utilisateur du 07/12/2026 : « rendre ce jeu fun, réaliste et addictif, genre qu'on puisse se faire une campagne rapide » ; « une bonne partie doit se jouer en 10-15 min max ». Approche choisie par l'utilisateur : **B, le Sprint final**.

## Intention

Aujourd'hui, la partie la plus courte (format « court », départ au plus tard le 31/12/2026) compte encore environ 17 semaines jouées, chacune avec sa main de cartes, son verdict animé, ses pop-ups, puis la soirée électorale : bien plus d'un quart d'heure. Le Sprint final doit permettre une présidentielle complète, crédible (vrai moteur, vrai calendrier, vraies échéances), jouée d'une traite en 10 à 15 minutes, et donner envie d'en relancer une.

## Objectifs

1. Un nouveau format de partie **« Sprint final »**, à côté de « complet » et « court ».
2. La partie s'ouvre à la **mi-février 2027**, en pleine accélération de la campagne : au plus **12 semaines jouées** jusqu'au soir du second tour.
3. Les semaines de septembre à la date du sprint sont **simulées à la création** par le moteur, le candidat du joueur étant piloté par son équipe (même planificateur et mêmes règles que les adversaires) : le joueur arrive avec des sondages, une implantation, des parrainages et un compte déjà engagés, issus du jeu et non inventés.
4. Un **rythme rapide** propre au sprint : verdict condensé, scènes 3D et soirée électorale en version courte. (Révision à l'implémentation : les seules décisions facultatives du jeu, les questions au gouvernement, n'existent qu'après l'élection ; un sprint n'en rencontre aucune, la délégation à l'équipe a donc été retirée. Les décisions d'un sprint — imprévus, consignes, rendez-vous d'élus — restent au joueur : environ 0,4 par semaine.)
5. Une **fin qui relance** : écran de fin avec note, rang, score (part des voix au premier tour) et bouton « Rejouer un sprint » (nouvelle graine, mêmes choix) ; palmarès et niveau de joueur alimentés comme aujourd'hui.
6. Le **défi du jour** se joue en Sprint final.

## Non-objectifs

- Pas de tours de plusieurs semaines (approche A écartée) ni de règles arcade (approche C écartée).
- Pas de rééquilibrage du modèle de vote (phases 24 et 25 ter) ; le banc d'essai doit simplement rester dans ses cibles.
- Pas de quinquennat en Sprint : la partie s'arrête au soir du second tour, comme le format court.
- Aucune nouvelle donnée réelle, aucune permission Android, aucune route nouvelle si une route existante suffit.

## Anti-objectifs (échec même si « ça marche »)

- Une pré-campagne simulée qui avantage ou handicape systématiquement le joueur par rapport aux adversaires (le joueur piloté par l'équipe doit suivre exactement les règles d'un adversaire, à la même difficulté que la partie).
- Un départ présenté comme réel : la situation de mi-février est une **simulation**, affichée comme telle.
- Un sprint qui casse le format complet, le format court, les sauvegardes existantes ou le moteur local Android.

## Contraintes du projet

- Moteur pur et déterministe (graine) ; même résultat dans l'API et dans `@r2027/local-api`.
- Date de début du sprint et paramètres du rythme dans le **jeu de règles** (nouvelle version **25.0.0**), étiquetés `hypothese`.
- Nouveau format dans `GameState` : **format de sauvegarde 27** et migration 26 → 27 (aucune partie existante ne devient « sprint »).
- Toute variation de ressource pendant la pré-campagne simulée passe par le `Ledger` (facteurs « Pré-campagne menée par l'équipe »).
- Interface en français ; e2e bureau et téléphone, axe-core ; APK 1.22.0 sans nouvelle permission.

## Approches considérées

| | Approche | Ce qu'elle coûte | Décision |
|---|---|---|---|
| A | Tours de trois semaines dès septembre | Réécrire la valeur des cartes, ressources et coûts ; événements et décisions au milieu d'un tour | écartée |
| **B** | **Sprint final : départ mi-février, pré-campagne simulée par le moteur, rythme rapide** | Un format, un paramètre de date, un pilotage du joueur par le planificateur de l'IA, des réglages d'interface | **retenue par l'utilisateur** |
| C | Mode arcade abstrait en 10 manches | Second jeu à maintenir, perte du réalisme demandé | écartée |

## Conception

### Jeu de règles 25.0.0 — section `sprint` (hypothèses)

```json
"sprint": {
  "debut": "2027-02-15",
  "statut": "hypothese",
  "regle": "Lundi de la neuvième semaine avant le premier tour : après l'ouverture supposée des présentations, avant leur clôture (12 mars) et le grand débat (24 mars).",
  "semainesMax": 12
}
```

Contrôles du schéma : `debut` est un lundi, postérieur à la date de départ standard et antérieur à la clôture des présentations ; le nombre de semaines entre `debut` et le second tour (cycle 2027) ne dépasse pas `semainesMax` (calculé par un test, pas recopié).

### Moteur

- `GAME_FORMATS = ['complet', 'court', 'sprint']`. Le sprint se termine comme le court (`blockedBy: 'fin-de-partie'` au soir du second tour).
- `createGame` en format sprint : la partie est créée à la date de départ standard puis la fonction pure `simulatePrecampaign(state, ctx)` enchaîne `advanceWeek` jusqu'à la veille de `sprint.debut` :
  - le plan du joueur de chaque semaine vient du planificateur des adversaires, généralisé à un acteur donné (`planActorActions(state, ruleset, actorId)`), avec le niveau de la difficulté choisie ;
  - les décisions en attente du joueur reçoivent leur `defaultOptionId` ; les propositions facultatives (ralliements, négociations) ne sont pas faites au nom du joueur ;
  - aucun scrutin ni débat ne peut tomber dans cette fenêtre (garanti par le contrôle du jeu de règles).
- Les bilans des semaines simulées sont conservés dans le journal sous l'intitulé « Pré-campagne menée par votre équipe (simulation) » ; le tableau de bord de la première semaine jouée affiche un résumé (gain de sondage, implantation, parrainages engagés).
- Défi du jour : `progression.defi.format = "sprint"`.

### Sauvegardes

Format 27 : `player.format` accepte `sprint` ; migration 26 → 27 sans changement de valeur. Fixture réelle du format 26 migrée et rejouée.

### API et moteur local

Aucune route nouvelle : `POST /api/games` accepte `format: "sprint"` ; `startDate` est refusé avec le sprint (422 `date_imposee`, même code dans `@r2027/local-api`), comme pour le défi. La création reste sous la seconde (environ 20 semaines simulées à quelques millisecondes chacune, à mesurer).

### Interface — rythme rapide

- Création : le format « Sprint final — 10 à 15 min » est proposé **en premier** à l'étape « Le format », avec l'écran-titre qui propose « Sprint rapide » en un geste (candidat personnalisé ou personnalité au choix, valeurs par défaut pour le reste).
- Pendant la partie (réglage automatique en sprint, modifiable dans Paramètres) : verdict condensé (une seule animation, détail en tiroir), scènes 3D en version courte (sautées après 3 s ou au toucher), soirée électorale au rythme le plus rapide.
- Compte à rebours du sprint dans le bandeau du plateau : « Semaine 3 / 11 ».
- Fin de partie : écran de fin (résultat, part des voix, rang, gain de niveau, succès débloqués) et bouton « Rejouer un sprint ».

## Critères d'acceptation

1. Une partie sprint compte au plus `semainesMax` semaines jouées jusqu'à la fin (test du moteur sur 30 graines, observateur et joueur).
2. Pré-campagne équitable : sur le banc, un candidat fictif incarné en sprint a une issue comparable (écart de taux de qualification ≤ 10 points) au même candidat simulé comme adversaire ; même graine ⇒ même état (déterminisme) ; même empreinte API et moteur local.
3. Toutes les variations de la pré-campagne simulée ont leurs facteurs ; aucune décision imposée au joueur autre que l'option par défaut.
4. Migration 26 → 27 testée sur un état réel ; formats complet et court inchangés (tests existants verts).
5. Nombre de gestes d'une semaine en rythme rapide : au plus 3 entre deux verdicts quand le joueur rejoue la main proposée (test e2e qui compte les clics d'un sprint complet ; chronométrage réel non mesurable ici).
6. e2e bureau et téléphone : sprint de bout en bout jusqu'à l'écran de fin et « Rejouer » ; axe-core sans violation.
7. `pnpm check`, intégration, e2e, `pnpm test:mobile` verts ; APK 1.22.0 construit, sans nouvelle permission.

## Laissé au constructeur

- Le découpage interne de `planActorActions` (extraction depuis `planOpponentActions` sans changer ses tirages : les tests de non-régression des adversaires doivent rester identiques à l'octet).
- La présentation exacte de l'écran de fin et du résumé de pré-campagne, dans l'identité « Feutrine » du plateau.
- Les valeurs du verdict condensé (durées d'animation).

## Décisions prises par Claude (à vérifier par l'utilisateur)

- Date de début **15 février 2027** (11 semaines jouées environ, sous la cible de 12) plutôt que mi-janvier (15 semaines, trop long pour 10-15 minutes).
- Le joueur piloté par l'équipe pendant la pré-campagne joue **à la difficulté de la partie**, avec le même planificateur que les adversaires.
- Le défi du jour passe en Sprint final.
