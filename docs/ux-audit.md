# Audit UX — SIGNÉ, 30 octobre 2026

## Périmètre et méthode
Inventaire du projet existant (hors dépendances et binaires générés), lecture des sources applicatives, contrats IPC/HTTP, stockage et tests. Les captures de l’ancienne interface dans verification-* complètent l’historique, la refonte sera vérifiée sur des profils isolés. Instructions AGENTS.md fournies dans la conversation et skill AWEMA Design Intelligence lus. Aucun AGENTS.md additionnel trouvé dans le projet.

## Stack et structure
Electron 41 (desktop.cjs, preload.cjs), React 19 / TypeScript strict / Vite 7, lucide-react, Manrope locale. Aucun routeur : sections React home/atelier/galleries et hash de fenêtre. Moteur Python empaqueté, Pillow, OpenCV, segmentation humaine et TrustMark. Tests Playwright existants et Chrome installé. Aucun kit QA ni nouvelle dépendance nécessaire.

## Données et contrats
Atelier : SQLite sous APPDATA/AwemA SIGNÉ/atelier ; projet sérialisé, registre invisible et table brand_kits. Galeries : JSON atomique sous APPDATA/AwemA SIGNÉ/galeries, aperçus JPEG filigranés, copies de livraison et ZIP. RPC JSON-lines entre Electron et Python ; IPC validé par fenêtre/trame ; API HTTP locale protégée par code/cookie, quota, expiration et confirmation. Tunnel Cloudflare temporaire. Les sources et fichiers utilisateur restent hors du repository.

## Cartographie
- app/main.tsx : atelier, filtre À vérifier, éditeur de placement, import, export, lecture invisible et modales.
- app/Home.tsx : accueil à deux cartes illustratives, comptes réels mais aucune couverture de galerie.
- app/Galleries.tsx : liste de séances, création, quota, partage HTTPS, récupération de sélection, livraison et révocation.
- app/BrandKits.tsx : bibliothèque, détourage avant/après, négatif, création/édition/suppression avec validation.
- gallery-client : code, grille de preuves, choix provisoire, confirmation définitive, ZIP et fichiers finaux.

## Opérationnel à préserver
Import original non destructif ; logos par espace négatif ; placement manuel ; filtres ; export par défaut sous resultat/SIGNE_* ; TrustMark et registre ; kits de marque ; quotas côté serveur ; sélection sauvegardée et verrouillée ; sous-dossier automatique dans la source ; liens distincts sélection/livraison ; codes et révocation ; téléchargements individuels/ZIP ; restauration au redémarrage.

## Absences vérifiées
Pas d’albums ou sections de galerie, commentaires client, paiement, édition des métadonnées de présentation, suivi des téléchargements ou événement « lien envoyé ». Aucun de ces statuts/fonctions ne sera simulé. Pas de stockage cloud. Quick Tunnel non permanent ; test physique 4G et Safari non couverts par les émulations existantes.

## Défauts UX/visuels
P1 : accueil orienté fonctions et abstractions décoratives plutôt que projets réels ; galeries réduites à une liste de texte, aucune planche-contact pour le photographe ; propriétés/partage/livraison mélangés dans une longue page ; navigation horizontale peu évolutive. P2 : charte jaune très contrastée qui concurrence la photo ; CSS accumulée ; titres fonctionnels et éditoriaux peu différenciés ; aucune vue dédiée aux sélections ou livraisons ; pas de commande rapide ni comparaison. Visionneuse client limitée à une image, aucune flèche/clavier, galerie mobile utilitaire.

## Résolutions
Fenêtre Electron minimum 1060×720, défaut 1480×940. Les tests antérieurs couvrent 1060×720 et le client mobile ; les quatre résolutions du brief devront être recapturées après refonte (1366×768, 1440×900, 1920×1080, 2560×1440).

## Nécessité technique limitée
Les galeries retournent uniquement les noms/IDs des photos. Une lecture IPC additionnelle de leurs aperçus déjà filigranés est nécessaire aux couvertures et planches-contact. Elle restera privée au desktop, bornée et en lecture seule, sans modification de schéma, des anciennes réponses ni du contrat HTTP client. Aucun original n’est envoyé dans les grilles.

## Restauration
Repository Git initialisé dans l’application existante, tags before-cinematic-editorial et before-cinematic-editorial-complete avant changements applicatifs. Modèles, runtime et dépendances non versionnés restent sur disque ; données utilisateur non ajoutées à Git.

## Arbitrage initial
Architecture modulaire C, hiérarchie éditoriale B, visionneuse immersive A. La demande utilisateur nomme explicitement la direction et demande de choisir la meilleure combinaison puis poursuivre ; cette autorisation récente couvre la sélection après comparaison. Les fonctions non existantes sont exclues plutôt que dessinées sans effet.

