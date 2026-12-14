# Découpage en équipe — Saison 1

> Proposition du 14/12/2026, décisions d'AWEMA intégrées le même jour. Rien n'est encore publié ni créé en ligne.
> Elle complète `SAISON-1.md` (objectifs et calendrier) et `CHARTE.md` (partage entre libre et payant).

## 1. L'idée en une phrase

Chaque développeur prend **un pôle**, c'est-à-dire une partie du code avec des dossiers bien délimités. Il en est responsable pendant 6 semaines, avec un binôme de l'équipe cœur pour relire son travail. Les pôles se parlent par des **contrats écrits** (la liste des appels entre l'interface et le moteur), pas en modifiant le code des autres.

## 2. La carte du code : ce qui devient public, ce qui reste privé

| Partie | Fichiers aujourd'hui | Taille | Dépôt |
|---|---|---|---|
| Interface (écrans) | `app/*.tsx`, `app/*.css` | ~340 ko | **Public** |
| Application PC (fenêtre, communication, mises à jour, galeries locales, livre photo) | `desktop.cjs`, `preload.cjs`, `galleries.cjs`, `photobook*.cjs`, `updater.cjs`, `version.cjs` | ~70 ko | **Public** |
| Page vue par le client (galerie) | `gallery-client/` | ~27 ko | **Public** |
| Moteur d'image : signature, placement du logo, kits de marque, aperçus | `engine/main.py`, `aesthetic.py`, `negative_space.py`, `brand_kits.py`, `gallery_assets.py` | ~100 ko | **Public** (les kits *avancés* passent en privé, voir §3) |
| Moteur de retouche | `engine/retouch.py` | ~50 ko | **À couper en deux** (voir §3) |
| Service en ligne (lien permanent, comptes, paiement, administration) | `online/` | ~220 ko | **Privé** |
| Tests | `tests/`, `online/tests/` | ~260 ko | Suivent leur partie |

## 3. Comment couper la retouche entre libre et payant

La charte dit : retouche individuelle et copier-coller **libres** ; retouche intelligente, préréglages de séance et harmonisation **payants**. Dans le code, ça donne :

**Noyau libre** (`engine/retouch.py` public) :
- les recettes (création, vérification, copier-coller par groupes) ;
- le rendu de tous les curseurs Lumière, Couleur et Détails, le redressement et le recadrage ;
- l'import, les aperçus, l'export, y compris la règle « sans retouche = fichier identique à l'original ».

**Module payant** (nouveau fichier privé, par exemple `retouch_pro.py`, installé seulement avec l'abonnement) :
- `auto_recipe` : la retouche automatique ;
- `harmonize` : l'harmonisation d'une série ;
- la détection des visages, avec les curseurs « Éclairer les visages » et « Lisser la peau » ;
- la **retouche par zones** (visage, peau, reste) : `engine/segment.py`, le modèle de découpe et LiteRT ;
- les préréglages de séance (`presets_*`).

> **Fait (14/12) :** le découpage est en place. `engine/retouch_pro.py` contient `auto_recipe`, l'intensité de l'automatique, `harmonize` et les préréglages ; le noyau `engine/retouch.py` le charge s'il est présent (`PRO_CALLS`). Sans lui, ces appels sont refusés avec un message clair, les réglages Portrait et Zones ne peuvent plus être modifiés, et l'écran affiche des cadenas (`tests/retouch_free_ui.cjs`). Le rendu de toutes les recettes reste dans le noyau. Pour essayer la version gratuite : variable d'environnement `PROFOTO_SANS_PRO=1`.

**Point d'extension** (prévu au départ comme premier gros ticket du chantier 4) :
- le noyau cherche au démarrage un module `retouch_pro` ;
- s'il le trouve, il lui confie les appels `retouch_auto`, `retouch_harmonize` et `retouch_preset*` ;
- sinon, l'interface affiche ces boutons avec un cadenas et un lien « Passer à l'abonnement », sans rien bloquer d'autre.

Les recettes restent compatibles : une photo retouchée avec la version payante s'ouvre et s'exporte avec la version gratuite. Le rendu des curseurs de visage reste dans le noyau ; seul leur réglage est payant.

> **Décidé (AWEMA, 14/12) :** la section Portrait (visages) est **payante**. Les curseurs libres sont ceux de Lumière, Couleur, Détails et Cadrage.

## 4. Les rôles (6 rôles + AWEMA)

**Décidé (AWEMA, 14/12) :** on garde 6 rôles. Une même personne peut en tenir plusieurs.

| Rôle | Pôle | Dossiers | Profil | Chantiers de la saison |
|---|---|---|---|---|
| **R1 — Construction** | `application-pc` | `desktop.cjs`, `preload.cjs`, `updater.cjs`, scripts de construction | Node, Electron, GitHub Actions | Installation en 1 h ; construction automatique Windows **et Mac** ; moteur Python reconstruit sur les deux systèmes |
| **R2 — Moteur d'image** | `moteur-image` | `engine/` (hors retouche) | Python, OpenCV | Moteur reproductible ; nettoyage de `main.py` ; tests du moteur sur images générées |
| **R3 — Retouche** | `moteur-image` | `engine/retouch.py`, `app/Retouch.tsx` | Python + React | Coupe libre/payant (§3) côté noyau ; export plus rapide (plusieurs cœurs) ; cadenas dans l'interface |
| **R4 — Interface et traduction** | `interface` | `app/` | React, TypeScript | Sortir les textes dans des fichiers de traduction ; version anglaise ; accessibilité |
| **R5 — Tests** | `tests` | `tests/`, CI | Playwright, Python | Réparer les tests périmés ; tests à chaque PR ; garder les tests « identique à l'original » obligatoires |
| **R6 — Documentation et accueil** | `docs` | `docs/`, `README`, `CONTRIBUTING.md` | Rédaction, un peu de code | Guide d'installation testé par deux nouveaux ; architecture expliquée ; 20 bons premiers tickets |
| **AWEMA + équipe cœur** | `en-ligne` (privé) | `online/`, `retouch_pro.py` | — | Licence liée au compte ; module payant ; bouton d'abonnement ; relecture et fusion |

Si l'équipe compte moins de 6 personnes, les rôles les plus proches se cumulent : R1 avec R5 (construction et tests), R4 avec R6 (interface et documentation). Avec 7 ou 8 personnes, on double R4 (traduction d'un côté, design et accessibilité de l'autre) et R1 (une personne sur la construction Mac).

## 5. Ordre de travail et dépendances

| Semaine | Ce qui doit être prêt | Qui |
|---|---|---|
| 1 | Projet installable en 1 h sur Windows, guide testé | R1, R6 |
| 1–2 | Tests verts sur la branche principale, lancés à chaque PR | R5 (reste `mobile_https`, qui ouvre un vrai lien public) |
| 2 | Construction automatique Windows | R1 |
| 2–3 | Contrat d'appels entre l'interface et le moteur écrit dans `docs/` | R2, R3, R4 |
| 3 | Point d'extension `retouch_pro` dans le noyau | R3 (le module privé est fait par AWEMA en parallèle) |
| 3–5 | Version anglaise | R4 |
| 4 | Construction Mac | R1 |
| 5 | Cadenas et bouton d'abonnement | R3, R4, AWEMA |
| 6 | Gel, démo publique, publication | Tous |

**Ce qui bloque le reste :** l'installation (semaine 1) et les tests verts (semaine 2). On ne fusionne rien d'autre tant qu'ils ne sont pas prêts.

## 6. Bons premiers tickets déjà repérés

> **Mis à jour le 14/12 :** les tests `ui`, `brand_ui`, `placement_ui` et `guided_review_recovery` sont réparés. Les 12 tickets prêts à copier sont dans `TICKETS-SAISON-1.md`.

1. Lancer les tests du moteur à chaque PR (GitHub Actions).
2. Une seule commande `npm test` pour les tests rapides.
3. Retouche : remettre un groupe de réglages à zéro.
4. Retouche : ajouter un curseur « Courbe de tons » simple (3 points).
5. Retouche : afficher l'histogramme de la photo affichée.
6. Retouche : réglages par couleur (teinte, saturation, luminance pour 8 couleurs).
7. Retouche : paralléliser l'export sur plusieurs cœurs.
8. Interface : sortir les textes de l'écran Retouche dans un fichier de traduction (modèle pour les autres écrans).
9. Interface : raccourci clavier pour passer d'un écran à l'autre, et liste des raccourcis dans l'aide F1.
10. Docs : schéma de l'architecture (application PC, moteur, galerie client, service en ligne).
11. Docs : guide « ajouter un réglage de retouche » (de la recette jusqu'au curseur).
12. Moteur : générer les images de test au lieu d'utiliser des photos réelles.

Les autres tickets (jusqu'à 20) sont écrits par R6 en semaine 1 avec chaque responsable de pôle.

## 7. Règles de relecture

- Un fichier `CODEOWNERS` désigne le responsable de chaque dossier : toute PR qui le touche doit être relue par lui, ou par son binôme de l'équipe cœur.
- La frontière libre/payant (§3) se change seulement par une **RFC** (charte §4).
- Toute PR qui touche l'export (signature, retouche, livraison) doit passer les tests « fichier identique à l'original ».

## 8. Avant de lancer la saison (rappel de SAISON-1.md)

- Le dépôt public est créé **sans l'historique actuel**, puis nettoyé : photos de test, captures, noms de clients, chemins du PC et secrets retirés.
- `online/` et le futur `retouch_pro.py` vont dans le dépôt privé.
- **Préparé (14/12) :** `python scripts/preparer-depot-public.py` fabrique la copie propre (dossier `../profoto-public`, un seul commit local, sans historique). Le script s'arrête s'il trouve un chemin du PC, un nom de client ou une clé. Le guide `docs/INSTALLER-POUR-DEVELOPPER.md` et le script `scripts/preparer-dev.ps1` de cette copie ont été testés sur ce PC.
- Le nom : **décidé (AWEMA, 14/12)** — on ne parle plus de renommage jusqu'au déploiement de la solution. L'app reste « Profoto » dans le code et dans ces documents de travail.

## Décisions d'AWEMA (14/12/2026)

1. La section Portrait (visages) est **payante**.
2. **6 rôles**, une même personne pouvant en tenir plusieurs.
3. **Pas de renommage** jusqu'au déploiement de la solution.
