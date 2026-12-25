# Design system — Cinematic Editorial OS

## Tokens

| Usage | Valeur |
|---|---|
| Fond | #111214 |
| Surface | #191B1E |
| Surface élevée | #24262A |
| Bordure | #34363B |
| Texte principal | #F3F1EC |
| Texte secondaire | #A5A6AA, relevé pour les petits textes |
| Accent | #C8A77A |
| Succès | #80BCA1 |
| Erreur | #D77979 / texte d’erreur adapté |

L’accent signale l’action principale, la sélection et l’étape courante, sans colorer de grands panneaux décoratifs. Fonds des outils légèrement bleutés pour distinguer planche et propriétés.

## Mode clair
Le sombre reste le mode par défaut. Le mode clair se choisit dans le rail (Sombre / Clair / Système) ou dans la palette Ctrl K ; il est mémorisé. La galerie client a son propre bouton. Les zones où l’on regarde une photo (visionneuses, plan de travail de la retouche) suivent le mode choisi ; seuls les emplacements de logo restent sombres dans les deux modes, pour que les logos clairs restent lisibles.

| Usage | Valeur claire |
|---|---|
| Fond | #F3F1EC |
| Surface | #FBFAF7 |
| Surface élevée | #FFFFFF |
| Bordure | #D9D5CC |
| Texte principal | #17181A |
| Texte secondaire | #5C5E63 |
| Accent en aplat | #C8A77A (inchangé, texte sombre dessus) |
| Accent en texte | #7A5A2E |

Les feuilles sombres ne changent pas. `app/theme-clair.css` est fabriqué à partir d’elles par `node scripts/theme-clair.cjs` : après avoir ajouté ou changé une couleur dans une feuille de `app/`, relancer cette commande, puis vérifier l’écran en clair. Les corrections à la main vont dans `app/theme-clair-retouches.css`. Pour la galerie client, le bloc clair est écrit à la main dans `gallery-client/client.css`.

Au lancement, le mode clair est posé avant le premier affichage : `public/theme-initial.js`, chargé en tête de `index.html`, reprend la règle de `app/theme.ts` (fichier à part, car la CSP interdit les scripts écrits dans la page), et la fenêtre s’ouvre avec le fond du dernier mode affiché. Limite connue : la galerie client peut encore s’afficher un court instant en sombre avant de passer en clair.

## Typographie
Manrope locale (licence déjà présente) pour les actions et informations. Georgia système pour les titres éditoriaux et noms de séances. Chiffres tabulaires. Titres 24–51 px desktop, textes de production relevés après inspection (principal 12–14, secondaire 10–12 selon densité). Pas de police distante.

## Structure
Rail de 208 px, rétractable à 72 px ; rail de 180 px aux petites fenêtres. En-tête de 64 px. Planche-contact flexible et inspecteur de 325/350 px, masquable. Aux largeurs réduites, propriétés empilées et contrôles renvoyés à la ligne. Fenêtre native minimale existante conservée.

## Composants
Navigation et palette Ctrl K ; couverture de séance ; statut réel ; toolbar de recherche/tri/vue ; grille régulière, libre et liste ; sélection de travail ; planche-contact paginée ; visionneuse/comparaison ; inspecteur ; workflows kits et signature conservés.

## Image et mouvement
Aperçus existants, jamais originaux dans les grilles ; ratios préservés par contain ou hauteur intrinsèque. Chargement progressif 24 galeries / 36 photos, cache borné, images lazy et content-visibility. Interactions 140–250 ms, pas d’animation bloquant une opération. prefers-reduced-motion annule transitions et animations.

## Accessibilité
Boutons explicites et aria-current pour la navigation, labels pour les champs, états aria-pressed, focus contrasté, dialogues natifs pour les nouveaux viewers, Échap et flèches. La sélection de travail du photographe reste distincte de la sélection client. Les contrôles existants de kits gardent leur gestion du focus et leur validation. Les tests ne valent pas une certification WCAG/lecteur d’écran.

## Ouverture
Seule animation longue du produit : 3 s au lancement (l’appareil tourne, flash, plongée dans l’objectif, arrivée dans l’application). C’est une exception assumée à la règle des 140–250 ms, à quatre conditions : un clic ou Échap la passe ; « Ne plus afficher » la coupe et la recherche rapide (Ctrl K) la réactive (`localStorage` `profoto.intro`) ; prefers-reduced-motion la supprime ; elle ne se joue pas sous un outil de test (`navigator.webdriver`), sauf réglage `force`. Un seul dessin d’appareil, `app/intro-appareil.svg` (provenance dans `licenses/`). Application PC : ce dessin mis en relief avec Three.js, chargé à la demande (`app/Intro.tsx`, `app/introScene.ts`), avec le même dessin à plat en secours ; les mouvements sont décrits par une petite chronologie maison, sans bibliothèque d’animation (`app/introChrono.ts`). Sauf sur macOS, la fenêtre passe en plein écran le temps de l’animation pour masquer la barre de titre, puis retrouve sa taille à la fin. Galerie client : le dessin recopié dans `gallery-client/index.html` et animé en CSS pur, sans bibliothèque. Mêmes couleurs que le reste : fond, accent doré, Georgia.
