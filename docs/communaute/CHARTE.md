# Charte du projet — Profoto × AfroCodeurs

> Version 0.2 du 14/12/2026. Les passages marqués **[À CONFIRMER]** sont encore des propositions.
> **Nom :** le projet garde le nom « Profoto » jusqu'au déploiement de la solution (décision AWEMA du 14/12). Un autre nom pourra être choisi ensuite.
> **AWEMA :** la société n'est pas encore immatriculée. D'ici là, son fondateur agit en son nom personnel pour le projet (accord de contribution compris), puis transférera ses droits et engagements à la société.

## 1. Pourquoi ce projet

Ce projet est le **premier projet commun de la communauté AfroCodeurs**. Il montre ce que des développeuses et développeurs africains peuvent construire ensemble : un logiciel professionnel, utilisé par de vrais photographes, maintenu en public.

Le logiciel aide les photographes à **livrer leur travail** : galerie de sélection pour le client, livraison des photos finales **exactement telles que le photographe les a exportées**, signature, livre photo et retouche (individuelle, par lot, intelligente).

## 2. La forme : un noyau libre, une offre payante

| | Noyau communautaire | Offre payante |
|---|---|---|
| Contenu | Application PC (Windows, Mac), moteur d'image, galeries et livraison depuis le PC, signature et filigrane de base, livre photo de base, **retouche individuelle** (tous les curseurs, recadrage) et **copier-coller simple de réglages** | Service en ligne (lien permanent, stockage, paiement du client), **retouche intelligente** (automatique, visages, harmonisation d'une série), **préréglages de séance**, kits de marque avancés, plusieurs postes, support prioritaire |
| Licence | **GPL-3.0** | Propriétaire (AWEMA) |
| Dépôt | Public : [github.com/AWEMA-CODING/profoto](https://github.com/AWEMA-CODING/profoto) (pourra rejoindre une organisation AfroCodeurs) | Privé, AWEMA |
| Prix | Gratuit, sans limite de durée, sans filigrane imposé | Abonnement |

**Règle de partage :** tout ce qui fonctionne seul sur le PC du photographe est gratuit. Ce qui demande un serveur, ou qui fait gagner beaucoup de temps à un pro, est payant.

**Promesse :** une fonction gratuite ne devient jamais payante. La version gratuite reste complète pour travailler.

## 3. Qui fait quoi

- **AWEMA** est le **mainteneur principal** : vision produit, dernier mot sur les décisions, exploitation commerciale, financement de l'infrastructure.
- **L'équipe cœur** (3 à 5 personnes, dont AWEMA) relit et fusionne les contributions, et accompagne les nouveaux.
- **Les contributeurs et contributrices** proposent du code, des tests, de la documentation, des traductions, du design.
- **Les photographes testeurs** donnent leurs retours sur de vrais travaux.

Une personne rejoint l'équipe cœur après au moins une saison de contributions régulières, sur proposition de l'équipe.

## 4. Comment on décide

1. **Petits changements :** une demande de fusion (PR), relue par un mainteneur.
2. **Gros changements** (architecture, nouvelle fonction majeure, frontière gratuit/payant) : une **RFC**, c'est-à-dire une courte proposition écrite publiée dans GitHub Discussions. Une semaine de discussion, puis décision.
3. **En cas de désaccord,** AWEMA tranche et explique sa décision par écrit.
4. Quand la communauté aura grandi, un **comité** élu parmi les contributeurs actifs pourra prendre ces décisions **[À CONFIRMER : échéance]**.

## 5. Ce que chacun y gagne

- **Reconnaissance :**
  - nom dans la liste des contributeurs de l'application et du site ;
  - projet présenté dans l'Atlas des solutions d'AfroCodeurs ;
  - **attestation de contribution** signée par AWEMA à la fin de chaque saison.
- **Partage des revenus :** sur le **bénéfice** des abonnements Profoto Pro (revenus encaissés moins les frais), **70 % vont à AWEMA** et **30 % vont dans une cagnotte de contributions**, répartie entre les contributeurs à la fin de chaque saison selon une règle publique :
  - primes sur les tickets marqués « prime » ;
  - part au prorata des contributions validées.
  - **[À CONFIRMER]** : liste des frais déduits pour calculer le bénéfice (serveur, frais de paiement, impôts, salaires ?) ; part de la cagnotte réservée aux primes ; ce qui compte comme « contribution validée » (PR fusionnée, ticket fermé, relecture, test photographe).
- **Missions payées :** les contributeurs actifs sont sollicités en priorité pour les missions rémunérées sur l'offre payante, sous contrat de prestation.
- **Apprentissage :** parrainage, relecture de code par des personnes plus expérimentées, travail sur un vrai produit en production.

Les montants versés et la règle de répartition sont publiés à chaque fin de saison.

## 6. Les règles

- **Licence :** le noyau est sous GPL-3.0. Le code des contributions reste libre.
- **Accord de contribution (CLA) :** chaque contributeur signe une fois, en un clic (CLA Assistant sur GitHub). Il garde ses droits d'auteur, et autorise AWEMA à utiliser sa contribution aussi dans l'offre payante. Sans cet accord, la partie payante ne pourrait pas réutiliser le travail commun.
- **Marque :** le nom et le logo appartiennent à AWEMA. Une copie modifiée du logiciel distribuée publiquement doit porter un autre nom.
- **Code de conduite :** respect, bienveillance, pas de harcèlement. Les manquements sont traités par l'équipe cœur.
- **Données des clients :** aucune photo, aucun nom de client et aucun secret ne doit entrer dans le dépôt public. Les tests utilisent uniquement des images générées ou libres de droits.
- **Qualité :** aucune fusion sans tests verts et sans relecture. Une règle intangible : **les fichiers livrés au client sont exactement ceux du photographe**, sans recompression.

## 7. Comment on travaille

- **Saisons de 6 semaines**, chacune avec un objectif public, puis une démo en direct.
- **Un point écrit chaque semaine** dans GitHub Discussions : ce qui est fait, ce qui bloque.
- **Tickets étiquetés :** `bon premier ticket`, `aide bienvenue`, `prime`, et un pôle (`interface`, `application-pc`, `moteur-image`, `en-ligne`, `docs`, `design`, `tests`).
- **Parrainage :** chaque nouvelle personne est jumelée à un parrain ou une marraine pour sa première PR.
- **Canaux de discussion :** le **forum d'afrocodeurs.org**, le **serveur Discord** (https://discord.gg/HESpjrpyJ) et le **groupe WhatsApp** (https://chat.whatsapp.com/BfD3XW8X48ACQN5V8XkBye). Les décisions sont toujours écrites sur GitHub (tickets, Discussions).
- **Premier comité de projet :** la date de lancement de la saison 1 est choisie tous ensemble, avec les participants, juste après l'annonce du projet.
