const {_electron:electron}=require('playwright');const path=require('node:path');const assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve(__dirname,'..');const work=path.resolve(root,'../../work');
 const app=await electron.launch({executablePath:path.join(root,'application/SIGNE.exe'),args:['--user-data-dir='+path.join(work,'placement-ui-'+Date.now())]});
 try{
  const page=await app.firstWindow();await page.getByRole('button',{name:'Signer mes photos',exact:true}).click();await page.getByRole('heading',{name:'Atelier.'}).waitFor();
  const until=async(fn)=>{for(let i=0;i<100;i++){const s=await page.evaluate(()=>window.studio.request('state',{}));if(fn(s))return s;await new Promise(r=>setTimeout(r,150));}throw new Error('State timeout');};
  const mode=page.getByRole('group',{name:'Stratégie de placement'});
  await mode.getByRole('button',{name:'Rendu pro',exact:true}).waitFor();
  await page.getByLabel('Kit de marque',{exact:true}).selectOption('abidjan-media');
  await until(s=>s.logos.length===4);
  await page.evaluate(p=>window.studio.request('import',{paths:[p]}),path.join(work,'fixtures/astronaut.png'));
  await until(s=>s.job.status==='done'&&s.photos.length===1);
  let state=await page.evaluate(async()=>await window.studio.request('state',{}));assert.equal(state.settings.size,9);assert.equal(state.settings.placementMode,'negative-space');assert.equal(state.photos[0].plan.faceOverlap,0);assert.ok(state.photos[0].plan.w<=.09);
  await mode.getByRole('button',{name:'Discrétion',exact:true}).click();
  await until(s=>s.job.status==='done'&&s.settings.placementMode==='discretion');
  state=await page.evaluate(()=>window.studio.request('state',{}));assert.ok(state.photos[0].plan.cropAreaLoss<.2);assert.equal(state.photos[0].plan.faceOverlap,0);
  await mode.getByRole('button',{name:'Rendu pro',exact:true}).click();
  await until(s=>s.job.status==='done'&&s.settings.placementMode==='negative-space');
  console.log('Packaged UI: « Rendu pro » by default (the « Protection » mode was removed), compact size, face avoidance and switch to/from « Discrétion » passed.');
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exit(1);});
