# Assistant guidé — signature et galeries clients

Version LAB, branche experiment/ux-minimale-proactive. Direction validée par l’utilisateur : « j’ai une préférence pour l’assistant guidé », puis demande explicite de peaufiner la signature et d’étendre le guidage aux galeries. Identité graphique existante conservée ; aucune nouvelle dépendance.

## Signature
Photos → Identité → Vérification → Export. L’étape est conservée en changeant de page et après réouverture du même lot. Retour à Photos possible sans saut automatique. Une action principale contextualisée ; ajout de photos et nouvelle copie d’export sous Plus, réglages à la demande. L’identité vérifie le logo et le nom du créateur lorsque la signature invisible est activée. Les badges d’alerte prématurés sont masqués pendant la configuration du kit.

Le filtre de vérification ignore les photos prêtes et celles déjà validées. Le récapitulatif d’export annonce la destination et les vérifications restantes. Les placements manquants bloquent l’export ; les placements simplement signalés peuvent être revus ou acceptés explicitement via le récapitulatif. Un export interrompu propose Reprendre dans le même dossier ; une nouvelle copie reste disponible dans Plus. Résultat ouvrable depuis l’assistant. Les originaux sont conservés.

## Galeries
Création guidée : informations du client/quota/validité → choix des photos → récapitulatif → création effective des aperçus protégés. Les brouillons sont stockés localement et peuvent être réinitialisés explicitement. Les erreurs conservent les saisies ; l’attente de préparation est annoncée sans pourcentage fictif.

Partage : activer HTTPS → copier le lien, communiquer le code → attendre la confirmation. Le lien local n’est pas présenté comme un lien distant. Les codes restent uniquement en mémoire, jamais dans le brouillon ; le code communiqué demeure valable après redémarrage. Son renouvellement avertit de l’invalidation du précédent et de la déconnexion des sessions client.

Confirmation : compteur réel, choix provisoires distingués de la confirmation, sous-dossier créé automatiquement dans le répertoire source et ouvrable depuis l’app. Après retouches externes : choisir les fichiers finaux → contrôler les noms/nombre → préparer la livraison → consulter les aperçus → copier le lien de livraison. La commande principale reste visible pendant le défilement des photos.

Sélection rouverte : retour à l’attente, puis aux retouches après reconfirmation ; une ancienne livraison ne fait pas passer le nouveau choix directement à Livré. Expiration et révocation sont explicites. Une livraison expirée peut être remplacée pour renouveler sa validité ; une révocation bloque le partage. Aucun envoi ni téléchargement n’est déclaré accompli sans preuve.

## Tests réellement exécutés
- TypeScript sans erreur ; build Vite LAB réussi, JS 339,50 Ko (102,24 Ko gzip), CSS 90,26 Ko (18,98 Ko gzip).
- tests/guided_journeys.cjs : véritable import de trois sources copiées, annulation du sélecteur, kit et créateur, retour et conservation d’étape, édition manuelle, export JPEG TrustMark dans resultat, trois fichiers produits, ouverture du dossier et identification de la signature. Galerie créée via les trois écrans ; échec HTTPS simulé puis récupération ; vrai tunnel public ; presse-papiers Windows ; mauvais code, quota, rechargement, impossibilité de télécharger les originaux, confirmation tactile, sous-dossier et copies identiques ; livraison, fichier individuel identique et ZIP valide de deux fichiers ; réouverture conservant les choix et fichiers. Aucune erreur JS. Tunnel arrêté à la fin.
- tests/guided_review_recovery.cjs : scénario synthétique de quatre photos dont trois signalées, navigation limitée aux photos à vérifier, arrêt à la dernière, export réel, destination devenue indisponible puis tentative réussie sans fermer le dialogue ; brouillon conservé et bornes quota/validité contrôlées.
- tests/guided_resume.cjs : annulation réelle d’un export TrustMark puis reprise dans le même dossier, trois fichiers, aucun doublon ni erreur.
- tests/guided_visual_states.cjs : création et livraison à 1366×768, 1440×900, 1920×1080, 2560×1440, 1060×720 et reflow 720×900. Une action principale, visible dans la fenêtre, sans débordement horizontal. Entrée au clavier et focus du titre. Brouillon conservé après redémarrage, réouverture/reconfirmation, expiration et révocation. États extrêmes préparés dans une copie isolée du profil de test, pas dans la bibliothèque du photographe.

Preuves locales dans verification-guided-v2 : report.json, review-recovery.json, resume.json, visual-accessibility.json et captures. Inspection visuelle réelle des vues Identité, Création 1366, Livraison 1366 et Retouches ; correction du pied d’action initialement hors écran sur les longues planches-contact. Le test de capture a été adapté aux captures de fenêtre pour éviter une instabilité Electron en capture pleine page à grande résolution.

## Périmètre et limites
Les tests mobiles utilisent Chrome en émulation tactile Pixel 7 avec un vrai HTTPS Cloudflare. Pas d’essai sur téléphone physique, réseau 4G ni Safari ; pas de lecteur d’écran externe ou de certification WCAG. La résolution ciblée du navigateur de test utilise le DNS public sans modifier le DNS système. Aucun nouveau test de charge de 300/332 images ; la préparation des galeries reste le traitement existant et peut être longue. Les retouches restent externes. Le HTTPS stable est hors périmètre, conformément à la décision de le reprendre plus tard.

Le nouveau guidage est livré dans LAB, pas fusionné avec master. Le moteur Python et les contrats HTTP des galeries sont conservés ; aucune migration des données ni modification de sources photographiques. Le lanceur LAB utilise toujours le profil d’essai séparé du profil habituel. Les suites historiques générales ne sont pas toutes relancées : la validation porte sur les parcours et états ci-dessus.
