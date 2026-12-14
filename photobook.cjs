'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {safeCrop,pageRatio}=require('./photobook-crop.cjs');
const THEMES=['classic','editorial','nocturne','botanical','scrapbook'];
const themeOf=t=>THEMES.includes(t)?t:'classic';
const FORMATS={A4:[210,297],A3:[297,420]};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,min,max,d)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):d;
const edits=e=>({brightness:clamp(e?.brightness,25,200,100),contrast:clamp(e?.contrast,25,200,100),saturation:clamp(e?.saturation,0,200,100),rotation:[0,90,180,270].includes(e?.rotation)?e.rotation:0,zoom:clamp(e?.zoom,1,4,1),x:clamp(e?.x,0,100,50),y:clamp(e?.y,0,100,50),fit:e?.fit==='contain'?'contain':'cover',grayscale:!!e?.grayscale});
function dimensions(b){const d=FORMATS[b.format]||FORMATS.A4;return b.orientation==='landscape'?[d[1],d[0]]:[...d];}
function coverRatio(b){const [w,h]=dimensions(b);const t=themeOf(b.theme);return t==='editorial'?(w*.58-14)/(h-28):t==='nocturne'?(w-36)/(h-65):t==='botanical'?(w*.71-18)/(h-36):t==='scrapbook'?(w*.61-14)/(h-28):w/h;}
function imageStyle(p){const e=edits(p.edits);const filters=[];if(e.brightness!==100)filters.push(`brightness(${e.brightness}%)`);if(e.contrast!==100)filters.push(`contrast(${e.contrast}%)`);if(e.saturation!==100)filters.push(`saturate(${e.saturation}%)`);if(e.grayscale)filters.push('grayscale(1)');const sideways=e.rotation===90||e.rotation===270;const transforms=[];if(sideways)transforms.push('translate(-50%,-50%)');if(e.rotation!==0)transforms.push(`rotate(${e.rotation}deg)`);if(e.zoom!==1)transforms.push(`scale(${e.zoom})`);return `${sideways?'position:absolute;left:50%;top:50%;width:100cqh;height:100cqw;':'width:100%;height:100%;'}object-fit:${e.fit};object-position:${e.x}% ${e.y}%;${filters.length?'filter:'+filters.join(' ')+';':''}${transforms.length?'transform:'+transforms.join(' ')+';':''}`;}

