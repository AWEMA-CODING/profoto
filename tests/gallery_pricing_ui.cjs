// Client page with paid extras: retouched/raw switch, live total, confirmation. Saves screenshots in work/.
const {Galleries}=require('../galleries.cjs');const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../../../work/gallery-pricing-'+Date.now());fs.mkdirSync(root,{recursive:true});
const python=path.resolve(__dirname,'../../../work/venv/Scripts/python.exe'),modulePath=path.resolve(__dirname,'../engine/gallery_assets.py');
const rpc=async(method,p)=>new Promise((resolve,reject)=>{const child=spawn(python,['-c',"import importlib.util,json,sys; s=importlib.util.spec_from_file_location('g',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(json.dumps(m.prepare(json.load(sys.stdin))))",modulePath],{env:{...process.env,PYTHONUTF8:'1'},windowsHide:true});let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);child.on('exit',code=>code?reject(Error(err)):resolve(JSON.parse(out)));child.stdin.end(JSON.stringify(p));});
(async()=>{let server,browser;try{
 const sourceDir=path.join(root,'sources');fs.mkdirSync(sourceDir);await new Promise((resolve,reject)=>{const p=spawn(python,['-c',"from PIL import Image,ImageDraw;import sys;from pathlib import Path\nfor i in range(6):\n im=Image.new('RGB',(1800,1200),(40+i*25,70,100));ImageDraw.Draw(im).text((600,400),'PHOTO '+str(i),fill='white');im.save(Path(sys.argv[1])/('photo-'+str(i)+'.jpg'))",sourceDir],{windowsHide:true});p.on('exit',c=>c?reject(Error('fixtures')):resolve());});
 server=await new Galleries(path.join(root,'data'),rpc).start();const paths=fs.readdirSync(sourceDir).map(n=>path.join(sourceDir,n));
 const g=await server.action('create',{title:'Séance Démo',client:'Cliente Démo',limit:2,days:14,paths});assert.equal(g.pricing.extras,true);assert.equal(g.pricing.retouch,2000);
 browser=await chromium.launch({channel:'chrome'});const shots=[];
 for(const [label,viewport] of [['ordinateur',{width:1280,height:900}],['telephone',{width:390,height:844}]]){
  const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(g.selectionUrl);await page.fill('#code',g.code);await page.click('#auth button');await page.getByText('VOTRE FORFAIT').waitFor();
  if(label==='ordinateur'){const choose=page.locator('button[data-choice]');for(let i=0;i<4;i++){await choose.nth(i).click();await page.waitForFunction(()=>!document.querySelector('button[data-choice]:disabled')||true);await page.waitForTimeout(250);}
   await page.locator('article.chosen .mode-raw').nth(3).click();await page.waitForTimeout(400);
   const extra=await page.textContent('#summary-extra');assert.match(extra,/2 photos en supplément · 3\s000 F/);await page.click('#quote-toggle');assert.equal(await page.textContent('#q-total'),'3 000 F');}
  else{await page.reload();await page.getByText('VOTRE FORFAIT').waitFor();await page.click('#quote-toggle');}
  const file=path.join(root,'apercu-'+label+'.png');await page.screenshot({path:file,fullPage:false});shots.push(file);
  if(label==='ordinateur'){await page.click('#quote-toggle');await page.locator('#grid').scrollIntoViewIfNeeded();const f2=path.join(root,'apercu-'+label+'-grille.png');await page.screenshot({path:f2});shots.push(f2);}
  assert.deepEqual(errors,[]);await page.close();}
 // Opening animation: never under a test tool; with the demo setting "force" it plays, a tap skips it, and left alone it ends by itself.
 {const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[],layer=()=>page.evaluate(()=>!!document.getElementById('intro'));
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|Refused to/i.test(m.text()))errors.push(m.text());});
  await page.goto(g.selectionUrl);assert.equal(await layer(),false,'opening animation played under a test tool');
  await page.evaluate(()=>localStorage.setItem('profoto.intro','force'));await page.reload();assert.equal(await layer(),true,'opening animation missing with "force"');
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('intro-play')),true);
  await page.mouse.click(195,400);assert.equal(await layer(),false,'a tap did not skip the opening animation');
  await page.reload();assert.equal(await layer(),true);await page.waitForFunction(()=>!document.getElementById('intro'),null,{timeout:8000});
  await page.locator('#code').click();assert.deepEqual(errors,[]);await page.close();}
 const state=JSON.parse(fs.readFileSync(path.join(root,'data','galleries.json'),'utf8'))[0];assert.equal(state.selected.length,4);assert.equal(Object.values(state.modes).filter(m=>m==='raw').length,1);
 console.log(JSON.stringify({passed:true,shots}));
}catch(e){console.error(e);process.exitCode=1;}finally{await browser?.close();server?.close();}})();
