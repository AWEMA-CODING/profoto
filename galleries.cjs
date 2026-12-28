const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
// Default grid for photos beyond the package (F CFA). The package covers retouched photos first, then raw ones.
const FIXED_PORT=47810;
// Named tunnel (fixed link): hostname + token kept in the user profile only, never in git nor sent to the renderer.
const HOSTNAME_RE=/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const DEFAULT_PRICING={extras:true,retouch:2000,raw:1000,currency:'F'};
const price=v=>Math.max(0,Math.min(10000000,Math.round(Number(v)||0)));
// Invités d'une livraison : un prénom tapé par l'invité, ses photos marquées, puis un zip de ces seules photos.
const GUEST_ZIP_SLOTS=3,MAX_GUESTS=300;
const guestName=v=>String(v||'').normalize('NFC').replace(/[\u0000-\u001f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,40);
const guestKey=name=>name.toLocaleLowerCase('fr');
const fileSafe=name=>name.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'')||'invite';
function pricingOf(g){return g.pricing?{...DEFAULT_PRICING,...g.pricing}:{...DEFAULT_PRICING,extras:false};}
function quote(g,selected=g.selected,modes=g.modes||{}){const pr=pricingOf(g),raw=selected.filter(id=>modes[id]==='raw').length,retouch=selected.length-raw,included=Math.min(g.limit,selected.length),extraRetouch=Math.max(0,retouch-g.limit),extraRaw=Math.max(0,raw-Math.max(0,g.limit-retouch));return {total:selected.length,retouch,raw,included,extraRetouch,extraRaw,amount:pr.extras?extraRetouch*pr.retouch+extraRaw*pr.raw:0,pricing:pr};}
class Galleries{
 constructor(root,rpc,thumbnailer){this.thumbnailer=thumbnailer;this.root=root;this.rpc=rpc;fs.mkdirSync(root,{recursive:true});this.file=path.join(root,'galleries.json');this.items=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file,'utf8')):[];this.sessions=new Map();this.attempts=new Map();this.publicUrl='';this.shareError='';this.tunnelFile=path.join(root,'tunnel.json');try{this.named=JSON.parse(fs.readFileSync(this.tunnelFile,'utf8'));}catch{this.named=null;}}
 tunnelInfo(){const port=this.server?.address()?.port;return {mode:this.named?.token?'fixe':'temporaire',hostname:this.named?.hostname||'',port,fixedPort:FIXED_PORT,portOk:port===FIXED_PORT,active:!!this.publicUrl,publicUrl:this.publicUrl};}
 save(){const temp=this.file+'.tmp';fs.writeFileSync(temp,JSON.stringify(this.items,null,2));fs.renameSync(temp,this.file);}
 async start(){this.server=http.createServer((q,r)=>this.handle(q,r).catch(()=>this.json(r,500,{error:'Une erreur est survenue.'})));// Fixed port so a named Cloudflare tunnel can target http://localhost:47810; random port if it is taken.
   await new Promise((resolve,reject)=>{const tryListen=port=>{this.server.once('error',e=>{if(port&&e.code==='EADDRINUSE')tryListen(0);else reject(e);});this.server.listen(port,'127.0.0.1',resolve);};tryListen(FIXED_PORT);});this.localUrl='http://127.0.0.1:'+this.server.address().port;for(const g of this.items){if(g.locked&&!g.selectionFolders){try{await this.materializeSelection(g);}catch{/* Visible in the photographer interface; retry remains available. */}}}return this;}
 // Codes d'accès retenus chiffrés (vault = safeStorage d'Electron, lié à la session Windows) ; sans vault, rien n'est retenu.
 seal(code){try{return this.vault?.available()?this.vault.seal(code):undefined;}catch{return undefined;}}
 unseal(v){try{return v&&this.vault?.available()?this.vault.open(v):'';}catch{return '';}}
 summary(g){return {...g,codeHash:undefined,codeSealed:undefined,accessCode:this.unseal(g.codeSealed),online:g.online?{...g.online,codeSealed:undefined}:g.online,onlineCode:this.unseal(g.online?.codeSealed),pricing:pricingOf(g),modes:g.modes||{},quote:quote(g),photos:g.photos.map(p=>({id:p.id,name:p.name})),finals:g.finals.map(p=>({id:p.id,name:p.name})),selectionUrl:(this.publicUrl||this.localUrl)+'/g/'+g.token,deliveryUrl:g.deliveryToken?(this.publicUrl||this.localUrl)+'/d/'+g.deliveryToken:''};}
 async materializeSelection(g){
  if(!g.locked)throw Error('Le client doit confirmer sa sélection.');
  const client=g.client.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,45)||'Client';
  const folderName='Selection_'+client+'_'+g.id.slice(0,8)+'_v'+(g.selectionRevision||1);
  const groups=new Map();
  for(const id of g.selected){const f=g.photos.find(p=>p.id===id);if(!f)continue;const parent=path.dirname(path.resolve(f.source));if(!groups.has(parent))groups.set(parent,[]);groups.get(parent).push(f);}
  g.selectionFolders=[...groups.keys()].map(parent=>path.join(parent,folderName));g.selectionCopyError='';this.save();
  try{for(const [parent,photos] of groups){const folder=path.resolve(parent,folderName);if(path.dirname(folder)!==parent)throw Error('Dossier source invalide.');await fs.promises.mkdir(folder,{recursive:true});const names=new Map();for(const f of photos){const name=path.basename(f.name);const key=name.toLowerCase();names.set(key,(names.get(key)||0)+1);}for(const f of photos){const name=path.basename(f.name);const dest=(g.modes||{})[f.id]==='raw'?path.join(folder,'Brutes'):folder;if(dest!==folder)await fs.promises.mkdir(dest,{recursive:true});const target=path.join(dest,names.get(name.toLowerCase())>1?f.id.slice(0,8)+'_'+name:name);try{await fs.promises.copyFile(f.source,target,fs.constants.COPYFILE_EXCL);}catch(e){if(e.code!=='EEXIST')throw e;}}}
   g.selectionCopyReady=true;this.save();return {folder:g.selectionFolders[0],folders:g.selectionFolders,message:g.selected.length+' photos organisées dans le dossier source.'};
  }catch(e){g.selectionCopyReady=false;g.selectionCopyError='Copie des photos impossible : '+e.message;this.save();throw Error(g.selectionCopyError);}
 }
 async action(method,p={}){
  if(method==='list')return {items:this.items.map(g=>this.summary(g)),publicUrl:this.publicUrl,localUrl:this.localUrl,shareError:this.shareError,tunnel:this.tunnelInfo()};
  if(method==='media'){
   const gallery=this.items.find(g=>g.id===p.id);if(!gallery)throw Error('Galerie introuvable.');
   const photos=p.delivery?gallery.finals:gallery.photos;
   const requested=Array.isArray(p.ids)?new Set(p.ids.slice(0,36)):null;
   const subset=requested?photos.filter(f=>requested.has(f.id)).slice(0,36):photos.slice(Math.max(0,Number(p.offset)||0),Math.max(0,Number(p.offset)||0)+Math.min(36,Math.max(1,Number(p.limit)||36)));
   const folder=p.delivery?gallery.finalDir:path.join(this.root,gallery.id,'previews');
   return Promise.all(subset.map(async f=>{const filename=path.join(folder,f.asset);try{return {id:f.id,name:f.name,preview:this.thumbnailer?await this.thumbnailer(filename,Math.min(1500,Math.max(240,Number(p.size)||640))):'data:image/jpeg;base64,'+(await fs.promises.readFile(filename)).toString('base64')};}catch{return {id:f.id,name:f.name,preview:''};}}));
  }
  if(method==='share')return this.share();
  if(method==='tunnel_get')return this.tunnelInfo();
  if(method==='tunnel_set'){const hostname=String(p.hostname||'').trim().toLowerCase().replace(/^https?:\/\//,'').replace(/\/.*$/,''),token=String(p.token||'').trim()||this.named?.token||'';if(!HOSTNAME_RE.test(hostname))throw Error('Adresse invalide. Exemple : galerie.mondomaine.com');if(!/^[A-Za-z0-9_=+\/-]{50,}$/.test(token))throw Error('Jeton du tunnel invalide : copiez le jeton complet affiché par Cloudflare.');this.named={hostname,token};const t=this.tunnelFile+'.tmp';fs.writeFileSync(t,JSON.stringify(this.named),{mode:0o600});fs.renameSync(t,this.tunnelFile);await this.action('stop_share');return this.tunnelInfo();}
  if(method==='tunnel_clear'){this.named=null;try{fs.unlinkSync(this.tunnelFile);}catch{/* already absent */}await this.action('stop_share');return this.tunnelInfo();}
  if(method==='stop_share'){if(this.tunnel)this.tunnel.kill();this.tunnel=null;this.publicUrl='';return true;}
  if(method==='create'){
   if(!String(p.title||'').trim()||!String(p.client||'').trim())throw Error('Indiquez la séance et le client.');
   if(!Number.isInteger(p.limit)||p.limit<1||p.limit>10000)throw Error('Quota invalide.');
   if(!Array.isArray(p.paths)||!p.paths.length)throw Error('Choisissez les photos de la séance.');
   const code=crypto.randomInt(100000,1000000).toString(),id=crypto.randomUUID(),dir=path.join(this.root,id);
   // Batches of 20: one RPC for a 300+ photo shoot exceeded the 120 s engine timeout.
   const photos=[];for(let i=0;i<p.paths.length;i+=20)photos.push(...await this.rpc('gallery_assets',{paths:p.paths.slice(i,i+20),target:path.join(dir,'previews'),client:p.client}));
   if(!photos.length)throw Error('Aucune photo compatible.');
   const g={id,title:p.title.trim().slice(0,120),client:p.client.trim().slice(0,120),package:String(p.package||'').slice(0,120),limit:p.limit,token:crypto.randomBytes(24).toString('hex'),codeHash:hash(code),codeSealed:this.seal(code),days:Math.min(90,Math.max(1,Number(p.days)||14)),expires:Date.now()+Math.min(90,Math.max(1,Number(p.days)||14))*86400000,photos,finals:[],selected:[],modes:{},pricing:(o=>o?{extras:!!o.extras,retouch:price(o.retouch),raw:price(o.raw),currency:'F'}:{...DEFAULT_PRICING})(p.pricing||(p.extras!==undefined?p:null)),locked:false,revoked:false,created:Date.now()};
   this.items.unshift(g);this.save();return {...this.summary(g),code};
  }
  const g=this.items.find(g=>g.id===p.id);if(!g)throw Error('Séance introuvable.');
  if(method==='revoke'){g.revoked=true;this.save();return true;}
  if(method==='reopen'){g.locked=false;this.save();return true;}
  // Raise or lower the client's quota on a live gallery: link, code and current choices are kept.
  if(method==='set_limit'){const n=Number(p.limit);if(!Number.isInteger(n)||n<1||n>Math.min(10000,g.photos.length))throw Error('Nombre invalide (1 à '+g.photos.length+').');if(n<g.selected.length)throw Error('Le client a déjà choisi '+g.selected.length+' photos : le nombre ne peut pas être inférieur.');if(g.delivered)throw Error('Cette séance est déjà livrée.');g.limit=n;this.save();return this.summary(g);}
  // Package and extra-photo grid on a live gallery: link, code and current choices are kept.
  if(method==='set_offer'){if(g.delivered)throw Error('Cette séance est déjà livrée.');const cur=pricingOf(g),n=Number(p.limit),extras=p.extras===undefined?cur.extras:!!p.extras;if(!Number.isInteger(n)||n<1||n>Math.min(10000,g.photos.length))throw Error('Nombre invalide (1 à '+g.photos.length+').');if(!extras&&n<g.selected.length)throw Error('Le client a déjà choisi '+g.selected.length+' photos : activez les photos supplémentaires ou gardez au moins '+g.selected.length+'.');g.limit=n;g.pricing={extras,retouch:p.retouch===undefined?cur.retouch:price(p.retouch),raw:p.raw===undefined?cur.raw:price(p.raw),currency:'F'};this.save();return this.summary(g);}
  if(method==='code'){const code=crypto.randomInt(100000,1000000).toString();g.codeHash=hash(code);g.codeSealed=this.seal(code);for(const [k,v] of this.sessions)if(v.id===g.id)this.sessions.delete(k);this.save();return {code};}
  if(method==='selected_export')return this.materializeSelection(g);
  if(method==='deliver'){
   if(!g.locked)throw Error('Le client doit confirmer sa sélection avant la livraison.');
   if(!p.paths?.length)throw Error('Choisissez les versions finales.');
   const finalDir=path.join(this.root,g.id,'delivery-'+crypto.randomBytes(8).toString('hex'));fs.mkdirSync(finalDir,{recursive:true});
   const copies=p.paths.map((f,i)=>{const folder=path.join(finalDir,'originals',String(i));fs.mkdirSync(folder,{recursive:true});const dest=path.join(folder,path.basename(f));fs.copyFileSync(f,dest);return dest;});
   const finals=await this.rpc('gallery_assets',{paths:copies,target:finalDir,final:true});if(!finals.length)throw Error('Aucun fichier final compatible.');
   g.finals=finals;g.finalDir=finalDir;g.deliveryToken=crypto.randomBytes(24).toString('hex');g.delivered=Date.now();g.expires=Date.now()+(g.days||14)*86400000;this.save();return this.summary(g);
  }
  throw Error('Action inconnue.');
 }
 async share(){
  if(this.publicUrl)return {publicUrl:this.publicUrl};
  if(this.sharing)return this.sharing;
  this.sharing=new Promise((resolve,reject)=>{
   const candidates=[path.join(__dirname,'runtime','cloudflared.exe'),path.join(process.env.ProgramFiles||'C:/Program Files','cloudflared','cloudflared.exe'),path.join(path.dirname(this.root),'cloudflared.exe')];
   const exe=candidates.find(p=>fs.existsSync(p))||'cloudflared';
   const named=this.named?.token&&this.named?.hostname;
   if(named&&this.server.address().port!==FIXED_PORT){this.shareError='Le port '+FIXED_PORT+' est occupé : fermez l’autre programme qui l’utilise puis relancez Profoto.';reject(Error(this.shareError));return;}
   // Named tunnel: token via environment (not visible in the process list); routing to localhost:47810 is set in Cloudflare.
   const child=named?spawn(exe,['tunnel','--no-autoupdate','run'],{windowsHide:true,env:{...process.env,TUNNEL_TOKEN:this.named.token}}):spawn(exe,['tunnel','--url',this.localUrl,'--no-autoupdate'],{windowsHide:true});this.tunnel=child;
   let settled=false,tunnelUrl='',connected=false;const timer=setTimeout(()=>fail('Le tunnel HTTPS ne répond pas.'),45000);
   const fail=message=>{this.shareError=message;if(!settled){settled=true;clearTimeout(timer);child.kill();reject(Error(message));}};
   child.on('error',()=>fail('Installez cloudflared pour activer le lien HTTPS. Le test local reste disponible.'));
   child.on('exit',()=>{if(this.tunnel===child){this.publicUrl='';this.tunnel=null;fail('Le partage HTTPS est arrêté.');}});
   const read=data=>{const log=String(data),found=named?null:log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);if(named)tunnelUrl='https://'+this.named.hostname;else if(found)tunnelUrl=found[0];if(named&&/Unauthorized|invalid token|failed to unmarshal/i.test(log))fail('Cloudflare refuse le jeton du tunnel : vérifiez-le dans « Lien fixe ».');if(log.includes('Registered tunnel connection'))connected=true;if(tunnelUrl&&connected&&!settled){settled=true;clearTimeout(timer);this.publicUrl=tunnelUrl;this.shareError='';resolve({publicUrl:this.publicUrl});}};
   child.stderr.on('data',read);child.stdout.on('data',read);
  }).finally(()=>{this.sharing=null;});return this.sharing;
 }
 json(r,status,data){if(r.headersSent)return;r.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});r.end(JSON.stringify(data));}
 async body(q){let body='';for await(const b of q){body+=b;if(body.length>100000)throw Error('Requête trop longue');}return JSON.parse(body||'{}');}
 asset(r,file,download){if(!fs.existsSync(file))return this.json(r,404,{error:'Fichier introuvable'});r.writeHead(200,{...(download?{}:{'Cache-Control':'private, max-age=604800, immutable'}),'Content-Type':download?'application/octet-stream':'image/jpeg','Content-Length':fs.statSync(file).size,...(download?{'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(path.basename(file))}:{} )});fs.createReadStream(file).pipe(r);}
 async handle(q,r){
  r.setHeader('Cache-Control','no-store');r.setHeader('X-Content-Type-Options','nosniff');r.setHeader('Referrer-Policy','no-referrer');r.setHeader('X-Frame-Options','DENY');r.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  const u=new URL(q.url,'http://local');
  if(q.method==='OPTIONS')return this.json(r,405,{error:'Méthode refusée'});
  if(u.pathname==='/client.js'||u.pathname==='/client.css'){r.setHeader('Content-Type',u.pathname.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');return fs.createReadStream(path.join(__dirname,'gallery-client',u.pathname.slice(1))).pipe(r);}
  const m=u.pathname.match(/^\/(g|d)\/([a-f0-9]{48})(?:\/(.*))?$/);if(!m)return this.json(r,404,{error:'Lien introuvable'});
  const delivery=m[1]==='d',token=m[2],action=m[3]||'';const g=this.items.find(g=>delivery?g.deliveryToken===token:g.token===token);
  if(!g||g.revoked||g.expires<Date.now())return this.json(r,410,{error:'Ce lien a expiré ou a été désactivé.'});
  if(!action&&q.method==='GET'){r.setHeader('Content-Type','text/html; charset=utf-8');return fs.createReadStream(path.join(__dirname,'gallery-client','index.html')).pipe(r);}
  if(q.method==='POST'){
   const origin=q.headers.origin;if(!origin||origin!==(this.publicUrl||this.localUrl)&&origin!==this.localUrl)return this.json(r,403,{error:'Origine refusée'});
  }
  if(action==='auth'&&q.method==='POST'){
   const key=hash(token+':'+q.socket.remoteAddress),entry=this.attempts.get(key)||{n:0,until:Date.now()+600000};if(entry.until<Date.now()){entry.n=0;entry.until=Date.now()+600000;}if(entry.n>=10)return this.json(r,429,{error:'Trop de tentatives. Réessayez dans dix minutes.'});
   const b=await this.body(q);entry.n++;this.attempts.set(key,entry);if(hash(String(b.code))!==g.codeHash)return this.json(r,403,{error:'Code incorrect.'});
   entry.n=0;const session=crypto.randomBytes(32).toString('hex');this.sessions.set(session,{id:g.id,token,expires:Date.now()+43200000,role:'client'});
   r.setHeader('Set-Cookie',`signe_${token.slice(0,8)}=${session}; HttpOnly; SameSite=Strict; Path=/${m[1]}/${token}; Max-Age=43200${this.publicUrl?'; Secure':''}`);return this.json(r,200,{ok:true});
  }
  const cookie=q.headers.cookie||'',sessionId=cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('signe_'+token.slice(0,8)+'='))?.split('=')[1],session=this.sessions.get(sessionId);
  const signedIn=session&&session.id===g.id&&session.token===token&&session.expires>Date.now();
  // Livraison ouverte par le client : le lien suffit, sans code ; seuls ceux entrés avec le code gardent la main sur ce réglage.
  const owner=!!signedIn,open=delivery&&!!g.openDelivery;
  if(!signedIn&&!open)return this.json(r,401,{error:'Saisissez votre code d’accès.'});
  if(action==='protection'&&q.method==='POST'&&delivery){if(!owner)return this.json(r,403,{error:'Saisissez le code pour changer ce réglage.'});const b=await this.body(q);g.openDelivery=b.open===true;this.save();return this.json(r,200,{ok:true,open:g.openDelivery});}
  if(action==='zip'&&!owner)return this.json(r,403,{error:'Le téléchargement complet est réservé au client.'});
  if(action==='state'&&q.method==='GET')return this.json(r,200,{title:g.title,client:g.client,limit:g.limit,selected:g.selected,modes:g.modes||{},pricing:pricingOf(g),quote:quote(g),locked:g.locked,delivery,guests:delivery,open:delivery&&!!g.openDelivery,owner,photos:(delivery?g.finals:g.photos).map(f=>({id:f.id,name:f.name}))});
  if(action==='selection'&&q.method==='POST'&&!delivery){
   if(g.locked)return this.json(r,409,{error:'Votre sélection est déjà confirmée.'});const b=await this.body(q);if(g.locked)return this.json(r,409,{error:'Votre sélection est déjà confirmée.'});if(!Array.isArray(b.selected))return this.json(r,400,{error:'Sélection invalide.'});const selected=[...new Set(b.selected)];
   const modes={};if(b.modes&&typeof b.modes==='object')for(const id of selected)if(b.modes[id]==='raw')modes[id]='raw';
   if(selected.length>(pricingOf(g).extras?g.photos.length:g.limit)||selected.some(id=>!g.photos.some(f=>f.id===id)))return this.json(r,400,{error:'Sélection invalide ou quota dépassé.'});
   if(b.confirm&&!selected.length)return this.json(r,400,{error:'Sélectionnez au moins une photo.'});
   g.selected=selected;g.modes=modes;if(b.confirm){g.locked=true;g.confirmed=Date.now();g.confirmedQuote=quote(g);g.selectionRevision=(g.selectionRevision||0)+1;g.selectionCopyReady=false;}this.save();if(b.confirm){try{await this.materializeSelection(g);}catch{/* The confirmed choice remains saved; photographer can retry copying. */}}return this.json(r,200,{ok:true,quote:quote(g)});
  }
  if(delivery&&(action==='guest'||action==='guest-zip')){
   const sent=q.method==='POST'?await this.body(q):null,name=guestName(sent?sent.name:u.searchParams.get('name'));
   if(q.method==='POST'&&action!=='guest')return this.json(r,405,{error:'Méthode refusée'});
   if(!name)return this.json(r,400,{error:'Indiquez votre prénom.'});
   g.guests=g.guests||{};const key=guestKey(name),known=g.guests[key];
   if(action==='guest'&&q.method==='GET')return this.json(r,200,{name:known?.name||name,picks:known?.picks||[]});
   if(action==='guest'&&q.method==='POST'){
    const picks=[...new Set(Array.isArray(sent?.picks)?sent.picks:[])];
    if(picks.some(id=>!g.finals.some(f=>f.id===id)))return this.json(r,400,{error:'Photo inconnue.'});
    if(!known&&Object.keys(g.guests).length>=MAX_GUESTS)return this.json(r,409,{error:'Trop d’invités sur cette galerie.'});
    g.guests[key]={...known,name:known?.name||name,picks,updated:Date.now()};this.save();return this.json(r,200,{ok:true,count:picks.length});
   }
   if(action==='guest-zip'&&q.method==='GET'){
    if(!known?.picks?.length)return this.json(r,404,{error:'Aucune photo choisie.'});
    let zip;try{zip=await this.guestZip(g,known);}catch{return this.json(r,500,{error:'Le zip n’a pas pu être préparé. Réessayez.'});}
    await this.zipSlot();let freed=false;const free=()=>{if(!freed){freed=true;this.zipRelease();}};r.on('close',free);r.on('finish',free);
    return this.asset(r,zip,true);
   }
   return this.json(r,405,{error:'Méthode refusée'});
  }
  if(action==='zip'&&delivery&&q.method==='GET')return this.asset(r,path.join(g.finalDir,'livraison.zip'),true);
  const fmatch=action.match(/^(preview|thumb|download|full)\/([a-f0-9]{32})$/);if(fmatch&&q.method==='GET'){
   // Vue agrandie d'une livraison : le fichier d'origine, octet pour octet, affiché dans la page (pas d'aperçu recompressé).
   if(fmatch[1]==='full'){const file=delivery&&g.finals.find(f=>f.id===fmatch[2]);if(!file)return this.json(r,404,{error:'Photo introuvable'});const type={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png'}[path.extname(file.source).toLowerCase()];if(!type||!fs.existsSync(file.source))return this.json(r,404,{error:'Fichier introuvable'});r.writeHead(200,{'Content-Type':type,'Content-Length':fs.statSync(file.source).size});return fs.createReadStream(file.source).pipe(r);}
   const file=(delivery?g.finals:g.photos).find(f=>f.id===fmatch[2]);if(!file)return this.json(r,404,{error:'Photo introuvable'});
   if(fmatch[1]==='download'){if(!delivery)return this.json(r,403,{error:'Téléchargement indisponible pendant la sélection.'});return this.asset(r,file.source,true);}
   const preview=path.join(delivery?g.finalDir:path.join(this.root,g.id,'previews'),file.asset);
   if(fmatch[1]==='thumb'&&fs.existsSync(preview))return this.asset(r,await this.thumbFor(preview));
   return this.asset(r,preview);
  }
  return this.json(r,404,{error:'Ressource introuvable'});
 }
 // Vignettes de la grille (≈ 60 Ko au lieu de ≈ 720 Ko pour l'aperçu). Les galeries créées avant les vignettes
 // les obtiennent à la première demande ; une seule fabrication à la fois par fichier.
 // Zip d'un invité, refait seulement si ses choix ont changé ; un seul calcul pour des demandes simultanées.
 async guestZip(g,guest){const picks=[...guest.picks].sort(),files=picks.map(id=>g.finals.find(f=>f.id===id)).filter(Boolean);if(!files.length)throw Error('vide');
  const dir=path.join(g.finalDir,'invites',hash(guestKey(guest.name)+':'+picks.join(',')).slice(0,24)),target=path.join(dir,'Photos-'+fileSafe(guest.name)+'.zip');
  if(fs.existsSync(target))return target;
  const old=guest.zipDir;if(old&&old!==dir&&path.dirname(old)===path.join(g.finalDir,'invites'))fs.rmSync(old,{recursive:true,force:true});
  const seen=new Map(),names=files.map(f=>{const n=path.basename(f.name),k=n.toLowerCase();seen.set(k,(seen.get(k)||0)+1);return seen.get(k)>1?f.id.slice(0,8)+'_'+n:n;});
  this.zipJobs=this.zipJobs||new Map();let job=this.zipJobs.get(target);
  if(!job){job=this.rpc('gallery_assets',{zip:{target,files:files.map((f,i)=>({source:f.source,name:names[i]}))}}).finally(()=>this.zipJobs.delete(target));this.zipJobs.set(target,job);}
  await job;guest.zipDir=dir;this.save();return target;}
 // Au plus GUEST_ZIP_SLOTS zips d'invités envoyés à la fois depuis le PC : les suivants attendent leur tour.
 zipSlot(){this.zipActive=this.zipActive||0;this.zipQueue=this.zipQueue||[];if(this.zipActive<GUEST_ZIP_SLOTS){this.zipActive++;return Promise.resolve();}return new Promise(res=>this.zipQueue.push(res));}
 zipRelease(){const next=this.zipQueue?.shift();if(next)next();else this.zipActive=Math.max(0,(this.zipActive||1)-1);}
 async thumbFor(preview){const thumb=preview.replace(/\.jpg$/i,'-vignette.jpg');if(thumb===preview)return preview;if(fs.existsSync(thumb))return thumb;
  this.thumbJobs=this.thumbJobs||new Map();let job=this.thumbJobs.get(thumb);
  if(!job){job=this.rpc('gallery_assets',{thumbs:[{source:preview,target:thumb}]}).then(()=>thumb,()=>preview).finally(()=>this.thumbJobs.delete(thumb));this.thumbJobs.set(thumb,job);}
  const made=await job;return fs.existsSync(made)?made:preview;}
 close(){this.tunnel?.kill();this.server?.close();}
}
module.exports={Galleries,quote,pricingOf,DEFAULT_PRICING};
