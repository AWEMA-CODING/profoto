// Galerie client : vignettes légères pour la grille, fabriquées une seule fois, et images gardées en cache par le navigateur.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const {Galleries}=require('../galleries.cjs');
const root=path.resolve(__dirname,'..');
const py=process.env.PROFOTO_PYTHON||path.resolve(root,'../../work/venv/Scripts/python.exe');
const run=p=>JSON.parse(execFileSync(fs.existsSync(py)?py:'python',['-I','-c','import sys,json;sys.path.insert(0,sys.argv[1]);import gallery_assets as g;print(json.dumps(g.prepare(json.loads(sys.argv[2]))))',path.join(root,'engine'),JSON.stringify(p)],{encoding:'utf8'}));
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'profoto-vignettes-'));
 try{
  // Une grande photo de test, plus grande que l'aperçu (2048 px).
  const photo=path.join(tmp,'grande.jpg');
  execFileSync(fs.existsSync(py)?py:'python',['-I','-c','import sys;from PIL import Image,ImageDraw;im=Image.new("RGB",(4000,2667));d=ImageDraw.Draw(im);[d.line((0,i,4000,2667-i),fill=(i%255,(i*7)%255,(i*3)%255),width=3) for i in range(0,2667,9)];im.save(sys.argv[1],quality=95)',photo]);
  const previews=path.join(tmp,'previews');
  const [made]=run({paths:[photo],target:previews,client:'Essai'});
  const preview=path.join(previews,made.asset),thumb=preview.replace(/\.jpg$/,'-vignette.jpg');
  assert.ok(fs.existsSync(thumb),'Une nouvelle galerie doit recevoir ses vignettes dès sa création.');
  assert.ok(fs.statSync(thumb).size*4<fs.statSync(preview).size,'La vignette doit être bien plus légère que l’aperçu.');
  // Galerie ancienne : vignette absente, fabriquée une seule fois même pour des demandes simultanées.
  fs.unlinkSync(thumb);let calls=0;
  const g=new Galleries(path.join(tmp,'root'),async(m,p)=>{calls++;assert.equal(m,'gallery_assets');return run(p);});
  const got=await Promise.all([g.thumbFor(preview),g.thumbFor(preview),g.thumbFor(preview)]);
  assert.deepEqual(new Set(got),new Set([thumb]));assert.equal(calls,1,'Une seule fabrication pour des demandes simultanées.');
  assert.equal(await g.thumbFor(preview),thumb);assert.equal(calls,1,'Une vignette existante est réutilisée.');
  // Fabrication impossible : repli sur l'aperçu.
  const broken=new Galleries(path.join(tmp,'root2'),async()=>{throw Error('moteur indisponible');});
  const other=path.join(previews,'0'.repeat(32)+'.jpg');fs.copyFileSync(preview,other);
  assert.equal(await broken.thumbFor(other),other);
  // En-têtes : images gardées en cache, téléchargements non.
  const headers=(file,download)=>{let h;const r={headersSent:false,writeHead:(s,x)=>{h=x;},on(){return r;},once(){return r;},emit(){return true;},write(){return true;},end(){}};const read=fs.createReadStream;fs.createReadStream=()=>({pipe(){}});try{g.asset(r,file,download);}finally{fs.createReadStream=read;}return h;};
  assert.match(headers(thumb,false)['Cache-Control'],/max-age/);
  assert.equal(headers(thumb,true)['Cache-Control'],undefined);
  // Page de galerie : la grille demande les vignettes et réutilise ses images d'un affichage à l'autre.
  const client=fs.readFileSync(path.join(root,'gallery-client','client.js'),'utf8');
  assert.match(client,/\/thumb\//);assert.match(client,/images\.get\(p\.id\)/);
  console.log(JSON.stringify({success:true,apercu:fs.statSync(preview).size,vignette:fs.statSync(thumb).size}));
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
