const {app,BrowserWindow,ipcMain,dialog,shell,session,clipboard,nativeImage}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const readline=require('node:readline');
let galleries,photobooks,online,updater,lastPhotobookExport='';
let win,engine,seq=0,lastExport=''; const pending=new Map();
const root=__dirname;
function rpc(method,params={}){
 return new Promise((resolve,reject)=>{
  if(!engine||engine.exitCode!==null)return reject(new Error('Le moteur local est arrêté. Relancez Profoto.'));
  const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Le moteur met trop de temps à répondre.'));},120000);
  pending.set(id,{resolve,reject,timer});engine.stdin.write(JSON.stringify({id,method,params})+'\n');
 });
}
function startEngine(){
 const compactEngine=path.join(root,'runtime','awema-engine-compact.exe');
 const protectionEngine=path.join(root,'runtime','awema-engine-protection.exe');
 const responsiveEngine=path.join(root,'runtime','awema-engine-responsive.exe');
 const workflowEngine=path.join(root,'runtime','awema-engine-workflow.exe');
 const brandsEngine=path.join(root,'runtime','awema-engine-brands.exe');
 const negativeEngine=path.join(root,'runtime','awema-engine-negative.exe');
 const profotoEngine=path.join(root,'runtime','profoto-engine.exe');
 const packaged=fs.existsSync(profotoEngine)?profotoEngine:fs.existsSync(workflowEngine)?workflowEngine:fs.existsSync(brandsEngine)?brandsEngine:fs.existsSync(negativeEngine)?negativeEngine:fs.existsSync(responsiveEngine)?responsiveEngine:fs.existsSync(protectionEngine)?protectionEngine:fs.existsSync(compactEngine)?compactEngine:path.join(root,'runtime','awema-engine.exe');
 const python=path.resolve(root,'../../work/venv/Scripts/python.exe');
 const data=path.join(app.getPath('userData'),'atelier');
 const env={...process.env,PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',SIGNE_ROOT:root};
 engine=fs.existsSync(packaged)?spawn(packaged,['--data',data],{windowsHide:true,cwd:root,env}):spawn(python,['-u',path.join(root,'engine','main.py'),'--data',data],{windowsHide:true,cwd:root,env});
 fs.mkdirSync(data,{recursive:true});const log=fs.createWriteStream(path.join(data,'engine.log'),{flags:'a'});
 engine.stderr.pipe(log);
 readline.createInterface({input:engine.stdout}).on('line',line=>{try{const msg=JSON.parse(line);const p=pending.get(msg.id);if(p){clearTimeout(p.timer);pending.delete(msg.id);msg.error?p.reject(new Error(msg.error)):p.resolve(msg.result);}}catch{log.write(line+'\n');}});
 const fail=err=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error(err));}pending.clear();};
 engine.on('error',e=>fail(e.message));engine.on('exit',()=>fail('Le moteur local s’est arrêté. Relancez Profoto.'));
}
const methods=new Set(['state','import','settings','photo','remove','clear','export','cancel','identify','registry_export','registry_import','apply_review','brands_list','brands_prepare','brands_create','brands_use','brands_edit','brands_update','brands_delete','retouch_state','retouch_thumbs','retouch_import','retouch_set','retouch_reset','retouch_preview','retouch_auto','retouch_autoIntensity','retouch_harmonize','retouch_export','retouch_preset_save','retouch_preset_delete','retouch_preset_apply','retouch_cancel','retouch_remove','retouch_clear']);
app.setName('Profoto');app.setAppUserModelId('Awema.Profoto');
if(!app.requestSingleInstanceLock())app.quit();else{
app.on('second-instance',async(_event,argv)=>{if(win){win.show();win.focus();if(argv.includes('--brand-abidjan-media')){await rpc('settings',{preset:'abidjan-media'});win.reload();}}});
app.whenReady().then(async()=>{
 startEngine();

 const {Photobooks,renderHtml}=require('./photobook.cjs');
 photobooks=new Photobooks(path.join(app.getPath('userData'),'photobooks'),{
  deferRender:true,
  detectFaces:photos=>new Promise((resolve,reject)=>{const packagedFaces=path.join(root,'runtime','faces','profoto-faces.exe');const python=path.resolve(root,'../../work/venv/Scripts/python.exe');if(!fs.existsSync(packagedFaces)&&!fs.existsSync(python))return reject(Error('Analyse des visages indisponible : moteur local absent. Réinstallez le dossier Profoto complet.'));const child=spawn(fs.existsSync(packagedFaces)?packagedFaces:python,fs.existsSync(packagedFaces)?[]:['-u',path.join(root,'engine/photobook_faces.py')],{windowsHide:true,cwd:root,env:{...process.env,PYTHONUTF8:'1',SIGNE_ROOT:root}});let output='',error='';const timer=setTimeout(()=>{child.kill();reject(Error('Analyse des visages trop longue.'));},120000);child.stdout.on('data',d=>{output+=d;if(output.length>10000000){child.kill();reject(Error('Réponse trop volumineuse'));}});child.stderr.on('data',d=>error=String(d).slice(-1000));child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('close',code=>{clearTimeout(timer);try{const result=JSON.parse(output);if(code||result.error)throw Error(result.error||error||'Analyse impossible');resolve(result.photos);}catch(e){reject(e);}});child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(photos.map(p=>({id:p.id,thumbnail:p.thumbnail}))));}),
  imageInfo:async filename=>{let image=nativeImage.createFromPath(filename);if(image.isEmpty())throw Error('Image illisible.');const dimensions=image.getSize();if(Math.max(dimensions.width,dimensions.height)>1400)image=image.resize(dimensions.width>=dimensions.height?{width:1400,quality:'best'}:{height:1400,quality:'best'});return {...dimensions,thumbnail:'data:image/jpeg;base64,'+image.toJPEG(88).toString('base64')};},
  exportPdf:async(book,html,dimensions)=>{
   const safeTitle=book.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)||'Livre-photo';
   const selected=await dialog.showSaveDialog(win,{title:'Exporter le livre photo',defaultPath:path.join(app.getPath('documents'),safeTitle+'.pdf'),filters:[{name:'Livre photo PDF',extensions:['pdf']}]});
   if(selected.canceled||!selected.filePath)return {canceled:true};
   const destination=/\.pdf$/i.test(selected.filePath)?selected.filePath:selected.filePath+'.pdf';
   const tempDir=fs.mkdtempSync(path.join(fs.realpathSync.native(app.getPath('temp')),'signe-album-'));let printWindow;
   try{
    const imageFiles=[];const maxDimension=Math.ceil(Math.max(...dimensions)/25.4*300);html=renderHtml(book,{allowLocalImages:true,imageSource:p=>{let im=nativeImage.createFromPath(p.path);if(im.isEmpty())throw Error('Photo illisible : '+p.name);const size=im.getSize();if(Math.max(size.width,size.height)>maxDimension)im=im.resize(size.width>=size.height?{width:maxDimension,quality:'best'}:{height:maxDimension,quality:'best'});const png=path.extname(p.path).toLowerCase()==='.png';const name='img-'+p.id+(png?'.png':'.jpg');const filename=path.join(tempDir,name);fs.writeFileSync(filename,png?im.toPNG():im.toJPEG(95));imageFiles.push(filename);return name;}});const htmlFile=path.join(tempDir,'book.html');fs.writeFileSync(htmlFile,html,'utf8');const allowedPrintUrls=new Set([htmlFile,...imageFiles].map(f=>require('node:url').pathToFileURL(f).href));
    const printSession=session.fromPartition('photobook-print-'+Date.now());printSession.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));printSession.webRequest.onBeforeRequest((details,cb)=>cb({cancel:!allowedPrintUrls.has(details.url)}));
    printWindow=new BrowserWindow({show:false,webPreferences:{session:printSession,contextIsolation:true,nodeIntegration:false,sandbox:true}});
    printWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));printWindow.webContents.on('will-navigate',e=>e.preventDefault());
    await printWindow.loadFile(htmlFile);
    const imagesReady=await printWindow.webContents.executeJavaScript('Array.from(document.images).flatMap((i,n)=>i.complete&&i.naturalWidth>0?[]:[n])');
    if(imagesReady.length){const order=[...(book.cover?.photoId?[book.cover.photoId]:[]),...book.pages.flatMap(p=>p.photoIds)];throw Error('Export PDF : le moteur ne peut pas décoder '+imagesReady.map(i=>book.photos.find(p=>p.id===order[i])?.name||('image '+i)).join(', ')+'. Les originaux restent inchangés.');}
    const bytes=await printWindow.webContents.printToPDF({printBackground:true,preferCSSPageSize:true,pageSize:{width:dimensions[0]/25.4,height:dimensions[1]/25.4},margins:{top:0,bottom:0,left:0,right:0},generateTaggedPDF:true});
    if(bytes.length<100||bytes.subarray(0,4).toString()!=='%PDF')throw Error('Le PDF produit est invalide.');
    fs.writeFileSync(destination,bytes);lastPhotobookExport=destination;return {path:destination,pages:book.pages.length+1,bytes:bytes.length};
   }finally{if(printWindow&&!printWindow.isDestroyed())printWindow.destroy();fs.rmSync(tempDir,{recursive:true,force:true});}
  }
 });
 const {Galleries}=require('./galleries.cjs');
 galleries=await new Galleries(path.join(app.getPath('userData'),'galeries'),rpc,async(filename,size)=>{let image=nativeImage.createFromPath(filename);if(image.isEmpty())throw Error('Aperçu indisponible');const dimensions=image.getSize();if(Math.max(dimensions.width,dimensions.height)>size)image=image.resize(dimensions.width>=dimensions.height?{width:size,quality:'good'}:{height:size,quality:'good'});return 'data:image/jpeg;base64,'+image.toJPEG(80).toString('base64');}).start();
 // Profoto Online (version payante) : jeton rangé dans le profil (online.json), jamais exposé à l'interface.
 {const {safeStorage}=require('electron');galleries.vault={available:()=>safeStorage.isEncryptionAvailable(),seal:c=>safeStorage.encryptString(String(c)).toString('base64'),open:v=>safeStorage.decryptString(Buffer.from(v,'base64'))};}
 {const {OnlineService}=require('./online/desktop-service.cjs');online=new OnlineService({galleries,file:path.join(app.getPath('userData'),'online.json'),defaultUrl:process.env.PROFOTO_ONLINE_URL||'https://profoto.awema.cloud'});}
 {const {Updater}=require('./updater.cjs');updater=new Updater({root,dir:path.join(app.getPath('userData'),'mises-a-jour'),baseUrl:()=>online.status().baseUrl});}
 const knownLinks=()=>[...galleries.items.flatMap(g=>{const x=galleries.summary(g);return [x.selectionUrl,x.deliveryUrl].filter(Boolean);}),...online.links()];
 if(process.argv.includes('--brand-abidjan-media'))await rpc('settings',{preset:'abidjan-media'});
 if(process.argv.includes('--apply-negative-review'))await rpc('apply_review',{path:path.join(root,'validation-12-acceptee.json')});
 session.defaultSession.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));
 session.defaultSession.webRequest.onBeforeRequest((details,cb)=>cb({cancel:!details.url.startsWith('file:')&&!details.url.startsWith('devtools:')}));
 // Fond de la fenêtre : celui du dernier mode affiché, retenu d'un lancement à l'autre, pour ne pas montrer du sombre avant une page claire.
 const fichierTheme=path.join(app.getPath('userData'),'theme.txt'),fondFenetre=c=>c?'#f3f1ec':'#111214';let themeClair=false;try{themeClair=fs.readFileSync(fichierTheme,'utf8')==='clair';}catch{}
 win=new BrowserWindow({width:1480,height:940,minWidth:1060,minHeight:720,backgroundColor:fondFenetre(themeClair),title:'Profoto — AwemA',autoHideMenuBar:true,icon:path.join(root,'public','profoto-icon.png'),webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 const valid=e=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw new Error('Source inconnue.');};
 ipcMain.handle('theme',(e,c)=>{valid(e);c=c===true;if(c===themeClair)return;themeClair=c;win.setBackgroundColor(fondFenetre(c));try{fs.writeFileSync(fichierTheme,c?'clair':'sombre');}catch{}});
 // Animation d'ouverture : plein écran le temps de l'animation, pour masquer la barre de titre. Rendu dès qu'elle finit, ou si la page se recharge entre-temps.
 // Pas sur macOS, où le passage en plein écran dure presque autant que l'animation.
 let immersion=false;const quitterImmersion=()=>{if(immersion&&!win.isDestroyed()){immersion=false;win.setFullScreen(false);}};
 ipcMain.handle('intro-immersion',(e,active)=>{valid(e);if(!active)quitterImmersion();else if(process.platform!=='darwin'&&!win.isFullScreen()){immersion=true;win.setFullScreen(true);}});
 win.webContents.on('did-start-navigation',d=>{if(d.isMainFrame&&!d.isSameDocument)quitterImmersion();});win.webContents.on('render-process-gone',quitterImmersion);
 ipcMain.handle('install-update',e=>{valid(e);const target=updater.launchInstall();setTimeout(()=>app.quit(),300);return target;});
 ipcMain.handle('engine',async(e,method,params)=>{valid(e);if(typeof method!=='string')throw Error('Action invalide.');if(method==='photobook:open-export')return lastPhotobookExport?shell.openPath(lastPhotobookExport):'';if(method==='retouch_open_output'){const s=await rpc('retouch_state',{});const out=s.job&&s.job.output;return out&&fs.existsSync(out)?shell.openPath(out):'';}if(method.startsWith('photobook:'))return photobooks.action(method.slice(10),params);if(method.startsWith('gallery:'))return galleries.action(method.slice(8),params);if(method.startsWith('online:'))return online.action(method.slice(7),params);if(method.startsWith('update:'))return updater.action(method.slice(7),params);if(!methods.has(method))throw new Error('Action inconnue.');const r=await rpc(method,params);if(method==='state'&&r.job?.output)lastExport=r.job.output;return r;});
 const choose=async(e,properties,filters)=>{valid(e);const r=await dialog.showOpenDialog(win,{properties,filters});return r.canceled?[]:r.filePaths;};
 ipcMain.handle('choose-photos',e=>choose(e,['openFile','multiSelections'],[{name:'Photos',extensions:['jpg','jpeg','png']}]));
 ipcMain.handle('choose-brand-logo',e=>choose(e,['openFile'],[{name:'Logo de marque',extensions:['png','jpg','jpeg','webp']}]));
 ipcMain.handle('choose-logo',e=>choose(e,['openFile'],[{name:'Logo transparent',extensions:['png']}]));
 ipcMain.handle('choose-folder',e=>choose(e,['openDirectory'],[]));
 ipcMain.handle('choose-identify',e=>choose(e,['openFile'],[{name:'Photo à identifier',extensions:['jpg','jpeg','png']}]));
 ipcMain.handle('open-export',e=>{valid(e);return lastExport?shell.openPath(lastExport):'';});
 ipcMain.handle('open-gallery-folder',(e,id,index=0)=>{valid(e);const g=galleries.items.find(g=>g.id===id);const folder=g?.selectionFolders?.[index];if(!folder||!fs.existsSync(folder))throw Error('Le dossier de sélection est indisponible.');return shell.openPath(folder);});
 ipcMain.handle('copy-gallery-link',(e,url)=>{valid(e);const links=knownLinks();if(!links.includes(url))throw Error('Lien inconnu.');clipboard.writeText(url);return clipboard.readText()===url;});
 // Client message: only texts carrying one of our gallery links, sent to the clipboard, WhatsApp or the mail client.
ipcMain.handle('share-client-message',async(e,channel,subject,text)=>{valid(e);text=String(text||'');subject=String(subject||'').slice(0,200);if(text.length>4000)throw Error('Message trop long.');const links=knownLinks();if(!links.some(l=>text.includes(l)))throw Error('Le message ne contient pas de lien de galerie connu.');
 if(channel==='copy'){clipboard.writeText(text);return clipboard.readText()===text;}
 if(channel==='whatsapp'){try{await shell.openExternal('whatsapp://send?text='+encodeURIComponent(text));}catch{await shell.openExternal('https://wa.me/?text='+encodeURIComponent(text));}return true;}
 if(channel==='email'){await shell.openExternal('mailto:?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(text));return true;}
 throw Error('Canal inconnu.');});
ipcMain.handle('open-online-account',(e,page='compte')=>{valid(e);const {baseUrl}=online.status();if(!['compte','inscription','tarifs'].includes(page))throw Error('Page inconnue.');if(!/^https?:\/\//.test(baseUrl))throw Error('Indiquez d’abord l’adresse du serveur Profoto Online.');return shell.openExternal(baseUrl+'/'+page);});
ipcMain.handle('open-gallery',(e,url)=>{valid(e);const links=knownLinks();if(!links.includes(url))throw Error('Lien inconnu.');return shell.openExternal(url);});
 win.loadFile(path.join(root,process.argv.includes('--ux-lab')?'dist-lab':'dist','index.html'),{query:{...(process.argv.includes('--ux-lab')?{lab:'1',mode:process.argv.includes('--ux-guided')?'guided':''}:{}),...(process.argv.find(a=>/^--book-id=[a-f0-9-]{36}$/.test(a))?{book:process.argv.find(a=>a.startsWith('--book-id=')).slice(10)}:{})},hash:process.argv.includes('--photobooks')?'photobooks':process.argv.includes('--galleries')?'galleries':process.argv.includes('--atelier')?'atelier':'home'});
 win.on('close',e=>{if(!engine)return; /* jobs persist and can be resumed after restart */});
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{galleries?.close();if(engine){engine.kill();engine=null;}});
}
