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
  await page.screenshot({path:path.join(proof,'version-gratuite.png')});
  console.log(JSON.stringify({passed:true,checks},null,1));
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exit(1);});
