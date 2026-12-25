// Version gratuite (sans engine/retouch_pro.py, simulée par PROFOTO_SANS_PRO=1) : les curseurs libres marchent,
// les fonctions Pro restent visibles avec un cadenas et ne peuvent pas être lancées.
const {_electron}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),fixtures=path.resolve(root,'../../work/fixtures'),proof=path.join(root,'verification-retouche');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'retouch-libre-')),profile=path.join(work,'profil'),shoot=path.join(work,'seance');
fs.mkdirSync(shoot,{recursive:true});fs.mkdirSync(proof,{recursive:true});
for(const f of ['astronaut.png','landscape.jpg'])fs.copyFileSync(path.join(fixtures,f),path.join(shoot,f));
const checks=[];const ok=l=>{checks.push(l);console.log('✓',l);};
(async()=>{
 const app=await _electron.launch({executablePath:path.join(root,'application/SIGNE.exe'),args:['--ux-lab','--ux-guided','--user-data-dir='+profile],env:{...process.env,PROFOTO_SANS_PRO:'1'}});
 try{
  const page=await app.firstWindow();await page.setViewportSize({width:1440,height:900});
  const studio=(method,params={})=>page.evaluate(([m,p])=>window.studio.request(m,p),[method,params]);
  const state=()=>studio('retouch_state',{});
  await page.getByRole('button',{name:/Retoucher des photos/}).click();
  await page.getByRole('heading',{name:'Retouche.'}).waitFor();
  assert.equal((await state()).features.pro,false);ok('Moteur sans module Pro');
  await studio('retouch_import',{paths:[shoot]});
  await page.getByRole('button',{name:'Ouvrir astronaut.png'}).click();await page.locator('.rt-canvas img').waitFor({timeout:60000});
  for(const name of ['Auto','Harmoniser','Préréglages'])assert.ok(await page.getByRole('button',{name,exact:true}).isDisabled(),name);
  assert.ok(await page.getByRole('button',{name:/Retouche automatique/}).isDisabled());
  assert.ok(await page.locator('#rt-faceLight').isDisabled());assert.ok(await page.locator('#rt-skinSmooth').isDisabled());
  await page.locator('.rt-zones summary').click();await page.locator('.rt-zones .rt-locked',{hasText:'Profoto Pro'}).waitFor();
  ok('Auto, Harmoniser, Préréglages, Portrait et Zones affichés avec un cadenas');
  const id=(await state()).photos.find(p=>p.name==='astronaut.png').id;
  await assert.rejects(studio('retouch_auto',{ids:[id]}),/Profoto Pro/);ok('Appel Pro refusé avec un message clair');
  const exposure=page.locator('#rt-exposure');await exposure.focus();for(let i=0;i<6;i++)await exposure.press('ArrowRight');
  for(let i=0;i<40;i++){if((await state()).photos.find(p=>p.id===id).recipe.exposure===.3)break;await page.waitForTimeout(150);}
  assert.equal((await state()).photos.find(p=>p.id===id).recipe.exposure,.3);ok('Curseurs libres : exposition réglée et enregistrée');
  // Remise à zéro d'un groupe : un bouton par section, visible au survol, qui n'agit que sur sa section.
  const recette=async()=>(await state()).photos.find(p=>p.id===id).recipe;
  const attendre=async(test,message)=>{for(let i=0;i<40;i++){if(test(await recette()))return;await page.waitForTimeout(150);}assert.fail(message+' : '+JSON.stringify(await recette()));};
  const zero=titre=>page.getByRole('button',{name:'Remettre à zéro : '+titre,exact:true}),opacite=b=>b.evaluate(e=>+getComputedStyle(e).opacity);
  assert.equal(await page.locator('.rt-section .rt-reset').count(),4);for(const titre of ['Lumière','Couleur','Portrait','Détails'])assert.equal(await zero(titre).count(),1,titre);
  const saturation=page.locator('#rt-saturation');await saturation.focus();for(let i=0;i<5;i++)await saturation.press('ArrowRight');
  const courbe=page.locator('#rt-curveMidtones');await courbe.focus();for(let i=0;i<4;i++)await courbe.press('ArrowRight');
  await attendre(r=>r.saturation===5&&r.exposure===.3&&r.curveMidtones===4,'Saturation ou courbe non enregistrée');
  await page.mouse.move(400,400);await page.waitForTimeout(400);assert.equal(await opacite(zero('Lumière')),0,'Le bouton doit être caché hors survol.');
  await page.locator('.rt-section',{has:page.locator('#rt-exposure')}).hover();await page.waitForTimeout(400);assert.equal(await opacite(zero('Lumière')),1,'Le bouton doit apparaître au survol de sa section.');
  assert.ok(await zero('Détails').isDisabled(),'Rien à remettre à zéro dans Détails.');
  await zero('Lumière').click();await attendre(r=>r.exposure===0,'Lumière non remise à zéro');
  const apres=await recette();for(const k of ['exposure','contrast','highlights','shadows','whites','blacks','curveShadows','curveMidtones','curveHighlights'])assert.equal(apres[k],0,k);assert.equal(apres.saturation,5,'La section Couleur ne doit pas bouger.');
  await page.waitForFunction(()=>document.querySelector('#rt-exposure').value==='0');assert.ok(await zero('Lumière').isDisabled());
  ok('Remise à zéro de Lumière, courbe de tons comprise : bouton au survol, Couleur intacte');
  // Un réglage tout juste modifié dans une autre section, pas encore enregistré, ne doit pas être perdu.
  const contraste=page.locator('#rt-contrast');await contraste.focus();await contraste.press('ArrowRight');await contraste.press('ArrowRight');
  await page.evaluate(()=>document.querySelector('.rt-reset[aria-label="Remettre à zéro : Couleur"]').click());
  await attendre(r=>r.saturation===0&&r.contrast===2,'Couleur non remise à zéro, ou contraste perdu');
  await page.waitForFunction(()=>document.querySelector('#rt-saturation').value==='0'&&document.querySelector('#rt-contrast').value==='2');
  ok('Remise à zéro de Couleur : le réglage en attente d’une autre section est gardé');
  await page.screenshot({path:path.join(proof,'version-gratuite.png')});
  console.log(JSON.stringify({passed:true,checks},null,1));
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exit(1);});
