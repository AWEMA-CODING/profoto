# Retouche (individuelle, par lot, intelligente)

Ajoutée le 14/12/2026. Écran **Retouche** dans la navigation (et sur l'accueil guidé).

## Ce que fait le photographe

- **Individuelle** : curseurs Lumière (exposition, contraste, hautes lumières, ombres, blancs, noirs, courbe de tons en 3 points : ombres, tons moyens, hautes lumières, avec le graphique de la courbe sous les curseurs — extrémités fixes, courbe toujours croissante, zéro = aucun changement, ±100 déplace un point de ±0,12, soit à l'ancre des ombres l'effet du curseur Ombres à +100), Couleur (température, teinte, vibrance, saturation), Portrait (éclairer les visages, lisser la peau), Détails (clarté, netteté, réduction du bruit), Cadrage (redresser ±15°, formats, recadrage en déplaçant le cadre). Bouton Avant, ou touche `\`, pour voir l'original. Double-clic sur un nom de réglage pour le remettre à zéro.
- **Par lot** : sélection multiple (Ctrl/Maj + clic, Ctrl+A), copier-coller de réglages par groupes, préréglages enregistrés, retour à l'original, export de la sélection ou de toute la liste.
- **Intelligente** :
  - Retouche automatique : exposition, balance des blancs, ombres et hautes lumières, contraste. Un visage qui reste sombre est éclairé localement, sans délaver la peau ni lever les noirs.
  - Harmonisation d'une série : chaque photo est rapprochée de la luminosité et de la couleur médianes de la série.
  - Portraits : détection des visages (YuNet).
- **Intensité de l'automatique** : après « Retouche automatique », un curseur dose le résultat de 0 à 150 %. Le moteur garde les réglages calculés (`autoBase`) et ne déplace que leur part ; les réglages faits à la main ensuite sont conservés, et les allers-retours sont exacts. Le bouton « Auto » du lot accepte aussi une intensité (`intensity`). « Original » ou un collage complet retirent le curseur.
- **Par zones (offre payante)** : section « Visage, peau et reste ». La photo est découpée en trois zones, chacune avec ses propres réglages (exposition, contraste, hautes lumières, ombres, température, teinte, saturation, clarté, lissage) :
  - **Visage** : la peau du visage seulement ;
  - **Peau** : toute la peau (visage, cou, bras, mains) ;
  - **Reste** : tout le reste (fond, vêtements, cheveux).

  Le bouton « Voir la zone » la surligne en turquoise sur l'aperçu.
- **Depuis une sélection client confirmée** : le bouton « Retoucher dans Profoto » importe directement les photos choisies.

## Règles de qualité (non négociables)

1. L'original n'est **jamais modifié**. Chaque photo garde une *recette* JSON ; tout est appliqué à l'export.
2. Une photo **sans retouche** est exportée **identique à l'original, octet pour octet**.
3. Une photo retouchée est enregistrée :
   - en JPEG 4:4:4, qualité 95 par défaut (réglable de 90 à 100), ou en PNG ;
   - avec son profil couleur ICC et ses métadonnées EXIF ;
   - avec l'orientation de l'appareil appliquée.
4. L'aperçu et l'export donnent le même rendu : les rayons des flous et de la netteté sont proportionnels à la taille de l'image.
5. Rien n'est écrasé : chaque export crée un nouveau dossier `Profoto_Retouche_<date>_<code>`.

## Code

| Fichier | Rôle |
|---|---|
| `engine/retouch.py` | Moteur : recettes, rendu, auto, harmonisation, session, préréglages, export. Chargé depuis le disque par `engine/main.py` (préfixe `retouch_`) : on peut le modifier **sans reconstruire** `profoto-engine.exe`. |
| `app/Retouch.tsx`, `app/retouch.css` | Écran Retouche. |
| `desktop.cjs` | Actions `retouch_*` autorisées, plus `retouch_open_output`, qui ouvre le dossier exporté. |
| `tests/retouch_test.py` | 14 vérifications du moteur. |
| `tests/retouch_ui.cjs` | Parcours complet dans l'application (12 vérifications). |
| `engine/segment.py` | Découpe des portraits pour les zones (futur module payant `retouch_pro`). |
| `tests/retouch_zones_test.py` | 6 vérifications des zones, dont la couverture des visages à peau foncée. |
| `tests/retouch_gallery_ui.cjs` | Raccourci depuis une sélection client confirmée, en mode guidé et en mode atelier. |

Données : `%APPDATA%\Profoto\atelier\retouche\session.json` et `presets.json`.

## Version gratuite et Profoto Pro

- **Noyau libre** : `engine/retouch.py` (recettes, rendu de tous les réglages, import, aperçus, export).
- **Module payant** : `engine/retouch_pro.py` (retouche automatique et son intensité, harmonisation, préréglages) et `engine/segment.py` (zones). Le noyau les charge depuis le disque s'ils sont présents.
- **Sans module Pro** :
  - ces appels sont refusés avec le message « Fonction de Profoto Pro (abonnement)… » ;
  - les réglages Portrait et Zones d'une photo ne peuvent plus être modifiés, mais restent rendus et exportés ;
  - l'écran affiche des cadenas.
- **Essai :** `PROFOTO_SANS_PRO=1` simule la version gratuite.

## Découpe des portraits (zones) — fichiers hors git

Ces fichiers ne sont pas suivis par git, comme `engine/models/` et `runtime/`. Ils doivent être copiés avec l'application.

| Fichier | Source | Licence | Taille | SHA-256 |
|---|---|---|---|---|
| `engine/models/selfie_multiclass_256x256.tflite` | Google MediaPipe « Selfie Multiclass 256×256 », lien officiel de la page Image Segmenter : `huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Multiclass` | Apache 2.0 (fiche du modèle) | 16,4 Mo | `c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0` |
| `engine/models/selfie_multiclass_model_card.pdf` | Fiche du modèle (Google) | — | 1,4 Mo | `59372fce0666d4c75b3877540fa77f80ac4b2a0f75e914711417f85fc490a9e6` |
| `runtime/pylibs/ai_edge_litert/` | LiteRT 2.4.1 de Google (`ai-edge-litert`, wheel Windows cp312). On ne garde que l'interpréteur : `__init__.py`, `interpreter.py`, `metrics_*.py`, `_pywrap_litert_interpreter_wrapper.pyd` et `pywrap_litert_common.dll`. | Apache 2.0 (`LICENSE` copié) | 9,2 Mo | — |

- **Dans le paquet :** `scripts/Ajouter-Zones-Au-Paquet.ps1` copie ces fichiers dans le dossier distribué ; `Installer-Profoto.ps1` vérifie leur présence.
- **Pourquoi LiteRT :** OpenCV ne sait pas exécuter ce modèle (couche `TRANSPOSE_CONV` et opérations du Vision Transformer non prises en charge).
- **Pas de reconstruction du moteur :** `engine/segment.py` ajoute `runtime/pylibs` au chemin Python. Le moteur empaqueté (`profoto-engine.exe`, Python 3.12, NumPy 2.5) charge LiteRT depuis le disque. C'est vérifié avec le vrai exe.
- **Sans ces fichiers :** l'app affiche la section avec un cadenas. Une photo qui a des réglages par zone ne peut pas être exportée, avec un message clair. Tout le reste fonctionne.
- **Peaux foncées :** selon la fiche de Google, le modèle est moins précis sur les teintes 9–10 de l'échelle Monk (IoU 68 contre 77 en moyenne). Deux compensations :
  - une deuxième passe rapprochée autour de chaque visage détecté (les 6 plus grands) ;
  - un affinage des bords sur l'image (filtre guidé).

  Test sur 28 visages à peau foncée (21 photos locales, hors dépôt) : 96 % bien couverts. Le seul visage hors zone est un visage imprimé sur une affiche, c'est le comportement voulu.
- **Cohérence aperçu/export :** les masques sont toujours calculés depuis la copie de 1 600 px, puis agrandis. L'aperçu et l'export utilisent donc exactement la même découpe.

## Performances mesurées (PC de développement)

- Aperçu : environ 0,4 s pendant le glissement d'un curseur (copie de 1 000 px), environ 1,8 s au relâchement (1 600 px), avec tous les réglages actifs.
- Découpe des zones : 0,3 à 0,5 s par portrait, 1 à 2 s pour une photo de groupe ; calculée une fois par photo, puis gardée en mémoire.
- Export d'une photo de 24 Mpx : environ 17 s avec tous les réglages, 1 à 3 s pour un réglage simple (exposition, couleur).

## Pistes suivantes

- Paralléliser l'export sur plusieurs cœurs.
- Ajouter un réglage TSL par couleur.
- Accepter les fichiers RAW (pour l'instant : JPEG et PNG seulement).
