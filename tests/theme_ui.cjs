const {_electron:electron}=require('playwright');
const path=require('node:path');const fs=require('node:fs');const assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve(__dirname,'..');const work=path.resolve(root,'../../work');fs.mkdirSync(work,{recursive:true});
 const profile=path.join(work,'theme-ui-'+Date.now());
 const lancer=()=>electron.launch({executablePath:path.join(root,'application/SIGNE.exe'),args:['--user-data-dir='+profile]});
 const theme=p=>p.evaluate(()=>document.documentElement.getAttribute('data-theme'));
 const cle=p=>p.evaluate(()=>localStorage.getItem('profoto.theme'));
 const radio=(p,nom)=>p.locator('.rail-theme').getByRole('radio',{name:nom,exact:true});
 const coche=async(p,nom)=>assert.equal(await radio(p,nom).getAttribute('aria-checked'),'true','La radio « '+nom+' » devrait être cochée.');
 // Contraste (WCAG) de chaque texte visible avec son fond réel ; les textes posés sur une image ou un dégradé sont ignorés.
 const mesurer=()=>{const lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);},lire=s=>{const m=s.match(/[\d.]+/g)||[0,0,0,0];return[+m[0],+m[1],+m[2],m.length>3?+m[3]:1];},sur=(h,b)=>[0,1,2].map(i=>h[i]*h[3]+b[i]*(1-h[3]));
  const textes=[],w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for(let n=w.nextNode();n;n=w.nextNode()){const t=n.nodeValue.trim(),el=n.parentElement;if(t.length<2||!el||el.closest('[disabled],[aria-disabled=true]')||!el.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
   const r=el.getBoundingClientRect();if(r.width<2||r.height<2||r.bottom<0||r.top>innerHeight)continue;
   const couches=[];let image=false;for(let e=el;e;e=e.parentElement){const s=getComputedStyle(e);if(s.backgroundImage!=='none')image=true;const c=lire(s.backgroundColor);if(c[3]>0){couches.push(c);if(c[3]>=.999)break;}}if(image)continue;
   let fond=[255,255,255];for(let i=couches.length-1;i>=0;i--)fond=sur(couches[i],fond);const s=getComputedStyle(el),c=lire(s.color),a=lum(sur(c,fond)),b=lum(fond),px=parseFloat(s.fontSize);
   textes.push({cle:el.tagName.toLowerCase()+'.'+el.className+'|'+t.slice(0,30),texte:t.slice(0,30),ratio:+((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2),seuil:px>=24||px>=18.66&&+s.fontWeight>=700?3:4.5});}
  return textes;};
 // 0. la feuille claire fabriquée doit être à jour ; sinon l'échec dit quoi lancer
 assert.equal(require('node:child_process').spawnSync(process.execPath,[path.join(root,'scripts/theme-clair.cjs'),'--verifier'],{stdio:'ignore'}).status,0,'app/theme-clair.css n’est plus à jour : une couleur a changé dans une feuille de app/. Lancez « node scripts/theme-clair.cjs », puis « npx vite build », et relancez ce test.');
 const errors=[];let app=await lancer();
 try{
 let page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.getByRole('heading',{name:'Votre studio.',exact:true}).waitFor();
 // Fond de la fenêtre elle-même (visible avant que la page ne s'affiche) ; il suit le mode avec un léger délai.
 const fondFenetre=async attendu=>{let f;for(let i=0;i<40;i++){f=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase());if(f===attendu)break;await new Promise(r=>setTimeout(r,50));}return f;};
 // 1. premier lancement
 assert.equal(await fondFenetre('#111214'),'#111214','Au premier lancement, le fond de la fenêtre doit être sombre.');
 assert.equal(await theme(page),null,'Au premier lancement, aucun attribut data-theme ne doit être posé.');
 await radio(page,'Sombre').waitFor();await coche(page,'Sombre');assert.equal(await cle(page),null,'Au premier lancement, la clé profoto.theme doit être absente.');
 // 2. clic Clair
 await radio(page,'Clair').click();
 assert.equal(await theme(page),'clair','Le clic sur « Clair » doit poser data-theme="clair".');assert.equal(await cle(page),'clair','La clé profoto.theme doit valoir « clair ».');await coche(page,'Clair');
 assert.equal(await fondFenetre('#f3f1ec'),'#f3f1ec','En mode clair, le fond de la fenêtre doit devenir clair.');
 // 3. mémoire après relance
 await app.close();app=await lancer();page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.getByRole('heading',{name:'Votre studio.',exact:true}).waitFor();
 assert.equal(await theme(page),'clair','Après relance avec le même profil, le thème doit rester clair.');await coche(page,'Clair');
 assert.equal(await fondFenetre('#f3f1ec'),'#f3f1ec','Après relance en mode clair, la fenêtre doit s’ouvrir avec un fond clair.');
 // 3 bis. au chargement, le mode clair est posé avant le premier affichage : la page n'a pas encore de <body>
 await page.addInitScript(()=>{new MutationObserver(()=>{if(window.__themeAvantAffichage===undefined&&document.documentElement?.dataset.theme==='clair')window.__themeAvantAffichage=!document.body;}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-theme']});});
 await page.reload();await page.getByRole('heading',{name:'Votre studio.',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.__themeAvantAffichage),true,'Le mode clair doit être posé par theme-initial.js, avant le premier affichage de la page.');await coche(page,'Clair');
 await page.emulateMedia({colorScheme:'dark'});await page.waitForTimeout(200);assert.equal(await theme(page),'clair','En mode « Clair », le réglage du système ne doit rien changer.');
 // 4. système
 await page.emulateMedia({colorScheme:'light'});await radio(page,'Système').click();
 assert.equal(await cle(page),'systeme','La clé profoto.theme doit valoir « systeme ».');await coche(page,'Système');
 await page.waitForFunction(()=>document.documentElement.dataset.theme==='clair');assert.equal(await theme(page),'clair','Système + préférence claire du système doit donner clair.');
 await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-theme'));
 assert.equal(await theme(page),null,'Système + préférence sombre doit retirer data-theme, sans recharger la page.');
 await page.emulateMedia({colorScheme:'light'});await page.waitForFunction(()=>document.documentElement.dataset.theme==='clair');
 // 5. clavier
 await radio(page,'Système').focus();await page.keyboard.press('ArrowRight');
 await coche(page,'Sombre');assert.equal(await radio(page,'Sombre').evaluate(e=>e===document.activeElement),true,'Le focus doit suivre le choix.');assert.equal(await cle(page),null,'Choisir « Sombre » doit supprimer la clé.');
 for(const nom of['Clair','Système'])assert.equal(await radio(page,nom).getAttribute('tabindex'),'-1','Seule la radio cochée doit avoir tabindex=0.');assert.equal(await radio(page,'Sombre').getAttribute('tabindex'),'0','La radio cochée doit avoir tabindex=0.');
 await page.keyboard.press('ArrowRight');await coche(page,'Clair');assert.equal(await theme(page),'clair','La flèche droite doit passer à « Clair ».');
 // 6. Ctrl K
 const sectionsAttendues=await page.locator('.main-navigation button').count();
 await page.keyboard.press('Control+k');const palette=page.getByRole('dialog',{name:'Recherche rapide',exact:true});await palette.waitFor();
 await page.getByLabel('Rechercher une commande').fill('apparence');
 const lignes=palette.locator('.command-results>button');assert.equal(await lignes.count(),1,'La recherche « apparence » doit donner une seule ligne.');
 const ligne=lignes.first();assert.ok((await ligne.getAttribute('class')).includes('current'),'La ligne Apparence doit être la ligne courante.');assert.ok((await ligne.innerText()).includes('Apparence : clair'),'La ligne doit annoncer « Apparence : clair ».');
 await page.keyboard.press('Enter');
 assert.ok(await palette.evaluate(d=>d.open),'La palette doit rester ouverte après Entrée.');
 assert.equal(await ligne.innerText().then(t=>t.trim()),'Apparence : système','Clair doit passer à système.');await coche(page,'Système');assert.equal(await cle(page),'systeme','Le rail et la clé doivent refléter « système ».');
 await page.keyboard.press('Enter');assert.ok((await ligne.innerText()).includes('Apparence : sombre'),'Système doit passer à sombre.');await coche(page,'Sombre');
 assert.equal(await palette.locator('.theme-annonce').textContent(),'Apparence : sombre','Le changement doit être annoncé aux lecteurs d\'écran.');
 assert.ok((await palette.locator('footer').innerText()).includes('Entrée pour changer'),'Le pied de la palette doit dire « Entrée pour changer » sur la ligne Apparence.');
 await page.screenshot({path:path.join(work,'theme-palette-'+Date.now()+'.png')});
 const saisie=page.getByLabel('Rechercher une commande'),apparence=palette.locator('.command-theme');
 await saisie.fill('zzz');await palette.getByText('Aucune commande correspondante.').waitFor();assert.equal(await apparence.count(),0,'Une recherche sans rapport ne doit pas proposer la ligne Apparence.');
 await saisie.fill('som');await apparence.waitFor();
 await saisie.fill('omb');await apparence.waitFor({state:'detached'});
 await saisie.fill('');const nombre=await lignes.count();assert.equal(nombre,sectionsAttendues+2,'Sans recherche : toutes les sections, puis les lignes Animation d’ouverture et Apparence.');
 for(let i=1;i<nombre;i++)await page.keyboard.press('ArrowDown');
 assert.ok((await apparence.getAttribute('class')).includes('current'),'Les flèches doivent atteindre la ligne Apparence, en dernier.');
 await page.keyboard.press('Enter');await coche(page,'Clair');assert.ok(await palette.evaluate(d=>d.open),'La palette doit rester ouverte après un changement d\'apparence.');
 await apparence.click();await coche(page,'Système');assert.ok(await palette.evaluate(d=>d.open),'La palette doit rester ouverte après un clic sur la ligne Apparence.');
 await saisie.fill('livra');assert.equal(await apparence.count(),0);await page.keyboard.press('Enter');
 await page.waitForFunction(()=>!document.querySelector('dialog.command-palette').open);
 assert.ok((await page.locator('.studio-breadcrumb').innerText()).includes('Livraisons'),'Entrée sur une section doit toujours y conduire et fermer la palette.');
 // 7. retour au sombre
 await radio(page,'Clair').click();assert.equal(await theme(page),'clair');await radio(page,'Sombre').click();
 assert.equal(await theme(page),null,'« Sombre » doit retirer data-theme.');assert.equal(await cle(page),null,'« Sombre » doit supprimer la clé profoto.theme.');
 assert.equal(await fondFenetre('#111214'),'#111214','De retour en sombre, le fond de la fenêtre doit redevenir sombre.');
 // 8. lisibilité : sur chaque écran, aucun texte ne doit devenir moins lisible en clair qu'en sombre sous le seuil WCAG AA
 const sections=await page.locator('.main-navigation button').evaluateAll(b=>b.map(x=>x.getAttribute('aria-label')));
 // Sans transitions, pour ne jamais mesurer une couleur en cours de changement.
 await page.addStyleTag({content:'*,*::before,*::after{transition:none!important;animation-duration:0s!important}'});
 for(const nom of sections){await page.locator('.main-navigation button[aria-label="'+nom+'"]').click();await page.locator('.studio-breadcrumb').filter({hasText:nom}).waitFor({state:'attached'});await page.waitForTimeout(700);
  await radio(page,'Sombre').click();await coche(page,'Sombre');const sombre=new Map((await page.evaluate(mesurer)).map(t=>[t.cle,t.ratio]));
  await radio(page,'Clair').click();await coche(page,'Clair');const clair=await page.evaluate(mesurer);
  assert.ok(clair.length>5,nom+' : textes introuvables en mode clair.');
  const faibles=clair.filter(t=>t.ratio<t.seuil&&t.ratio<(sombre.get(t.cle)??99)-.2).map(t=>t.ratio+' « '+t.texte+' » '+t.cle);
  assert.deepEqual(faibles,[],nom+' : textes peu lisibles en mode clair.');
  const fond=await page.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor.match(/\d+/g).map(Number));assert.ok(fond.every(v=>v>225),nom+' : le fond de la page doit être clair, trouvé '+fond);}
 await radio(page,'Sombre').click();
 // 9. erreurs
 assert.deepEqual(errors,[],'Aucune erreur de page ne doit survenir.');
 console.log('Theme UI passed: feuille à jour, défaut sombre, clair, mémoire, clair dès le premier affichage, système, clavier, recherche rapide, retour au sombre, lisibilité.');
 }finally{await app.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300});}
})().catch(e=>{console.error(e);process.exit(1);});
