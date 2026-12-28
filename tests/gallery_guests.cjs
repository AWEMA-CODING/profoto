// Livraison partagée : le client ouvre ou ferme son lien aux invités ; chaque invité donne son prénom,
// garde ses photos et télécharge un zip qui ne contient que les siennes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const {Galleries}=require('../galleries.cjs');
const root=path.resolve(__dirname,'..');
const py=process.env.PROFOTO_PYTHON||path.resolve(root,'../../work/venv/Scripts/python.exe'),python=fs.existsSync(py)?py:'python';
const run=p=>JSON.parse(execFileSync(python,['-I','-c','import sys,json;sys.path.insert(0,sys.argv[1]);import gallery_assets as g;print(json.dumps(g.prepare(json.loads(sys.argv[2]))))',path.join(root,'engine'),JSON.stringify(p)],{encoding:'utf8'}));
const zipNames=file=>JSON.parse(execFileSync(python,['-I','-c','import sys,json,zipfile;print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))',file],{encoding:'utf8'}));
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'profoto-invites-'));let s;
 try{
  const photos=['awa.jpg','koffi.jpg','mariage.jpg'].map((n,i)=>{const f=path.join(tmp,n);execFileSync(python,['-I','-c','import sys;from PIL import Image;Image.new("RGB",(900,600),(int(sys.argv[2]),90,140)).save(sys.argv[1],quality=90)',f,String(60*i+40)]);return f;});
  let calls=0;s=new Galleries(path.join(tmp,'data'),async(m,p)=>{calls++;assert.equal(m,'gallery_assets');return run(p);});
  await s.start();
  const created=await s.action('create',{title:'Mariage',client:'Awa',limit:3,paths:photos});
  const g=s.items[0];g.locked=true;g.selected=g.photos.map(p=>p.id);
  await s.action('deliver',{id:g.id,paths:photos});
  const base=s.localUrl+'/d/'+g.deliveryToken,origin={Origin:s.localUrl,'Content-Type':'application/json'};
  const post=(a,b,h={})=>fetch(base+'/'+a,{method:'POST',headers:{...origin,...h},body:JSON.stringify(b)});
  // Protégé par défaut : sans code, rien.
  assert.equal((await fetch(base+'/state')).status,401);
  assert.equal((await post('protection',{open:true})).status,401);
  // Le client entre avec son code et désactive la protection.
  const auth=await post('auth',{code:created.code});assert.equal(auth.status,200);const cookie={Cookie:auth.headers.get('set-cookie').split(';')[0]};
  let st=await (await fetch(base+'/state',{headers:cookie})).json();assert.equal(st.owner,true);assert.equal(st.open,false);assert.equal(st.guests,true);
  assert.equal((await post('protection',{open:true},cookie)).status,200);
  // Un invité ouvre le lien sans code : il voit les photos, sans la main sur le réglage ni sur le zip complet.
  st=await (await fetch(base+'/state')).json();assert.equal(st.owner,false);assert.equal(st.open,true);assert.equal(st.photos.length,3);
  assert.equal((await post('protection',{open:false})).status,403);
  assert.equal((await fetch(base+'/zip')).status,403);
  assert.equal((await fetch(base+'/thumb/'+st.photos[0].id)).status,200);
  // Prénom obligatoire ; photos inconnues refusées.
  assert.equal((await post('guest',{name:'  ',picks:[]})).status,400);
  assert.equal((await post('guest',{name:'Koffi',picks:['f'.repeat(32)]})).status,400);
  // Deux invités, chacun ses photos ; le prénom retrouve la liste, sans tenir compte des majuscules.
  const [a,b,c]=st.photos.map(p=>p.id);
  assert.equal((await post('guest',{name:'Koffi',picks:[b,c]})).status,200);
  assert.equal((await post('guest',{name:'Aïcha',picks:[a]})).status,200);
  assert.deepEqual((await (await fetch(base+'/guest?name=koffi')).json()),{name:'Koffi',picks:[b,c]});
  assert.deepEqual((await (await fetch(base+'/guest?name=Inconnu')).json()).picks,[]);
  assert.equal((await fetch(base+'/guest-zip?name=Inconnu')).status,404);
  // Zip de Koffi : ses deux photos seulement, fichiers d'origine.
  calls=0;const r1=await fetch(base+'/guest-zip?name=Koffi');assert.equal(r1.status,200);assert.match(r1.headers.get('content-disposition'),/Photos-Koffi\.zip/);
  const z1=path.join(tmp,'koffi.zip');fs.writeFileSync(z1,Buffer.from(await r1.arrayBuffer()));
  assert.deepEqual(zipNames(z1).sort(),['koffi.jpg','mariage.jpg']);assert.equal(calls,1);
  // Redemandé sans changement : pas refait. Choix changés : refait, l'ancien effacé.
  await (await fetch(base+'/guest-zip?name=Koffi')).arrayBuffer();assert.equal(calls,1,'Un zip inchangé est réutilisé.');
  const oldDir=s.items[0].guests.koffi.zipDir;
  await post('guest',{name:'koffi',picks:[c]});const r2=await fetch(base+'/guest-zip?name=Koffi');const z2=path.join(tmp,'koffi2.zip');fs.writeFileSync(z2,Buffer.from(await r2.arrayBuffer()));
  assert.deepEqual(zipNames(z2),['mariage.jpg']);assert.ok(!fs.existsSync(oldDir),'L’ancien zip de l’invité est effacé.');
  const r3=await fetch(base+'/guest-zip?name=A%C3%AFcha');assert.match(r3.headers.get('content-disposition'),/Photos-A%C3%AFcha\.zip/);await r3.arrayBuffer();
  // Pas plus de 3 zips envoyés à la fois : le quatrième attend qu'une place se libère.
  await s.zipSlot();await s.zipSlot();await s.zipSlot();let fourth=false;const waiting=s.zipSlot().then(()=>{fourth=true;});
  await new Promise(r=>setTimeout(r,30));assert.equal(fourth,false);s.zipRelease();await waiting;assert.equal(fourth,true);s.zipRelease();s.zipRelease();s.zipRelease();assert.equal(s.zipActive,0);
  // Le client referme : le code est de nouveau demandé aux invités, le client garde l'accès.
  assert.equal((await post('protection',{open:false},cookie)).status,200);
  assert.equal((await fetch(base+'/state')).status,401);assert.equal((await fetch(base+'/guest?name=Koffi')).status,401);
  assert.equal((await fetch(base+'/state',{headers:cookie})).status,200);
  // La sélection (avant livraison) n'est jamais ouverte sans code.
  s.items[0].openDelivery=true;assert.equal((await fetch(s.localUrl+'/g/'+g.token+'/state')).status,401);
  // Page : interrupteur, espace invité et zip personnel présents.
  const page=fs.readFileSync(path.join(root,'gallery-client','index.html'),'utf8'),client=fs.readFileSync(path.join(root,'gallery-client','client.js'),'utf8');
  for(const id of ['share-open','share-copy','guest-name','guest-zip'])assert.ok(page.includes('id="'+id+'"'),id);
  assert.match(client,/guest-zip\?name=/);assert.match(client,/api\('protection'/);
  console.log(JSON.stringify({success:true}));
 }finally{s?.close();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1);});
