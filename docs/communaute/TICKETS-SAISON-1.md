# Les 12 premiers tickets de la saison 1

> Prêts à copier dans le dépôt public (un ticket = une issue). Brouillon du 14/12/2026.
> Rôles : voir `DECOUPAGE-EQUIPE.md` §4. Difficulté : ★ facile, ★★ moyen, ★★★ demande de bien connaître le projet.
> Les anciens tickets 1 à 3 (réparer les tests périmés) sont déjà faits : ils sont remplacés par les tickets 1 à 3 ci-dessous.

Chaque ticket suit le même modèle : **Pourquoi**, **Où regarder**, **C'est fini quand**.

---

## 1. Lancer les tests du moteur à chaque PR ★★ — R1 Construction, R5 Tests

- **Pourquoi :** une PR ne doit pas pouvoir casser l'export sans que personne ne le voie.
- **Où regarder :** `tests/*_test.py` (Python, rapides), `docs/INSTALLER-POUR-DEVELOPPER.md`.
- **C'est fini quand :**
  - un workflow GitHub Actions (Windows) installe Python 3.12 et les dépendances ;
  - il lance au moins `retouch_test.py` et `retouch_zones_test.py` à chaque PR ;
  - un test rouge bloque la fusion.

## 2. Une seule commande pour lancer les tests rapides ★ — R5 Tests

- **Pourquoi :** aujourd'hui, il faut connaître le nom de chaque fichier de test.
- **Où regarder :** `package.json` (scripts), dossier `tests/`.
- **C'est fini quand :**
  - `npm test` lance les tests Python du moteur et affiche un résumé clair (réussis / échoués) ;
  - les tests longs (interface Electron) ont leur propre commande, `npm run test:ui`, documentée.

## 3. Retouche : remettre un groupe de réglages à zéro ★ — R3 Retouche, R4 Interface

- **Pourquoi :** on peut remettre un curseur à zéro (double-clic), mais pas toute la section Lumière ou Couleur d'un coup.
- **Où regarder :** `app/Retouch.tsx` (composant `Editor`, sections `SECTIONS`), appel moteur `retouch_reset` avec `groups`.
- **C'est fini quand :**
  - chaque section a un petit bouton « Remettre à zéro » visible au survol ;
  - le bouton n'agit que sur le groupe de sa section ;
  - un test est ajouté à `tests/retouch_ui.cjs`.

## 4. Retouche : courbe de tons simple (3 points) ★★★ — R2 Moteur d'image, R3 Retouche

- **Pourquoi :** c'est l'outil le plus demandé par les photographes après l'exposition.
- **Où regarder :** `engine/retouch.py` (`FIELDS`, `clean_recipe`, `render`), `docs/retouche.md`.
- **C'est fini quand :**
  - la recette accepte 3 points (ombres, tons moyens, hautes lumières) ;
  - l'aperçu et l'export donnent le même rendu ;
  - une photo sans courbe reste identique, octet pour octet ;
  - les tests sont complétés.

## 5. Retouche : histogramme de la photo affichée ★★ — R3 Retouche, R4 Interface

- **Pourquoi :** il aide à voir si une photo est trop sombre ou brûlée.
- **Où regarder :** appel `retouch_preview` (renvoie l'aperçu), `app/Retouch.tsx`.
- **C'est fini quand :**
  - un petit histogramme (luminosité et R, V, B) s'affiche au-dessus des réglages ;
  - il se met à jour avec l'aperçu, sans le ralentir de façon visible.

## 6. Retouche : réglages par couleur (8 teintes) ★★★ — R2 Moteur d'image, R3 Retouche

- **Pourquoi :** pour corriger un ciel trop cyan ou une peau trop orange sans toucher au reste.
- **Où regarder :** `engine/retouch.py` (`render`, étape couleur).
- **C'est fini quand :**
  - teinte, saturation et luminance sont réglables pour 8 couleurs ;
  - les transitions entre couleurs sont douces ;
  - les tests et la documentation sont complétés.

## 7. Retouche : export plus rapide sur plusieurs cœurs ★★ — R2 Moteur d'image

- **Pourquoi :** une séance de 300 photos met plusieurs minutes à s'exporter.
- **Où regarder :** `Retouch.export` dans `engine/retouch.py`.
- **C'est fini quand :**
  - l'export traite plusieurs photos en parallèle (nombre de cœurs moins un) ;
  - l'annulation et la barre de progression marchent toujours ;
  - le gain est mesuré et noté dans la PR.

## 8. Interface : textes de l'écran Retouche dans un fichier de traduction ★★ — R4 Interface

- **Pourquoi :** c'est le modèle pour traduire toute l'app en anglais.
- **Où regarder :** `app/Retouch.tsx`.
- **C'est fini quand :**
  - tous les textes visibles sont dans `app/i18n/fr.ts` (ou équivalent) ;
  - un `en.ts` contient leur traduction ;
  - l'app reste en français par défaut.

## 9. Interface : raccourcis pour changer d'écran ★ — R4 Interface

- **Où regarder :** `app/` (navigation), aide F1 (`app/UserGuide.tsx`).
- **C'est fini quand :**
  - Ctrl+1 à Ctrl+6 ouvrent les écrans principaux ;
  - la liste des raccourcis apparaît dans l'aide F1.

## 10. Docs : schéma de l'architecture ★ — R6 Docs

- **C'est fini quand :** `docs/architecture.md` montre, avec un schéma simple (Mermaid), les liens entre :
  - l'application PC (Electron) ;
  - le moteur Python ;
  - la galerie client ;
  - le service en ligne (privé).

  Il explique en une phrase le rôle de chaque partie.

## 11. Docs : guide « ajouter un réglage de retouche » ★★ — R6 Docs, R3 Retouche

- **C'est fini quand :** `docs/ajouter-un-reglage.md` explique pas à pas, sur un exemple réel, comment ajouter un réglage :
  - la recette (`FIELDS`, `GROUPS`) ;
  - le rendu ;
  - le curseur dans l'écran ;
  - les tests.

## 12. Moteur : générer les images de test ★★ — R5 Tests, R2 Moteur d'image

- **Pourquoi :** le dépôt public ne doit contenir aucune vraie photo de client.
- **Où regarder :** `tests/` (photos utilisées), `../../work/fixtures` (copie locale actuelle).
- **C'est fini quand :**
  - un script crée les images de test (portrait synthétique, paysage, dominante de couleur, photo sombre) ;
  - tous les tests tournent avec ces images seulement.

---

## À écrire ensuite (repérés en préparant le dépôt public, 14/12)

- **Ne plus dépendre du dossier `work\` à côté du dépôt** : environnement Python et images de test dans le dépôt (`.venv`, `tests/fixtures`). R1, R5.
- **Passer à Electron 45** : la version 41 a des failles connues (permissions USB/HID, cookies SameSite), signalées par `npm audit`. R1.
- **Kit de marque d'exemple** pour `tests/placement_ui.cjs`, qui utilise aujourd'hui le kit d'un client, absent du dépôt public. R5.
- **`tests/mobile_https.cjs`** : à remettre à jour ; il ouvre un vrai lien public, donc à lancer seulement avec l'accord d'AWEMA. R5.
