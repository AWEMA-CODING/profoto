# Profoto

**Le studio photo sur PC des photographes professionnels**, conçu à Abidjan par AWEMA et développé avec la communauté [AfroCodeurs](https://afrocodeurs.org).

Profoto sert déjà à livrer de vraies séances photo. Il permet de :

- signer ses photos (logo bien placé et signature invisible) ;
- les retoucher : curseurs, copier-coller de réglages, export identique à l'original quand rien n'est retouché ;
- partager une galerie au client pour qu'il choisisse ses photos depuis son téléphone ;
- livrer les fichiers finaux ;
- composer des livres photo.

## Version libre et Profoto Pro

| | Version libre (ce dépôt) | Profoto Pro (abonnement) |
|---|---|---|
| Licence | GPL-3.0 | Propriétaire (AWEMA) |
| Retouche | Lumière, couleur, détails, cadrage, copier-coller, export | En plus : retouche automatique et son intensité, harmonisation d'une série, visages, réglage séparé visage / peau / reste, préréglages de séance |
| Service en ligne | — | Lien permanent, galeries en ligne, paiement |

Le code Pro n'est pas dans ce dépôt. Sans lui, l'app affiche ces fonctions avec un cadenas et tout le reste marche normalement. Une photo retouchée avec Pro s'ouvre et s'exporte aussi avec la version libre. Détails : [`docs/retouche.md`](docs/retouche.md).

## Démarrer

- **Installer le projet pour développer** (Windows, environ 1 heure) : [`docs/INSTALLER-POUR-DEVELOPPER.md`](docs/INSTALLER-POUR-DEVELOPPER.md).
- **Contribuer** : [`CONTRIBUTING.md`](CONTRIBUTING.md), puis les tickets marqués « bon premier ticket ».
- **Organisation de la saison 1** : [`docs/communaute/`](docs/communaute/) (charte, rôles, calendrier, tickets).

## Organisation du code

| Dossier | Contenu |
|---|---|
| `app/` | Écrans (React + TypeScript) |
| `desktop.cjs`, `preload.cjs`, `galleries.cjs`, `photobook*.cjs`, `updater.cjs` | Application PC (Electron) |
| `engine/` | Moteur d'image (Python) : signature, placement du logo, kits de marque, retouche |
| `gallery-client/` | Page que le client ouvre sur son téléphone |
| `tests/` | Tests du moteur (Python) et de l'interface (Playwright) |

## Licence

GPL-3.0 : voir [`LICENSE`](LICENSE). Les licences des modèles et bibliothèques utilisés sont dans [`licenses/`](licenses/). En contribuant, vous signez l'accord de contribution (CLA) proposé automatiquement sur votre première PR : voir [`CONTRIBUTING.md`](CONTRIBUTING.md).
