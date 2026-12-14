# Variante minimale proactive — concepts à valider

30/10/2026. Branche experiment/ux-minimale-proactive. Pas de changement de production ni de données. Direction actuelle conservée sur master. Identité SIGNÉ, Manrope, palette charbon et accent fonctionnel conservés. Nouvelle architecture à valider avant implémentation.

## A — Assistant séquentiel
Accueil : deux entrées Signer / Partager une séance. Intérieur Signature : une étape à la fois, Importer → Identité → Vérifier → Exporter ; grande image centrale et bouton Continuer en bas. Navigation Retour et progression explicites. Réglages en panneau ponctuel. Très guidé, mais impose plus d’étapes aux habitués. Photographie plein espace, titre discret sans décoration ; progression textuelle accessible.

## B — Atelier contextuel (recommandé)
Accueil : un bloc Reprendre, une seule action mise en avant selon l’état réel ; Nouveau travail en action secondaire avec choix Signer / Galerie. Intérieur Signature : photo au centre, bandeau compact « 8 photos à vérifier », bouton Vérifier ; après contrôle, Exporter devient principal. Kit/placement accessibles dans un panneau Réglages, jamais perdus. Dans une séance : partager, ouvrir la sélection ou préparer la livraison selon état ; les autres actions sous Plus. Navigation étroite, titres Manrope, peu de chrome. Avantage : moins d’actions visibles sans imposer de tunnel. Risque : recommandation erronée ; toujours permettre de changer de tâche. Aucun lancement automatique d’export, d’envoi ou de suppression.

## C — Tableau des prochaines actions
Accueil : file de cartes À vérifier / À retoucher / À livrer, fondées sur les données. Intérieur : une tâche isolée avec grande photo, contexte client et bouton Terminer ; passage à la tâche suivante. Composition en liste priorisée, titres éditoriaux et miniatures sobres. Avantage : multi-clients efficace. Risque : mélange signature/galeries et priorité chronologique qui ne reflète pas l’urgence réelle ; nécessiterait une priorité explicite à terme.

## Comparaison
A : clarté premier usage forte, vitesse expert moyenne, implémentation moyenne, priorité facile à expliquer.
B : clarté forte, vitesse expert forte, réutilisation des composants forte, adaptation déterministe à tester.
C : visibilité multi-clients forte, vitesse forte, priorité métier incertaine et périmètre plus large.

## Recommandation et recette
B. Une action principale, deux secondaires maximum hors navigation ; réglages avancés à la demande ; adaptation à l’état métier et à la largeur, sans déplacer la navigation de façon imprévisible. Ne pas confondre proactivité et IA : règles locales explicables d’abord. Premier prototype sur profil isolé, vide puis lot en cours puis sélection confirmée ; vérifier erreurs/interruption, clavier et fenêtres demandées. Recherche de la refonte précédente disponible dans .adi/research.md, pas nouvelle étude utilisateur réalisée. Validation utilisateur encore attendue.