## Inventaire complémentaire
- .gitignore
- Apercu-Abidjan-Media.png
- Apercu-atelier.png
- Apercu-editeur.png
- desktop.cjs
- galeries-atelier-test.png
- galeries-test-https.json
- galeries-tests.json
- galleries.cjs
- index.html
- Lancer-SIGNE.cmd
- LISEZ-MOI.txt
- package-lock.json
- package.json
- preload.cjs
- SIGNE - AwemA.lnk
- TEST-GALERIES.txt
- TEST-KITS-MARQUE.txt
- TEST-TELEPHONE.txt
- tsconfig.json
- validation-12-acceptee.json
- VALIDATION.txt
- Verification-332-photos.json
- Verification-lot-valide.json
- vite.config.ts
- .adi\brief.md
- .adi\concepts.md
- .adi\decision.md
- .adi\design-system.md
- .adi\quality-report.md
- .adi\research.md
- .adi\ux-review.md
- .adi\visual-review.md
- app\BrandKits.tsx
- app\Galleries.tsx
- app\Home.tsx
- app\main.tsx
- app\Navigation.tsx
- app\style.css
- engine\aesthetic.py
- engine\awema-engine.spec
- engine\brand_kits.py
- engine\gallery_assets.py
- engine\main.py
- engine\negative_space.py
- engine\requirements.lock
- engine\trustmark-ready.json
- gallery-client\client.css
- gallery-client\client.js
- gallery-client\index.html
- licenses\PPHumanSeg-LICENSE.txt
- licenses\PYTHON-NOTICES.txt
- licenses\TrustMark-LICENSE.txt
- licenses\YuNet-LICENSE.txt
- public\awema-logo.png
- public\awema.ico
- public\Manrope-LICENSE.txt
- public\Manrope.ttf
- tests\aesthetic_test.py
- tests\brand_edit_test.py
- tests\brand_edit_ui.cjs
- tests\brand_kits_test.py
- tests\brand_kits_ui.cjs
- tests\brand_negative_test.py
- tests\brand_ui.cjs
- tests\engine_test.py
- tests\export_root_test.py
- tests\galleries.cjs
- tests\galleries_folders.cjs
- tests\mobile_https.cjs
- tests\negative_space_test.py
- tests\packaged_test.py
- tests\placement_test.py
- tests\placement_ui.cjs
- tests\preview_batch_test.py
- tests\review_export_ui.cjs
- tests\review_import_test.py
- tests\ui.cjs
- tests\watermark-results.json
- tests\watermark_test.py
- verification-galeries\accueil-1060.png
- verification-galeries\accueil-application.png
- verification-galeries\accueil-desktop.png
- verification-galeries\android-confirmation-https.png
- verification-galeries\android-livraison-https.png
- verification-galeries\android-selection-https.png
- verification-galeries\iphone-format-livraison-https.png
- verification-galeries\photographe-selection-recue.png
- verification-galeries\rapport.json
- verification-galeries\tablette-selection-https.png
- verification-galeries\test-telephone-actif.json
- verification-kits\01-comparaison-avant-apres.png
- verification-kits\02-bibliotheque.png
- verification-kits\03-bibliotheque-1060.png
- verification-kits\04-negatif.png
- verification-kits\05-modifier-kit.png
- verification-kits\06-kit-modifie-bibliotheque.png
- verification-kits\07-suppression-persistante.png
- verification-kits\rapport-edition-ui.json
- verification-kits\rapport-modification.json
- verification-kits\rapport-moteur.json
- verification-kits\rapport-negatif.json
- verification-kits\rapport-ui.json
- verification-parcours\export-resultat.png
- verification-parcours\rapport-racine.json
- verification-parcours\rapport.json
- demo-galeries\finales\TEST-finale-01.jpg
- demo-galeries\finales\TEST-finale-02.jpg
- demo-mobile\shoot\photo-0.jpg
- demo-mobile\shoot\photo-1.jpg
- demo-mobile\shoot\photo-2.jpg
- demo-mobile\shoot\Selection_Client_de_demonstration_08c8a8d5_v1\photo-0.jpg
- demo-mobile\shoot\Selection_Client_de_demonstration_08c8a8d5_v1\photo-1.jpg
- engine\models\face_detection_yunet_2023mar.onnx
- engine\models\human_segmentation_pphumanseg_2023mar.onnx
- engine\reviews\negative-space-v2.json
- public\kits\abidjan-media\abidjan-media-blanc.png
- public\kits\abidjan-media\abidjan-media-noir.png
- public\kits\abidjan-media\abidjan-media-normal.png
- public\kits\abidjan-media\abidjan-media-sans-fond.png
- public\kits\abidjan-media\logo-source.png