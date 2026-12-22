// Animation d'ouverture : absente sous outil de test, jouée avec le réglage « force », passable, désactivable.
const {_electron:electron}=require('playwright');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve(__dirname,'..'),profile=path.resolve(root,'../../work/intro-ui-'+Date.now());
 // La galerie client ne peut servir aucun fichier de plus : sa page contient une copie du dessin, qui doit rester identique à l'original.
 assert.ok(fs.readFileSync(path.join(root,'gallery-client/index.html'),'utf8').includes(fs.readFileSync(path.join(root,'app/intro-appareil.svg'),'utf8').trim()),'le dessin de gallery-client/index.html diffère de app/intro-appareil.svg');
 const app=await electron.launch({executablePath:path.join(root,'application/SIGNE.exe'),args:['--user-data-dir='+profile]});
 try{
  const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.emulateMedia({reducedMotion:'no-preference'}); // le résultat ne dépend pas du réglage « animations » de Windows
  const ready=()=>page.locator('nav.main-navigation').first().waitFor();
  const intro=page.locator('.intro'),started=page.locator('.intro[data-mode="3d"]'); // « 3d » : la scène 3D tourne, pas la version de secours
  const pleinEcran=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isFullScreen());
  const tailleRendue=async message=>{for(let i=0;i<40&&await pleinEcran();i++)await page.waitForTimeout(50);assert.equal(await pleinEcran(),false,message);}; // la fenêtre reprend sa taille juste après la disparition de la couche
  const replay=async()=>{await page.evaluate(()=>sessionStorage.removeItem('profoto.intro.jouee'));await page.reload();await ready();};
  // 1. Sous outil de test, sans réglage : pas d'animation.
  await ready();assert.equal(await page.evaluate(()=>navigator.webdriver),true,'ce test suppose un outil de test détecté');
  await page.waitForTimeout(400);assert.equal(await intro.count(),0,'animation jouée sous outil de test');
  // 2. Avec « force » : elle apparaît ; Échap la retire, même pendant le chargement de la scène.
  await page.evaluate(()=>localStorage.setItem('profoto.intro','force'));await replay();
  await intro.waitFor();assert.equal(await intro.getAttribute('aria-modal'),'true');
  await page.keyboard.press('Escape');await intro.waitFor({state:'detached',timeout:1500});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('profoto.intro.jouee')),'1');
  // 3. Pas de seconde lecture après un simple rechargement.
  await page.reload();await ready();await page.waitForTimeout(400);assert.equal(await intro.count(),0,'animation rejouée après rechargement');
  // Si le système demande de réduire les animations, rien ne se joue, même avec « force ».
  await page.emulateMedia({reducedMotion:'reduce'});await replay();await page.waitForTimeout(400);assert.equal(await intro.count(),0,'animation jouée malgré prefers-reduced-motion');
  await page.emulateMedia({reducedMotion:'no-preference'});
  // 4. La scène 3D démarre ; sans intervention, l'animation dure 3 secondes environ à partir de là.
  // Pendant l'animation, la fenêtre est en plein écran (barre de titre masquée) ; elle retrouve sa taille à la fin.
  await tailleRendue('plein écran hors animation');
  await replay();await started.waitFor({timeout:5000});const start=Date.now();assert.equal(await pleinEcran(),true,'la barre de titre reste visible pendant l’animation');
  await intro.waitFor({state:'detached',timeout:6000});
  const seconds=(Date.now()-start)/1000;assert.ok(seconds>2.4&&seconds<3.9,'durée inattendue : '+seconds+' s');
  await tailleRendue('la fenêtre est restée en plein écran après l’animation');
  // 5. Pendant l'animation, ni le clavier ni un clic n'atteignent l'application dessous ; le clic passe l'animation.
  await replay();await started.waitFor({timeout:5000});
  for(const key of ['Shift+Tab','Tab','Tab']){await page.keyboard.press(key);assert.equal(await page.evaluate(()=>!!document.activeElement.closest('.intro')),true,'le clavier est sorti de la couche ('+key+')');}
  const target=page.locator('nav.main-navigation button[aria-label="Galeries clients"]'),box=await target.boundingBox(),hit=()=>page.mouse.click(box.x+box.width/2,box.y+box.height/2);
  await hit();await intro.waitFor({state:'detached',timeout:1500});
  await tailleRendue('la fenêtre est restée en plein écran après un clic');
  assert.equal(await target.getAttribute('aria-current'),null,'le clic a traversé la couche');
  await hit();await page.locator('nav.main-navigation button[aria-label="Galeries clients"][aria-current="page"]').waitFor({timeout:2000}); // contrôle : sans la couche, le même clic ouvre bien la page
  // 6. « Ne plus afficher » la coupe pour de bon.
  await replay();await intro.waitFor();await page.getByRole('button',{name:'Ne plus afficher'}).click();await intro.waitFor({state:'detached',timeout:1500});
  assert.equal(await page.evaluate(()=>localStorage.getItem('profoto.intro')),'off');
  await replay();await page.waitForTimeout(400);assert.equal(await intro.count(),0,'animation jouée alors qu’elle est coupée');
  // 7. La recherche rapide (Ctrl K) réactive l'animation.
  await page.keyboard.press('Control+k');await page.getByLabel('Rechercher une commande').fill('animation');
  const toggle=page.getByRole('button',{name:/Animation d.ouverture/});
  assert.ok((await toggle.textContent()).includes(': désactivée'),'réglage attendu : désactivée');
  await page.screenshot({path:path.resolve(root,'../../work/intro-recherche-rapide.png')});
  assert.equal(await toggle.getAttribute('class'),'current','la ligne du réglage doit être atteignable au clavier');
  await page.keyboard.press('Enter');assert.ok((await toggle.textContent()).includes(': activée'),'réglage attendu : activée');
  assert.equal(await page.evaluate(()=>localStorage.getItem('profoto.intro')),null);
  // 8. Sans WebGL, la version à plat prend le relais et se termine seule. En dernier : le script posé ici vaut pour tous les chargements suivants.
  await page.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...rest){return /webgl/.test(type)?null:get.call(this,type,...rest);};});
  await page.evaluate(()=>localStorage.setItem('profoto.intro','force'));await replay();
  await page.locator('.intro[data-mode="plat"]').waitFor({timeout:5000});await intro.waitFor({state:'detached',timeout:6000});
  assert.deepEqual(errors,[]);console.log('Intro UI passed: absente sous outil de test, forcée, 3D, plein écran, Échap, clavier, clic, durée, « Ne plus afficher », recherche rapide, version à plat.');
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exit(1);});
