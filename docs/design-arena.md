# Design arena

Trois explorations consultables dans design-arena/index.html, explicitement isolées de la production. Source photographique : images de démonstration déjà disponibles localement dans le projet, aucune image extérieure téléchargée.

| Critère | A Darkroom | B Editorial | C Modular |
|---|---|---|---|
| Originalité | cadrage plein écran | composition asymétrique | planche-contact et outils |
| Ergonomie | exploration simple | lecture hiérarchisée | actions contextuelles rapides |
| Lisibilité | dépend de l’image | excellente | excellente sur panneaux |
| Photos | immersion maximale | mise en page éditoriale | comparaison et quantité |
| Rapidité | navigation moins dense | davantage de défilement | accès direct aux tâches |
| Cohérence | client/visionneuse | titres et accueil | ensemble du desktop |
| Accessibilité | contrastes à isoler du fond | contraste stable | focus et régions explicites |
| Faisabilité | CSS et médias existants | polices système et CSS | composants et IPC existants |

Ce tableau est un arbitrage de conception, pas un test utilisateur. Retenu : C pour l’architecture desktop et les propriétés rétractables ; B pour les titres, les couvertures et la hiérarchie ; A pour la visionneuse et le client. Éviter l’excès d’espaces inutilisés de B en production et la dépendance au fond de A pour les commandes. Une seule identité finale.