function themeStyles(theme){
 const common=`:where(.theme:not(.theme-classic)) .page:not(.cover){padding:16mm 16mm 14mm}:where(.theme:not(.theme-classic)) .page:not(.cover) .layout{height:calc(100% - 10mm)}.folio{position:absolute;bottom:7mm;left:16mm;right:16mm;font-size:8pt;letter-spacing:.15em;display:flex;justify-content:space-between;white-space:nowrap;overflow:hidden}.folio span:first-child{max-width:85%;overflow:hidden;text-overflow:ellipsis}:where(.theme:not(.theme-classic)) .cover-title{background:transparent;padding:0;bottom:auto;overflow:hidden}:where(.theme:not(.theme-classic)) .cover-title h1{font-size:32pt;line-height:1.1}:where(.theme:not(.theme-classic)) .cover-title p{font-size:11pt;line-height:1.4}:where(.theme:not(.theme-classic)) .cover>.image{inset:auto}:where(.theme:not(.theme-classic)) footer{font-size:9pt}.layout-triptych{grid-template-columns:repeat(3,minmax(0,1fr))}.layout-feature3{grid-template-columns:2fr 1fr;grid-template-rows:1fr 1fr}.layout-feature3>.image:first-child{grid-row:1/3}`;
 const styles={
 classic:'',
 editorial:`.theme-editorial .page{background:#faf7ef;color:#28271f;font-family:Georgia,serif}.theme-editorial .page:not(.cover):before{content:'';position:absolute;left:16mm;right:16mm;top:10mm;border-top:.35mm solid #8c8064}.theme-editorial .image{background:#eee9df}.theme-editorial .cover>.image{left:42%;right:14mm;top:14mm;bottom:14mm;border:.3mm solid #b1a58b}.theme-editorial .cover-title{left:14mm;right:62%;top:28mm;color:#28271f;border-top:1mm solid #8c8064;padding-top:9mm}.theme-editorial .cover-title h1{font-size:35pt}.theme-editorial .folio{border-top:.2mm solid #b1a58b;padding-top:2mm}`,
 nocturne:`.theme-nocturne .page{background:#191c21;color:#d9c59a;font-family:Arial,sans-serif}.theme-nocturne .image{background:#242930;border:.35mm solid #9c865b}.theme-nocturne .cover>.image{left:18mm;right:18mm;top:14mm;bottom:51mm}.theme-nocturne .cover-title{left:18mm;right:18mm;top:calc(100% - 43mm);height:37mm;color:#ead7ae;border-top:.6mm solid #a68d5a;padding-top:5mm}.theme-nocturne .cover-title h1{font-size:28pt;letter-spacing:.12em;margin-bottom:3mm}.theme-nocturne .folio{color:#bba878}.theme-nocturne .page:not(.cover):before{content:'';position:absolute;left:8mm;top:16mm;bottom:24mm;border-left:.5mm solid #a68d5a}`,
 botanical:`.theme-botanical .page{background:#f1f4ec;color:#29483b;font-family:Georgia,serif}.theme-botanical .image{background:#e4eadf;border:2mm solid #fff}.theme-botanical .page:before,.theme-botanical .page:after{content:'';position:absolute;width:7mm;height:19mm;border:1mm solid #9bac93;border-radius:80% 0 80% 0;pointer-events:none}.theme-botanical .page:before{left:3mm;top:6mm;transform:rotate(-20deg)}.theme-botanical .page:after{right:3mm;bottom:6mm;transform:rotate(20deg)}.theme-botanical .cover>.image{left:29%;right:18mm;top:18mm;bottom:18mm;border:3mm solid white}.theme-botanical .cover-title{left:14mm;right:74%;top:32mm;color:#29483b;border-bottom:.4mm solid #97aa8c;padding-bottom:8mm}.theme-botanical .cover-title h1{font-size:27pt}.theme-botanical .folio{color:#526d57}`,
 scrapbook:`.theme-scrapbook .page{background:#d8c7a8;color:#4b3d2d;font-family:Georgia,serif}.theme-scrapbook .image{background:#ece7dc;border:3mm solid #fffdf7;border-bottom-width:8mm;box-shadow:1mm 1mm 0 #b4a084}.theme-scrapbook .cover>.image{left:14mm;right:39%;top:14mm;bottom:14mm;border:4mm solid #fffdf7;border-bottom-width:12mm}.theme-scrapbook .cover-title{left:66%;right:12mm;top:32mm;color:#4b3d2d;border-top:2mm solid #ad885e;padding-top:7mm}.theme-scrapbook .cover-title h1{font-size:29pt}.theme-scrapbook .folio{font-family:Arial,sans-serif;color:#6f5941}.theme-scrapbook .page:not(.cover):before{content:'';position:absolute;left:16mm;top:8mm;width:24mm;border-top:3mm solid #ac895e}`
 };
 return common+styles[themeOf(theme)];
}

