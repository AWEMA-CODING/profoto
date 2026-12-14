const {_electron:electron}=require('playwright');
const path=require('node:path');const fs=require('node:fs');const assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve(__dirname,'..');const work=path.resolve(root,'../../work');
 const profile=path.join(work,'brand-ui-'+Date.now());const output=path.join(work,'brand-exports-'+Date.now());fs.mkdirSync(output);
 const app=await electron.launch({executablePath:path.join(root,'application/SIGNE.exe'),args:['--user-data-dir='+profile]});
 try{
 const page=await app.firstWindow();await page.getByRole('button',{name:'Signer mes photos',exact:true}).click();await page.getByRole('heading',{name:'Atelier.'}).waitFor();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.getByLabel('Kit de marque',{exact:true}).selectOption('abidjan-media');
 await page.waitForFunction(async()=>{const s=await window.studio.request('state',{});return s.logos.length===4;});
 await page.locator('.logo-slot').nth(3).waitFor();assert.equal(await page.locator('.logo-slot').count(),4);
 for(const label of ['Normal','Sans fond','Blanc','Noir'])assert.equal(await page.locator('.slot-label').filter({hasText:new RegExp('^'+label+'$')}).count(),1);
 await page.evaluate(async p=>window.studio.request('import',{paths:[p]}),path.join(work,'fixtures/astronaut.png'));
 await page.waitForFunction(async()=>{const s=await window.studio.request('state',{});return s.photos.length===1&&s.job.status==='done';});
 await page.locator('.photo-button').click();
 for(const label of ['Normal','Sans fond','Blanc','Noir'])await page.locator('.variant-buttons').getByRole('button',{name:label,exact:true}).waitFor();
 await page.locator('.variant-buttons').getByRole('button',{name:'Blanc',exact:true}).click();
 await page.getByRole('button',{name:'Appliquer et valider'}).click();
 for(let variant=0;variant<4;variant++){
   await page.evaluate(async({variant,output})=>{const s=await window.studio.request('state',{});await window.studio.request('photo',{id:s.photos[0].id,variant});await window.studio.request('export',{directory:output});},{variant,output});
   await page.waitForFunction(async()=>{const s=await window.studio.request('state',{});return s.job.status==='done';});
   const s=await page.evaluate(()=>window.studio.request('state',{}));assert.equal(s.job.errors.length,0);assert.equal(fs.readdirSync(s.job.output).filter(x=>x.endsWith('.jpg')).length,1);
 }
 await page.screenshot({path:path.join(work,'atelier-abidjan-media.png')});
 assert.deepEqual(errors,[]);console.log('Brand UI passed: preset selector, 4 visible variants, editor choice and actual export of each variant.');
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exit(1);});
