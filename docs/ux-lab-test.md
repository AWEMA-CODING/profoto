# Essai comparatif — Assistant guidé / Atelier contextuel

Branche : experiment/ux-minimale-proactive. Validation des deux prototypes donnée le 30/10/2026. Version de production conservée sur master (point de retour a43056a).

## Essayer
Lancer Lancer-LAB.cmd. Le bandeau LAB permet de choisir Assistant guidé ou Atelier contextuel à tout moment. Profil distinct, avec trois photos de démonstration et une galerie locale de test. Les imports ultérieurs et changements sont enregistrés dans ce profil de test, jamais dans la bibliothèque habituelle.

Assistant : objectif à l’accueil puis Photos → Identité → Vérification → Export. Retour disponible ; la vérification peut être quittée pour consulter le récapitulatif, qui conserve l’avertissement existant.
Contextuel : suggestion d’après le lot courant, puis les sélections confirmées ; prochaine action adaptée aux photos, logos, vérifications et export. Réglages et autres outils restent accessibles à la demande.
Galeries : étapes Partager / Retoucher / Livrer affichant le panneau utile ; blocage réel avant confirmation client ; aucune retouche ni envoi automatique. Création de galerie, bibliothèque de kits et interface client conservent leurs formulaires actuels dans ce premier prototype : ils ne constituent pas deux refontes complètes distinctes.

## Validation réellement exécutée
- TypeScript sans erreur et build expérimental dist-lab réussi, sans nouvelle dépendance.
- tests/ux_lab.cjs : bascule des modes ; vrai import de trois sources copiées ; kit intégré ; progression guidée jusqu’au dialogue d’export ; identification accessible dans Autres outils ; huit captures atelier aux quatre résolutions ; pas de débordement horizontal ; création de galerie, confirmation HTTP réelle, dossier source et ajout des fichiers finaux ; aucune erreur JS.
- tests/ux_lab_smoke.cjs : réouverture du profil ; partage activable à l’étape livraison ; bascule guidée et retour accueil.
- Inspection visuelle des accueils, atelier guidé 1366 et livraison. Réduction du panneau de guidage galerie après inspection pour laisser davantage de place aux photos.
- Preuves : verification-ux-lab/report.json et captures locales.

## Limites
Cette passe ne relance pas l’export TrustMark complet, le tunnel HTTPS public, le téléchargement final ni les suites historiques de kits : moteur et endpoints inchangés. Pas de nouveau test utilisateur observé, téléphone physique ou lecteur d’écran externe. Le prototype vérifie une organisation des actions et ne prétend pas être une nouvelle IA. Suggestions déterministes et explicables ; aucun partage, export ou suppression déclenché sans action humaine.

## Isolation
--ux-lab charge dist-lab avec query lab=1 ; sans ce drapeau, l’affichage classique demeure actif. Le lanceur fournit un --user-data-dir séparé. Il ne copie pas la base des 297 photos ni les galeries du photographe. Aucun tunnel lancé par les tests de cette passe. Le profil démonstration reste local et réutilisable.