const CAPACITY={single:1,pair:2,stack:2,grid:4,triptych:3,feature3:3,featureRight:3,banner3:3,bannerBottom:3};
function composePages(book,ids){
 const byId=new Map(book.photos.map(p=>[p.id,p]));
 const photos=ids.filter((id,i)=>byId.has(id)&&ids.indexOf(id)===i).map(id=>byId.get(id));
 const [w,h]=dimensions(book),aspect=w/h,patterns={single:[[1,1]],pair:[[.5,1],[.5,1]],stack:[[1,.5],[1,.5]],grid:[[.5,.5],[.5,.5],[.5,.5],[.5,.5]],triptych:[[1/3,1],[1/3,1],[1/3,1]],feature3:[[2/3,1],[1/3,.5],[1/3,.5]],featureRight:[[2/3,1],[1/3,.5],[1/3,.5]],banner3:[[1,.6],[.5,.4],[.5,.4]],bannerBottom:[[1,.6],[.5,.4],[.5,.4]]};
 const pages=[];let offset=0;
 while(offset<photos.length){let best=null;for(const [layout,slots] of Object.entries(patterns)){if(slots.length>photos.length-offset)continue;
 const group=photos.slice(offset,offset+slots.length);let score=0;
 group.forEach((p,i)=>{const rotated=p.edits?.rotation===90||p.edits?.rotation===270;const ratio=rotated?p.height/p.width:p.width/p.height;const cell=aspect*slots[i][0]/slots[i][1];score+=Math.min(ratio/cell,cell/ratio);});
 score=score/group.length+.065*group.length;
 if(pages.at(-1)?.layout===layout)score-=.32;
 score-=pages.slice(-3).filter(p=>p.layout===layout).length*.10;
 score-=pages.filter(p=>p.layout===layout).length*.045;
 if(pages.length%4===0&&layout==='single')score+=.16;
 if(!best||score>best.score)best={layout,score,group};
 }pages.push({id:crypto.randomUUID(),layout:best.layout,photoIds:best.group.map(p=>p.id),caption:''});offset+=best.group.length;}
 if(pages.length>200)throw Error('Composition supérieure à 200 pages. Réduisez la sélection.');return pages;
}
function dynamicStyles(){return `.layout-stack{grid-template-rows:1fr 1fr}.layout-featureRight{grid-template-columns:1fr 2fr;grid-template-rows:1fr 1fr}.layout-featureRight>.image:first-child{grid-column:2;grid-row:1/3}.layout-banner3,.layout-bannerBottom{grid-template-columns:1fr 1fr;grid-template-rows:3fr 2fr}.layout-banner3>.image:first-child{grid-column:1/3}.layout-bannerBottom{grid-template-rows:2fr 3fr}.layout-bannerBottom>.image:first-child{grid-column:1/3;grid-row:2}`;}

