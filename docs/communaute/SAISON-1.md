# Saison 1 — feuille de route

> Brouillon du 13/12/2026. Dates et effectifs **[À VALIDER]**.
> Durée : **6 semaines**. Équipe : **5 à 8 développeurs** sélectionnés parmi les membres d'AfroCodeurs, plus AWEMA.

## Objectif de la saison

**Publier une première version libre, propre et installable sur Windows et Mac, construite par la communauté.**

À la fin de la saison, n'importe quel photographe peut télécharger la version gratuite, et n'importe quel développeur peut installer le projet et proposer une correction en moins d'une heure.

## Avant la saison (AWEMA, semaines -2 à 0)

| Tâche | Responsable |
|---|---|
| Nom : **pas de renommage avant le déploiement de la solution** (décision AWEMA du 14/12). Le projet, le dépôt et l'app gardent le nom « Profoto » d'ici là | AWEMA |
| Valider la charte (part des revenus, canal de discussion) | AWEMA |
| Créer le dépôt public dans l'organisation AfroCodeurs, **sans l'historique actuel** | AWEMA + équipe technique |
| Retirer du dépôt public les photos de test, captures, noms de clients, chemins du PC, secrets ; ajouter les images de test générées | AWEMA + équipe technique |
| Séparer le dépôt privé (service en ligne, modules payants) | AWEMA + équipe technique |
| Installer CLA Assistant, le code de conduite, `CONTRIBUTING.md`, les modèles de tickets et les étiquettes | AWEMA |
| Sélectionner les participants et former les binômes de parrainage | AWEMA |

## Les chantiers de la saison

> Répartition entre les développeurs : voir `DECOUPAGE-EQUIPE.md`.

### 1. Installer et construire facilement (semaines 1 à 2) — pôle `application-pc`
- Guide « installer le projet en une heure » (Node, Python, dépendances), testé par au moins deux nouveaux.
- Construction automatique sur GitHub Actions : Windows **et Mac**, gratuite pour un dépôt public.
- Moteur d'image reconstruit de façon reproductible sur les deux systèmes (aujourd'hui il dépend de ce PC).

### 2. Tests fiables (semaines 1 à 3) — pôle `tests`
- Anciens tests d'interface : `ui`, `brand_ui`, `placement_ui` et `guided_review_recovery` sont réparés (14/12). Reste `mobile_https`, qui ouvre un vrai lien public : à relancer avec l'accord d'AWEMA.
- Faire tourner les tests à chaque demande de fusion.
- Garder le test « livraison identique à l'original » obligatoire.

### 3. Version anglaise (semaines 2 à 5) — pôles `interface` et `docs`
- Sortir les textes de l'interface dans des fichiers de traduction.
- Traduction anglaise de l'application, de la page client et du guide.

### 4. Branchement de l'offre payante (semaines 3 à 6) — AWEMA + équipe cœur
- Points d'extension dans le noyau : l'application détecte les modules payants installés.
- Licence signée liée au compte en ligne, qui débloque les modules.
- Bouton « Passer à l'abonnement » discret, sans bloquer les fonctions gratuites.

### 5. Documentation et accueil (toute la saison) — pôle `docs`
- Guide utilisateur gratuit en ligne.
- Architecture expliquée simplement : application PC, moteur d'image, galerie client, service en ligne.
- 20 tickets « bon premier ticket » prêts au démarrage.

## Rituels

| Quand | Quoi |
|---|---|
| Lundi | Chacun note ses tickets de la semaine sur le tableau GitHub Projects |
| Jeudi | Point écrit dans GitHub Discussions : fait, en cours, bloqué |
| Toutes les 2 semaines | Appel de 45 minutes : démo des avancées, décisions |
| Fin de saison | Démo publique en direct, publication de la version, attestations, répartition de la cagnotte |

## Critères de réussite

- Version gratuite publiée pour Windows et Mac, construite automatiquement.
- Au moins **5 contributeurs** avec au moins une PR fusionnée chacun.
- Tous les tests verts sur la branche principale.
- Un nouveau développeur installe le projet en moins d'une heure.
- Aucune donnée client dans le dépôt public.

## Après la saison 1 (pistes)

- **Saison 2 :** ouverture plus large, application mobile de consultation, améliorations demandées par les photographes testeurs.
- **Saison 3 :** amélioration de la retouche (courbes, réglages par couleur, export plus rapide) : la partie individuelle est libre ; l'intelligente, les préréglages de séance et l'harmonisation restent dans l'offre payante. Missions rémunérées pour les contributeurs actifs.
