# Parcours utilisateur — revue du 30 octobre 2026

Périmètre : direction Cinematic Editorial conservée. Revue du code existant, pas nouveau test utilisateur ni nouvelle validation visuelle. Le lien HTTPS stable reste hors de cette étape, conformément à « on y revient ».

## Utilisateurs et tâches
Photographe : préparer son identité, signer/exporter, partager une séance, récupérer les choix, retoucher dans son logiciel habituel et livrer. Client : comprendre son quota, choisir sans télécharger les originaux, confirmer, télécharger les fichiers finaux.

## Contrat de parcours à atteindre
| Parcours | Entrée et actions | Réussite visible | Erreur et récupération |
|---|---|---|---|
| Premier lancement | Accueil → Signer mes photos ou Galeries clients ; proposer le kit au moment utile | Première tâche explicite, bibliothèque vide compréhensible | Pas de configuration obligatoire sans rapport avec la tâche |
| Kit de marque | Nouveau kit → importer → détourage/négatif → avant/après → variantes → valider → enregistrer/utiliser | Nom du kit actif et aperçu réels | Motif d’enregistrement indisponible, réglages conservés, annulation sans mutation |
| Signature | Importer → choisir un kit → analyser → vérifier les cas incertains → exporter | Résumé prêts/à vérifier/erreurs, destination réelle, ouvrir le résultat | Fichiers incompatibles explicités, traitement interrompu reprenable lorsque prévu, aucun original écrasé |
| Vérification | Filtre À vérifier → ouvrir → déplacer/taille/variante → valider → suivant | Parcours limité aux photos restantes à vérifier, fin explicite | Échec de sauvegarde visible, rester sur la photo |
| Identifier | Choisir une photo → lire la signature → consulter le résultat | Créateur connu / identifiant inconnu / aucun marquage distingués | Expliquer le registre local et les limites ; permettre une autre photo |
| Préparer une séance | Nouvelle séance → client/forfait/quota → photos → préparer les aperçus | Galerie prête, nombre réel de photos et prochaine action | Saisie conservée, attente intelligible, erreur récupérable ; pas de promesse de progression fictive |
| Partager | Activer HTTPS → vérifier accès → copier lien ET communiquer le code | Confirmation de copie, expiration, dépendance PC/app clairement visibles | HTTPS indisponible : réessayer ; ne pas présenter une URL locale comme partage distant |
| Client : sélectionner | Lien → code → photos → choix jusqu’au quota → récapitulatif → confirmation explicite | Choix enregistrés puis confirmation verrouillée clairement distincts | Quota atteint, mauvais code, coupure, expiration et révocation expliqués ; choix déjà enregistrés conservés |
| Retoucher | Sélection confirmée → ouvrir le sous-dossier source → retouches externes | Dossier créé et accessible ; noms des fichiers sélectionnés | Copie en échec : réessayer sans écraser les originaux ; réouverture du choix signalant les conséquences |
| Livrer | Ajouter les fichiers finaux → vérifier leurs aperçus/nombre → partager la livraison | Lien de livraison distinct de la sélection | Mauvais fichiers : corriger avant envoi ; code absent : renouvellement explicitement annoncé |
| Client : télécharger | Lien de livraison → code → aperçu → fichier ou ZIP | Fichiers finaux accessibles, instructions simples | Interruption et lien expiré expliqués ; ne pas afficher de statut « téléchargé » non mesuré |
| Reprendre une séance | Accueil/galeries → retrouver client/statut → reprendre l’action utile | Même séance et données après redémarrage | PC hors ligne / partage arrêté distinguer de galerie supprimée |

## Observations et priorités
1. app/Galleries.tsx : formulaire de création et opérations longues partagent un booléen busy ; la création garde le libellé « Créer la galerie » avec spinner. Améliorer le retour pendant la préparation, sans pourcentage inventé.
2. app/Galleries.tsx : copie de lien et code sont séparés ; les codes restent seulement en mémoire et disparaissent au redémarrage. Rendre explicite le moment où transmettre le code, sans enregistrer un secret en clair pour simplifier l’UX.
3. app/Galleries.tsx : les trois étapes existent, mais plusieurs actions coexistent dans l’inspecteur. Donner une action principale selon l’état réel : partager / ouvrir la sélection / préparer la livraison / copier la livraison.
4. app/main.tsx : kit, analyse, contrôle et export existent ; vérifier leur compréhension sur un premier lancement vide, pas uniquement sur un atelier déjà configuré.
5. app/BrandKits.tsx : raison du bouton désactivé, actualisation et approbation existent déjà. Tester leur compréhension ; éviter une seconde mécanique de validation concurrente.

## Ordre de travail proposé
A. Signature et kits ; B. création et partage de séance ; C. sélection client et retour photographe ; D. livraison et reprise après interruption.
Pour chaque lot : état vide → cas normal → erreur → reprise → résultat vérifiable, clavier et petit écran lorsque pertinent. Profil de test isolé, données réelles non modifiées. Aucun test supplémentaire exécuté pendant cette revue.
