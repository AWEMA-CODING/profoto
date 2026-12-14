// Sélection client confirmée -> « Retoucher dans Profoto » : les photos choisies arrivent dans la Retouche.
const {_electron}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),report=JSON.parse(fs.readFileSync(path.join(root,'verification-ux-lab','report.json')));
const seedParent=path.dirname(report.profile),seed=process.env.UX_LAB_SEED||[path.join(seedParent,'profile-backup-20261113-172209'),report.profile].find(d=>fs.existsSync(path.join(d,'galeries','galleries.json')));
if(!seed)throw new Error('Profil de démo UX LAB introuvable.');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'retouch-gallery-'));fs.cpSync(seed,profile,{recursive:true,filter:p=>!/(Cache|DevToolsActivePort|Singleton)/.test(path.basename(p))});
fs.rmSync(path.join(profile,'atelier','retouche'),{recursive:true,force:true});
const gfile=path.join(profile,'galeries','galleries.json'),gal=JSON.parse(fs.readFileSync(gfile,'utf8'));for(const g of gal){g.expires=Date.now()+14*86400000;if(g.locked)delete g.delivered;}// la séance revient à l’étape Retouches
fs.writeFileSync(gfile,JSON.stringify(gal));
const demo=gal.find(g=>g.locked&&g.selectionFolders?.length);assert(demo,'aucune sélection confirmée dans le profil de démo');
const expected=fs.readdirSync(demo.selectionFolders[0]).filter(f=>/\.(jpe?g|png)$/i.test(f)).length;
(async()=>{const app=await _electron.launch({executablePath:path.join(root,'application/SIGNE.exe'),args:['--ux-lab','--ux-guided','--user-data-dir='+profile]});
 try{const page=await app.firstWindow();await page.setViewportSize({width:1440,height:900});
  for(const mode of ['guided','classic-lab']){
   if(mode==='classic-lab'){await page.getByRole('button',{name:'Atelier contextuel'}).click();await page.evaluate(()=>window.studio.request('retouch_clear',{}));}
   await page.getByRole('button',{name:'Sélections clients',exact:true}).click();
   await page.getByRole('button',{name:new RegExp(demo.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).first().click();
   await page.waitForTimeout(800);const go=page.getByRole('button',{name:'Retoucher dans Profoto'});
   await go.scrollIntoViewIfNeeded();
   await go.click();
   await page.getByRole('heading',{name:'Retouche.'}).waitFor();
   await page.getByText(new RegExp('Sélection « '+demo.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+' »')).waitFor({timeout:30000});
   const st=await page.evaluate(()=>window.studio.request('retouch_state',{}));
   assert.equal(st.photos.length,expected);await page.locator('.rt-thumb img').first().waitFor({timeout:60000});
   console.log('✓',mode,': sélection client ouverte dans la Retouche ('+expected+' photos)');
   await page.screenshot({path:path.join(root,'verification-retouche','depuis-selection-'+mode+'.png')});
  }
  console.log(JSON.stringify({passed:true}));
 }finally{await app.close();}
})().catch(e=>{console.error(e);process.exit(1);});
