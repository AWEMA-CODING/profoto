# Images de test : provenance

Aucune photo de client. Les trois photos viennent de la collection d'exemples libre de scikit-image (`skimage.data`). Les autres images ont été fabriquées pour les tests.

| Fichier | Origine | Licence |
|---|---|---|
| `astronaut.png` | Portrait de l'astronaute Eileen Collins, NASA (`skimage.data.astronaut`) | Domaine public |
| `details.jpg` | Tasse de café, Rachel Michetti (`skimage.data.coffee`) | CC0 |
| `landscape.jpg` | Fusée Falcon 9 sur son pas de tir, SpaceX (`skimage.data.rocket`) | CC0 / domaine public |
| `logo-black.png`, `logo-white.png` | Faux logo « A STUDIO » dessiné pour les tests | Même licence que le projet |
| `marked.jpg` | `astronaut.png` signé par Profoto (marquage invisible) | Même licence que le projet |

`scripts/preparer-dev.ps1` copie ces images dans `..\..\work\fixtures`, là où les tests les cherchent aujourd'hui (voir le ticket « dossier work »).
