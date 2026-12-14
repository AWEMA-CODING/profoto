# Installer Profoto pour développer (Windows)

Comptez environ 1 heure, surtout pour les téléchargements, et **4 Go d'espace libre**. Un script fait presque tout.

## 1. Les outils (une seule fois)

| Outil | Version | Où le trouver |
|---|---|---|
| Git | récent | git-scm.com |
| Node.js | 20 ou plus (testé avec 24) | nodejs.org |
| Python | **3.12** (avec le lanceur `py`) | python.org, cochez « py launcher » |

## 2. Récupérer le code au bon endroit

Aujourd'hui, le code cherche son environnement Python et ses images de test **deux dossiers au-dessus** de lui, dans `work\` (un ticket prévoit de le simplifier). Gardez donc exactement cette organisation :

```
profoto-dev\
  work\                 ← créé par le script (Python, images de test)
  outputs\
    awema-signe\        ← le dépôt
```

```powershell
mkdir profoto-dev\outputs; cd profoto-dev\outputs
git clone <adresse du dépôt> awema-signe
cd awema-signe
```

## 3. Lancer le script de préparation

```powershell
powershell -ExecutionPolicy Bypass -File scripts\preparer-dev.ps1
```

Il fait, dans l'ordre, et saute ce qui est déjà prêt :

1. vérifie Node.js et Python ;
2. installe les dépendances JavaScript (`npm ci`, environ 250 Mo avec Electron) ;
3. crée l'environnement Python dans `..\..\work\venv` (environ 2,5 Go, surtout PyTorch pour la signature invisible) ;
4. télécharge les deux modèles libres d'OpenCV et vérifie leur empreinte ;
5. copie les images de test dans `..\..\work\fixtures` ;
6. prépare l'application de développement `application\SIGNE.exe` (Electron) ;
7. construit l'interface et lance le premier test du moteur de retouche.

Tout est bon quand il affiche `"passed": true` puis « Prêt ».

## 4. Lancer l'app

```powershell
application\SIGNE.exe --ux-lab --ux-guided
```

- **Sans moteur empaqueté** (`runtime\`, non fourni), l'app lance le moteur Python de `..\..\work\venv`. C'est le mode normal pour développer.
- **Les fonctions Pro** (retouche automatique, harmonisation, visages, zones, préréglages) apparaissent avec un cadenas : leur code n'est pas dans ce dépôt.

## 5. Les tests

| Commande | Durée | Quoi |
|---|---|---|
| `..\..\work\venv\Scripts\python.exe -I tests\retouch_test.py` | ~1 min | Moteur de retouche (version libre et règles Pro) |
| `..\..\work\venv\Scripts\python.exe -I tests\engine_test.py` | ~1 min | Moteur de signature |
| `node tests\retouch_free_ui.cjs` | ~1 min | Écran Retouche de la version libre, dans la vraie app |
| `node tests\ui.cjs` | ~2 min | Parcours classique : import, édition, export, identification |

Les autres fichiers de `tests\` couvrent les galeries, les livres photo et l'assistant guidé.

- `tests\mobile_https.cjs` et `tests\guided_journeys.cjs` ouvrent un **vrai lien public** (tunnel Cloudflare) : lancez-les seulement si vous savez ce qu'ils publient.
- `retouch_ui.cjs` et les tests qui utilisent la retouche automatique ont besoin du module Pro : ils échouent sans lui, c'est normal.
- `placement_ui.cjs` attend un kit de marque d'exemple qui n'est pas encore fourni (ticket « images de test »).

## En cas de problème

- **« py -3.12 introuvable »** : réinstallez Python 3.12 en cochant « py launcher ».
- **Empreinte inattendue pour un modèle** : le téléchargement a échoué ou le fichier a changé. Relancez le script ; si ça recommence, ouvrez un ticket.
- **L'app s'ouvre sur une page blanche** : l'interface n'est pas construite. Lancez `npx vite build` puis `npx vite build --outDir dist-lab`.
