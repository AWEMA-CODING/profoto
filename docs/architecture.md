# Architecture de Profoto

Profoto est d'abord une application locale : le photographe travaille sur son PC, et ses photos ne partent en ligne que s'il publie une galerie avec le service en ligne.

```mermaid
flowchart LR
    subgraph PC["PC du photographe"]
        UI["Interface<br/>app/ (React + TypeScript)"]
        DESKTOP["Application PC<br/>desktop.cjs (Electron)"]
        ENGINE["Moteur d'image<br/>engine/ (Python)"]
        GALLERIES["Galeries locales<br/>galleries.cjs"]
        UI -->|"preload.cjs : pont sécurisé"| DESKTOP
        DESKTOP -->|"JSON, une ligne par message (stdio)"| ENGINE
        DESKTOP --> GALLERIES
    end

    CLIENT["Galerie client<br/>gallery-client/ (téléphone du client)"]
    ONLINE["Service en ligne Profoto Pro<br/>(privé, hors de ce dépôt)"]

    GALLERIES -->|"page servie en local, lien de sélection / livraison"| CLIENT
    DESKTOP -->|"online/desktop-service.cjs : publication et récupération"| ONLINE
    ONLINE -->|"lien permanent"| CLIENT
```

## Le rôle de chaque partie

- **L'application PC (Electron)** — `desktop.cjs`, `preload.cjs`, `galleries.cjs`, `photobook*.cjs`, `updater.cjs` : elle affiche les écrans React de `app/`, ouvre les fichiers du photographe et coordonne toutes les autres parties, l'interface n'ayant aucun accès direct au système (pont `preload.cjs`, isolation activée).
- **Le moteur d'image (Python)** — `engine/` : il fait le travail sur les photos (signature, placement du logo, kits de marque, retouche, export), lancé par l'application PC comme processus enfant et piloté en JSON ligne par ligne, sans aucun serveur ni écoute réseau.
- **La galerie client** — `gallery-client/` : c'est la page simple que le client ouvre sur son téléphone, avec un code d'accès, pour voir ses photos, choisir ses préférées et télécharger les fichiers finaux livrés.
- **Le service en ligne (privé)** — hors de ce dépôt, côté Profoto Pro : il héberge les galeries publiées avec un lien permanent et le paiement, et l'application PC ne lui parle que par `online/desktop-service.cjs`, le jeton de connexion restant dans le profil de l'utilisateur, jamais exposé à l'interface.

## Deux chemins pour une galerie

1. **En local** : `galleries.cjs` sert la galerie client depuis le PC du photographe (serveur local sur `127.0.0.1`, tunnel optionnel pour partager le lien) ; la sélection du client revient directement dans l'application PC.
2. **En ligne (Pro)** : l'application PC publie la galerie sur le service en ligne, le client reçoit un lien permanent, et sa sélection est récupérée dans l'application PC.

Dans les deux cas, la retouche et l'export restent faits par le moteur Python, sur le PC du photographe.