function renderHtml(b,{fullResolution=true,imageSource,allowLocalImages=false}={}){
 const [w,h]=dimensions(b),byId=new Map(b.photos.map(p=>[p.id,p])),sourceCache=new Map();
 const img=(id,override)=>{const p=byId.get(id);if(!p)return '<div class="image"></div>';let src=sourceCache.get(id);if(src===undefined){src=p.thumbnail||'';if(fullResolution){if(!fs.existsSync(p.path))throw Error(`Photo introuvable : ${p.name}`);src=imageSource?imageSource(p,b):`data:${path.extname(p.path).toLowerCase()==='.png'?'image/png':'image/jpeg'};base64,${fs.readFileSync(p.path).toString('base64')}`;}if(typeof src!=='string'||(!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(src)&&!(allowLocalImages&&/^img-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(jpg|png)$/.test(src))))throw Error(`Source image invalide : ${p.name}`);sourceCache.set(id,src);}return `<div class="image"><img alt="" src="${src}" style="${imageStyle(override?{...p,edits:override}:p)}"></div>`;};
 const theme=themeOf(b.theme);const cover=b.cover||{};const color=/^#[0-9a-f]{6}$/i.test(cover.color)?cover.color:'#18221f';
 const sheets=[`<section class="page cover" style="${theme==='classic'?'background:'+color:''}">${cover.photoId?img(cover.photoId,cover.edits):''}<div class="cover-title"><h1>${escape(cover.title||b.title)}</h1><p>${escape(cover.subtitle)}</p></div></section>`,...b.pages.map((pg,index)=>`<section class="page" ${pg.background?`style="background:${escape(pg.background)}"`:""}><div class="layout layout-${escape(pg.layout)}">${pg.photoIds.map(id=>img(id,pg.photoEdits?.[id])).join('')}</div>${pg.caption?`<footer>${escape(pg.caption)}</footer>`:''}${theme!=='classic'?`<div class="folio"><span>${escape(cover.title||b.title)}</span><span>${String(index+1).padStart(2,'0')}</span></div>`:''}</section>`)];
 return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${allowLocalImages?"'self' data:":'data:'}; style-src 'unsafe-inline'"><style>@page{size:${w}mm ${h}mm;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:Arial,sans-serif}.page{width:${w}mm;height:${h}mm;padding:12mm;position:relative;overflow:hidden;break-after:page;page-break-after:always;background:white}.page:last-child{break-after:auto;page-break-after:auto}.layout{height:calc(100% - 8mm);display:grid;gap:5mm;grid-template-columns:1fr}.layout-pair{grid-template-columns:1fr 1fr}.layout-grid{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}.image{container-type:size;min-width:0;min-height:0;overflow:hidden;background:#eee;position:relative}.cover>.image{position:absolute;inset:0}.cover-title{position:absolute;left:12mm;right:12mm;bottom:15mm;padding:8mm;background:rgba(0,0,0,.55);color:white;overflow-wrap:anywhere}h1{font-size:26pt;margin:0 0 5mm}p{font-size:14pt;margin:0}footer{font-size:10pt;text-align:center;padding-top:3mm;overflow:hidden;white-space:nowrap}${themeStyles(theme)}${dynamicStyles()}</style></head><body class="theme theme-${theme}">${sheets.join('')}</body></html>`;
}
class Photobooks{
 constructor(dataDir,options={}){this.dir=dataDir;this.imageInfo=options.imageInfo;this.detectFaces=options.detectFaces;this.exportPdf=options.exportPdf;this.imageSource=options.imageSource;this.deferRender=options.deferRender===true;this.queue=Promise.resolve();fs.mkdirSync(this.dir,{recursive:true});}
 file(id){if(!/^[a-f0-9-]{36}$/.test(id||''))throw Error('Identifiant de livre invalide.');return path.join(this.dir,id+'.json');}
 read(id){const b=JSON.parse(fs.readFileSync(this.file(id),'utf8'));if(b.id!==id||b.schema!==1)throw Error('Livre incompatible.');return b;}
 write(b){const target=this.file(b.id),temp=target+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,JSON.stringify(b,null,2),'utf8');const fd=fs.openSync(temp,'r+');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(temp,target);return b;}
 action(method,p={}){const run=this.queue.then(()=>this.perform(method,p));this.queue=run.catch(()=>{});return run;}
 async perform(method,p){
  if(method==='list')return fs.readdirSync(this.dir).filter(f=>f.endsWith('.json')).flatMap(f=>{try{const b=this.read(f.slice(0,-5));return [{id:b.id,title:b.title,theme:themeOf(b.theme),updatedAt:b.updatedAt,photoCount:b.photos.length,pageCount:b.pages.length,revision:b.revision}];}catch{return [];}}).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  if(method==='create'){const now=new Date().toISOString();return this.write({schema:1,id:crypto.randomUUID(),title:String(p.title||'Mon livre photo').slice(0,200),format:'A4',orientation:'portrait',theme:themeOf(p.theme),revision:1,createdAt:now,updatedAt:now,photos:[],pages:[],cover:{title:String(p.title||'Mon livre photo').slice(0,200),subtitle:'',color:'#18221f',photoId:null}});}
  if(method==='get')return this.read(p.id);
  if(method==='compose'){const b=this.read(p.id);if(p.expectedRevision!==b.revision)throw Error('Le livre a changé. Rechargez-le.');if(!Array.isArray(p.photoIds)||!p.photoIds.length)throw Error('Sélectionnez des photos.');await this.analyseFaces(b);b.pages=composePages(b,p.photoIds);this.cropPages(b);if(!b.cover.photoId)b.cover.photoId=b.pages[0]?.photoIds[0]||null;return this.touch(b);}
  if(method==='protect-faces'){const b=this.read(p.id);if(p.expectedRevision!==b.revision)throw Error('Le livre a changé.');await this.analyseFaces(b);this.cropPages(b,p.pageId);return this.touch(b);}
  if(method==='apply-edits'){
   const b=this.read(p.id);if(p.expectedRevision!==b.revision)throw Error('Le livre a changé. Rechargez-le.');if(!['tone','fit','all'].includes(p.kind))throw Error('Réglage global inconnu.');const source=edits(p.edits);
   if(p.kind==='fit'&&source.fit==='cover')await this.analyseFaces(b);
   const tone={brightness:source.brightness,contrast:source.contrast,saturation:source.saturation,grayscale:source.grayscale};
   const apply=(photo,current,target)=>{const prior=edits(current||photo.edits);if(p.kind==='tone')return edits({...prior,...tone});if(p.kind==='all')return edits(source);if(source.fit==='contain')return edits({...prior,fit:'contain',zoom:1});return edits(safeCrop({...photo,edits:prior},target));};
   for(const pg of b.pages){pg.photoEdits||={};pg.photoIds.forEach((id,i)=>{const photo=b.photos.find(x=>x.id===id);if(photo)pg.photoEdits[id]=apply(photo,pg.photoEdits[id],pageRatio(b,pg.layout,i));});}
   if(b.cover.photoId){const photo=b.photos.find(x=>x.id===b.cover.photoId);if(photo){const coverTarget=coverRatio(b);b.cover.edits=apply(photo,b.cover.edits,coverTarget);}}
   if(p.kind==='tone'||p.kind==='all')b.photos=b.photos.map(photo=>({...photo,edits:p.kind==='all'?source:edits({...photo.edits,...tone})}));
   return this.touch(b);
  }
  if(method==='preview')return {html:renderHtml(this.read(p.id),{fullResolution:false})};
  if(method==='duplicate'){const b=this.read(p.id),now=new Date().toISOString();b.id=crypto.randomUUID();b.title=String(p.title||b.title+' - copie').slice(0,200);b.theme=themeOf(p.theme===undefined?b.theme:p.theme);b.revision=1;b.createdAt=now;b.updatedAt=now;return this.write(b);}
  if(method==='save'){
   const incoming=p.book,b=this.read(incoming?.id);if(p.expectedRevision!==undefined&&b.revision!==p.expectedRevision)throw Error('Ce livre a changé. Rechargez-le avant de sauvegarder.');
   b.theme=themeOf(incoming.theme===undefined?b.theme:incoming.theme);b.title=String(incoming.title||'Mon livre photo').slice(0,200);b.format=FORMATS[incoming.format]?incoming.format:'A4';b.orientation=incoming.orientation==='landscape'?'landscape':'portrait';
   const incomingPhotos=new Map((incoming.photos||[]).map(x=>[x.id,x]));const photoOrder=new Map((incoming.photos||[]).map((x,i)=>[x.id,i]));b.photos=b.photos.map(x=>({...x,edits:edits(incomingPhotos.get(x.id)?.edits||x.edits)})).sort((a,b)=>(photoOrder.get(a.id)??10000)-(photoOrder.get(b.id)??10000));const ids=new Set(b.photos.map(x=>x.id));
   const c=incoming.cover||{};b.cover={title:String(c.title||b.title).slice(0,200),subtitle:String(c.subtitle||'').slice(0,400),color:/^#[0-9a-f]{6}$/i.test(c.color)?c.color:'#18221f',photoId:ids.has(c.photoId)?c.photoId:null,...(c.edits?{edits:edits(c.edits)}:{})};
   if(!Array.isArray(incoming.pages)||incoming.pages.length>200)throw Error('Le livre accepte au maximum 200 pages.');
   b.pages=incoming.pages.map(pg=>{const layout=Object.hasOwn(CAPACITY,pg.layout)?pg.layout:'single',max=CAPACITY[layout];return {id:String(pg.id||crypto.randomUUID()).slice(0,80),layout,photoIds:(Array.isArray(pg.photoIds)?pg.photoIds:[]).slice(0,max).map(id=>ids.has(id)?id:''),photoEdits:Object.fromEntries(Object.entries(pg.photoEdits||{}).filter(([id])=>ids.has(id)).map(([id,e])=>[id,edits(e)])),background:/^#[0-9a-f]{6}$/i.test(pg.background)?pg.background:null,caption:String(pg.caption||'').slice(0,300)};});return this.touch(b);
  }
  if(method==='import'){
   const b=this.read(p.id);if(!Array.isArray(p.paths)||p.paths.length>500)throw Error('Lot trop grand (500 à la fois, 1000 par livre).');
   if(!this.imageInfo)throw Error('Lecture des images indisponible.');const existing=new Set(b.photos.map(x=>path.resolve(x.path).toLowerCase()));
   const additions=[];for(const filename of p.paths){if(typeof filename!=='string'||!path.isAbsolute(filename)||!['.jpg','.jpeg','.png'].includes(path.extname(filename).toLowerCase()))throw Error('Sélectionnez des fichiers JPEG ou PNG.');const absolute=path.resolve(filename);if(existing.has(absolute.toLowerCase()))continue;if(b.photos.length+additions.length>=1000)throw Error('Le livre accepte au maximum 1000 photos. Les doublons existants sont ignorés.');const st=fs.statSync(absolute);if(!st.isFile()||st.size>100*1024*1024)throw Error('Image invalide ou supérieure à 100 Mo.');const info=await this.imageInfo(absolute);if(!info?.width||!info?.height||!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(info.thumbnail||''))throw Error('Image illisible.');additions.push({id:crypto.randomUUID(),path:absolute,name:path.basename(absolute),width:info.width,height:info.height,thumbnail:info.thumbnail,edits:edits({})});existing.add(absolute.toLowerCase());}b.photos.push(...additions);return this.touch(b);
  }
  if(method==='export'){const b=this.read(p.id);if(!b.pages.length)throw Error('Ajoutez au moins une page.');if(b.pages.some(pg=>pg.photoIds.length!==CAPACITY[pg.layout]||pg.photoIds.some(id=>!id)))throw Error('Complétez les emplacements vides avant export, ou choisissez une disposition adaptée.');if(!this.exportPdf)throw Error('Export PDF indisponible.');return this.exportPdf(b,this.deferRender?null:renderHtml(b,{imageSource:this.imageSource}),dimensions(b));}
  throw Error('Action livre photo inconnue.');
 }
 async analyseFaces(b){
  const pending=b.photos.filter(p=>!Array.isArray(p.faces));if(!pending.length)return;
  if(!this.detectFaces){b.faceWarning='Détecteur indisponible : images entières conservées';return;}
  try{const results=await this.detectFaces(pending);for(const p of pending){const r=results.find(r=>r.id===p.id);if(!r||!Array.isArray(r.faces))throw Error('Analyse incomplète');p.faces=r.faces;}b.faceWarning='';}catch(e){b.faceWarning=String(e.message||e);}
 }
 cropPages(b,pageId){if(!pageId&&b.cover?.photoId){const cover=b.photos.find(p=>p.id===b.cover.photoId);if(cover)b.cover.edits=edits(safeCrop(cover,coverRatio(b)));}for(const pg of b.pages){if(pageId&&pg.id!==pageId)continue;pg.photoEdits={};for(let i=0;i<pg.photoIds.length;i++){const p=b.photos.find(p=>p.id===pg.photoIds[i]);if(p)pg.photoEdits[p.id]=safeCrop(p,pageRatio(b,pg.layout,i));}}}
 touch(b){b.revision++;b.updatedAt=new Date().toISOString();return this.write(b);}
}
module.exports={Photobooks,renderHtml,dimensions,edits,imageStyle,THEMES,themeStyles,composePages,CAPACITY};
