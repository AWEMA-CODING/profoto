# Contribuer à Profoto

Merci de votre aide ! Ce guide tient en une page.

## 1. Avant de commencer

1. Installez le projet : [`docs/INSTALLER-POUR-DEVELOPPER.md`](docs/INSTALLER-POUR-DEVELOPPER.md).
2. Choisissez un ticket. Pour débuter, prenez-en un marqué « bon premier ticket ».
3. Écrivez « Je prends » dans le ticket. Un seul ticket à la fois tant que votre première PR n'est pas fusionnée.

## 2. Travailler

- Une branche par ticket, nommée `numero-du-ticket-mot-cle` (par exemple `12-images-de-test`).
- Le code, les commentaires et les messages restent courts et en français. Les noms de variables peuvent être en anglais.
- Gardez le style existant : regardez les fichiers voisins avant d'écrire.
- Pas de photo réelle, pas de chemin de votre PC, pas de clé ni de mot de passe dans le dépôt.

## 3. Avant d'ouvrir une PR

- Les tests rapides du moteur passent (voir le guide d'installation).
- Si vous touchez l'export (signature, retouche, livraison), les tests « fichier identique à l'original » passent.
- Si vous touchez l'interface, ajoutez une capture d'écran à la PR.
- Si vous changez une couleur dans une feuille de `app/`, relancez `node scripts/theme-clair.cjs` : il refait la feuille du mode clair. Regardez ensuite l'écran en mode clair.
- La PR dit en 2 ou 3 phrases ce qui change et comment vous l'avez vérifié.

## 4. Relecture

- Chaque PR est relue par la personne responsable de la partie touchée (`.github/CODEOWNERS`).
- On répond aux remarques par un commit de plus, sans réécrire l'historique pendant la relecture.
- AWEMA garde la décision finale sur ce qui touche à la version Pro ou à la charte.

## 5. Accord de contribution (CLA)

À votre première PR, un robot vous demande de signer l'accord en un clic. Il permet à AWEMA d'utiliser votre code dans le projet, y compris dans la version Pro. Votre contribution reste aussi publique sous GPL-3.0. La part des revenus prévue pour les contributeurs est décrite dans [`docs/communaute/CHARTE.md`](docs/communaute/CHARTE.md).

## 6. Respect

Les échanges suivent le [code de conduite](CODE_OF_CONDUCT.md).
