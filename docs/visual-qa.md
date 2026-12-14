# Inspection visuelle — 30 octobre 2026

## Méthode et preuves
Application Electron réelle dans des profils isolés, sources et galeries de test explicitement marquées TEST. Captures de viewports CSS 1366×768, 1440×900, 1920×1080, 2560×1440 par CDP dans Electron (pas affirmation de quatre moniteurs physiques). Chrome mobile émulé et tablette pour le client. Dimensions exactes dans verification-cinematic/captures.json.

Captures : overview-*, collections-*, gallery-*, signature-1366.png, kits.png, compare.png, deliveries-final-files.png, empty-overview.png, contact-300.png, reflow-720.png et reduced-motion-overview.png. Concepts A/B/C : arena-a.png / arena-b.png / arena-c.png. Client mobile HTTPS : verification-galeries/android-*.png, iphone-format-livraison-https.png et tablette-selection-https.png.

## Passe critique distincte
Les premières captures ont révélé des métadonnées trop petites. Correction : libellés principaux du rail et de la production augmentés, textes secondaires relevés, miniatures initiales de planche-contact agrandies. Nouvelle capture aux quatre résolutions : aucune barre de débordement horizontal.

La palette des épreuves et les marges de chaque ratio sont conservées : pas d’original déformé ou modifié. Les couvertures utilisent les aperçus réels et gardent les ratios. Les propriétés sont isolées du contenu et masquables. Le rail se rétracte ; les fenêtres étroites empilent les propriétés.

La vue Livraison montrait initialement les épreuves source : correction vers les vrais aperçus des fichiers finaux et leur nombre. Retest : Fichiers finaux et deux fichiers réels, sans faux badges de choix client.

Menu contextuel : flèches, Échap et retour du focus contrôlés. Annulation de la révocation groupée conserve la sélection de travail. Palette Ctrl K et visionneuse clavier contrôlées. Les captures de reduced motion montrent les mêmes informations, sans transitions.

## Lisibilité et accessibilité
Sept couples de texte/fond mesurés dans le rendu final : contrastes de 6,35 à 16,60, tous au-dessus de 4,5. Détail dans accessibility-and-final-files.json. Échantillonnage et navigation clavier réussis ; cela ne certifie pas toute l’application WCAG. Aucun lecteur d’écran externe testé.

## Limites visuelles explicites
Pas de téléphone physique ni de Safari réel. L’interface desktop conserve son minimum natif 1060×720 ; le reflow à 720 CSS px a été testé pour les fenêtres/zooms réduits, pas une promesse d’app desktop mobile. La galerie web a été contrôlée jusqu’à 320 px. Les choix artistiques constituent une revue interne séparée, sans panel utilisateur ni QA humaine indépendante externe.
