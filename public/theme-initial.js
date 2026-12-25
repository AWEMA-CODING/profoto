// Pose le mode clair avant le premier affichage, pour ne pas montrer un instant de sombre au lancement.
// Fichier à part, chargé en tête de index.html : la CSP interdit les scripts écrits dans la page.
// Même règle que lireMode() et appliquerTheme() dans app/theme.ts, qui prend le relais ensuite.
try{var m=localStorage.getItem('profoto.theme');if(m==='clair'||m==='systeme'&&matchMedia('(prefers-color-scheme: light)').matches)document.documentElement.dataset.theme='clair';}catch(e){}
