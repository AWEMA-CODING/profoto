// Retouche dans la vraie application (Electron + moteur empaqueté) : parcours complet sur un profil jetable.
const {_electron}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),fixtures=path.resolve(root,'../../work/fixtures'),proof=path.join(root,'verification-retouche');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'retouch-ui-')),profile=path.join(work,'profil'),shoot=path.join(work,'seance');
fs.mkdirSync(shoot,{recursive:true});fs.mkdirSync(proof,{recursive:true});
for(const f of ['astronaut.png','landscape.jpg','details.jpg'])fs.copyFileSync(path.join(fixtures,f),path.join(shoot,f));
const checks=[];const ok=l=>{checks.push(l);console.log('✓',l);};
(async()=>{
 const app=await _electron.launch({executablePath:path.join(root,'application/SIGNE.exe'),args:['--ux-lab','--ux-guided','--user-data-dir='+profile]});
 try{
  const page=await app.firstWindow();await page.setViewportSize({width:1440,height:900});
  const studio=(method,params={})=>page.evaluate(([m,p])=>window.studio.request(m,p),[method,params]);
  const state=()=>studio('retouch_state',{});
  const waitJob=async()=>{for(let i=0;i<600;i++){const s=await state();if(s.job.status!=='running')return s;await page.waitForTimeout(200);}throw Error('Traitement trop long');};
  await page.getByRole('button',{name:/Retoucher des photos/}).click();
  await page.getByRole('heading',{name:'Retouche.'}).waitFor();ok('Accès depuis l’accueil guidé');
  await studio('retouch_import',{paths:[shoot]});
  await page.locator('.rt-thumb img').nth(2).waitFor({timeout:60000});ok('Import d’un dossier : vignettes affichées');
  await page.locator('.rt-canvas img').waitFor({timeout:60000});
  const photos=(await state()).photos;const portrait=photos.find(p=>p.name==='astronaut.png');
  await page.getByRole('button',{name:'Ouvrir astronaut.png'}).click();
  await page.locator('.rt-stage-head strong',{hasText:'astronaut.png'}).waitFor();
  const first=await page.locator('.rt-canvas img').getAttribute('src');
  const exposure=page.locator('#rt-exposure');await exposure.focus();for(let i=0;i<10;i++)await exposure.press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('.rt-slider output.changed')?.textContent?.includes('+0.50'));
  for(let i=0;i<40;i++){const p=(await state()).photos.find(p=>p.id===portrait.id);if(p.recipe.exposure===.5)break;await page.waitForTimeout(150);}
  assert.equal((await state()).photos.find(p=>p.id===portrait.id).recipe.exposure,.5);
  await page.waitForFunction(src=>document.querySelector('.rt-canvas img')?.getAttribute('src')!==src,first);
  await page.locator('.rt-thumb.active .rt-edited').waitFor();ok('Curseur Exposition : aperçu mis à jour, réglage enregistré, photo marquée retouchée');
  await page.locator('.rt-section summary',{hasText:'Portrait'}).locator('small').waitFor({timeout:30000});
  assert.match(await page.locator('.rt-section summary',{hasText:'Portrait'}).locator('small').textContent(),/1 visage/);ok('Visage détecté et annoncé dans la section Portrait');
  const avant=page.getByRole('button',{name:/Avant/});const box=await avant.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
  await page.locator('.rt-badge',{hasText:'Original'}).waitFor();await page.screenshot({path:path.join(proof,'avant.png')});await page.mouse.up();
  await page.locator('.rt-badge').waitFor({state:'detached'});ok('Avant / après en maintenant le bouton');
  await page.screenshot({path:path.join(proof,'editeur.png')});
  await page.getByRole('button',{name:'Retouche automatique'}).click();await waitJob();
  for(let i=0;i<30;i++){const p=(await state()).photos.find(p=>p.id===portrait.id);if(p.recipe.sharpness===15)break;await page.waitForTimeout(150);}
  assert.equal((await state()).photos.find(p=>p.id===portrait.id).recipe.sharpness,15);ok('Retouche automatique sur la photo affichée');
  {const full=(await state()).photos.find(p=>p.id===portrait.id);const amount=page.locator('#rt-auto-amount');await amount.waitFor();assert.equal(await amount.inputValue(),'100');
   const until=async v=>{for(let i=0;i<60;i++){const p=(await state()).photos.find(p=>p.id===portrait.id);if(p.autoIntensity===v)return p;await page.waitForTimeout(150);}throw Error('intensité '+v+' non enregistrée');};
   await amount.focus();for(let i=0;i<10;i++)await page.keyboard.press('ArrowLeft');const half=await until(50);
   assert.ok(Math.abs(half.recipe.exposure-full.recipe.exposure/2)<=.01,JSON.stringify([half.recipe.exposure,full.recipe.exposure]));assert.match(await page.locator('.rt-auto-amount output').textContent(),/50 %/);
   await page.locator('.rt-spinner,.rt-canvas .spin').first().waitFor({state:'detached',timeout:20000}).catch(()=>{});await page.waitForTimeout(500);await page.screenshot({path:path.join(proof,'auto-intensite-50.png')});
   for(let i=0;i<10;i++)await page.keyboard.press('ArrowRight');const back=await until(100);
   for(const k of Object.keys(full.autoBase))assert.equal(back.recipe[k],full.recipe[k],k);ok('Intensité de l’automatique : 50 % puis retour exact à 100 %');}
  await page.getByRole('button',{name:'Copier',exact:true}).click();
  await page.getByRole('button',{name:'Tout sélectionner'}).click();
  await page.getByRole('button',{name:'Coller',exact:true}).click();
  await page.getByRole('dialog',{name:'Coller les réglages'}).getByRole('button',{name:'Coller'}).click();
  await page.waitForTimeout(400);const auto=(await state()).photos.find(p=>p.id===portrait.id).recipe;
  for(const p of (await state()).photos)assert.equal(p.recipe.exposure,auto.exposure,p.name);ok('Copier-coller des réglages sur toute la sélection');
  await page.getByRole('button',{name:'Préréglages'}).click();const dlg=page.getByRole('dialog',{name:'Préréglages'});
  await dlg.getByLabel('Nom du préréglage').fill('Studio test');await dlg.getByRole('button',{name:'Enregistrer'}).click();
  await dlg.getByText('Studio test').waitFor();await page.screenshot({path:path.join(proof,'prereglages.png')});
  await dlg.getByRole('button',{name:/Appliquer à 3 photos/}).click();await dlg.waitFor({state:'detached'});ok('Préréglage enregistré puis appliqué au lot');
  await page.getByRole('button',{name:'Original',exact:true}).click();await page.waitForTimeout(400);
  assert((await state()).photos.every(p=>!p.edited));ok('Retour à l’original pour toute la sélection');
  await page.getByRole('button',{name:'Harmoniser'}).click();await waitJob();ok('Harmonisation de la série');
  // Zones (offre payante) : visage et reste de la photo réglés séparément, zone surlignée.
  await page.locator('.rt-section summary',{hasText:'Visage, peau et reste'}).click();
  await page.getByRole('tab',{name:'Visage'}).waitFor();
  const plain=await page.locator('.rt-canvas img').getAttribute('src');
  await page.getByRole('button',{name:'Voir la zone'}).click();
  await page.waitForFunction(src=>document.querySelector('.rt-canvas img')?.getAttribute('src')!==src,plain,{timeout:60000});
  await page.locator('.rt-stage-head .spin').waitFor({state:'detached',timeout:60000});
  await page.screenshot({path:path.join(proof,'zone-visage.png')});
  const zexp=page.locator('#rt-zone-exposure');await zexp.focus();for(let i=0;i<10;i++)await zexp.press('ArrowRight');
  const zoneOf=async()=>(await state()).photos.find(p=>p.id===portrait.id).recipe.zones||{};
  for(let i=0;i<40;i++){if((await zoneOf()).face?.exposure===.5)break;await page.waitForTimeout(150);}
  assert.equal((await zoneOf()).face?.exposure,.5);
  await page.getByRole('tab',{name:'Reste'}).click();
  const zsat=page.locator('#rt-zone-saturation');await zsat.focus();for(let i=0;i<10;i++)await zsat.press('ArrowLeft');
  for(let i=0;i<40;i++){if((await zoneOf()).rest?.saturation===-10)break;await page.waitForTimeout(150);}
  assert.deepEqual(await zoneOf(),{face:{exposure:.5},rest:{saturation:-10}});
  await page.getByRole('button',{name:'Masquer la zone'}).click();await page.waitForTimeout(800);
  await page.screenshot({path:path.join(proof,'zones.png')});ok('Zones : visage éclairé et reste désaturé séparément, zone surlignée à la demande');
  await page.getByRole('button',{name:'Tout désélectionner'}).click();
  await page.getByRole('button',{name:'Ouvrir landscape.jpg'}).click();await page.locator('.rt-stage-head strong',{hasText:'landscape.jpg'}).waitFor();
  await page.locator('.rt-section summary',{hasText:'Cadrage'}).click();
  await page.getByRole('button',{name:'Recadrer'}).click();await page.locator('.rt-crop-frame').waitFor();
  await page.getByRole('button',{name:'Carré'}).click();await page.screenshot({path:path.join(proof,'recadrage.png')});
  const frame=await page.locator('.rt-crop-frame').boundingBox();await page.mouse.move(frame.x+frame.width/2,frame.y+frame.height/2);await page.mouse.down();await page.mouse.move(frame.x+frame.width/2+60,frame.y+frame.height/2,{steps:5});await page.mouse.up();
  await page.getByRole('button',{name:'Appliquer le cadrage'}).click();await page.waitForTimeout(600);
  const land=(await state()).photos.find(p=>p.name==='landscape.jpg');assert(land.recipe.crop&&land.recipe.ratio==='1:1',JSON.stringify(land.recipe));ok('Recadrage carré avec déplacement du cadre');
  await page.getByRole('button',{name:'Exporter',exact:true}).click();const exp=page.getByRole('dialog',{name:'Exporter les photos'});
  await exp.getByRole('button',{name:/Exporter 3 photos/}).click();const done=await waitJob();assert.equal(done.job.status,'done',JSON.stringify(done.job));
  await page.getByText('Export terminé').waitFor();const files=fs.readdirSync(done.job.output).sort();assert.deepEqual(files,['astronaut.jpg','details.jpg','landscape.jpg']);
  const {imageSize}=await (async()=>({imageSize:f=>{const b=fs.readFileSync(f);let i=2;while(i<b.length){const m=b[i+1],l=b.readUInt16BE(i+2);if(m>=0xc0&&m<=0xc2)return [b.readUInt16BE(i+7),b.readUInt16BE(i+5)];i+=2+l;}}}))();
  const [w,h]=imageSize(path.join(done.job.output,'landscape.jpg'));assert.equal(w,h);ok('Export de la séance : 3 fichiers, recadrage appliqué');
  await page.screenshot({path:path.join(proof,'export.png')});
  fs.writeFileSync(path.join(proof,'report.json'),JSON.stringify({passed:true,date:new Date().toISOString(),checks},null,1));
  console.log(JSON.stringify({passed:true,checks},null,1));
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exit(1);});
