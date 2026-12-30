import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AlertCircle,Bookmark,Check,ClipboardPaste,Columns2,Copy,Crop,Download,Eye,FolderOpen,ImagePlus,Layers,Loader2,Lock,RotateCcw,ScanFace,SlidersHorizontal,Sparkles,SquareSplitHorizontal,Trash2,Wand2,X} from 'lucide-react';
import {Navigation,Navigate} from './Navigation';
import './retouch.css';

/* Retouche : individuelle (curseurs), par lot (copier-coller, préréglages) et intelligente (auto, harmonisation, portraits).
   Les réglages sont des « recettes » : l'original n'est jamais modifié. */
type Crop={x:number;y:number;w:number;h:number};
type ZoneName='face'|'skin'|'rest';type ZoneKey='exposure'|'contrast'|'highlights'|'shadows'|'temperature'|'tint'|'saturation'|'clarity'|'smooth';
type Zones=Partial<Record<ZoneName,Partial<Record<ZoneKey,number>>>>;
export type Recipe={exposure:number;contrast:number;highlights:number;shadows:number;whites:number;blacks:number;curveShadows:number;curveMidtones:number;curveHighlights:number;temperature:number;tint:number;vibrance:number;saturation:number;clarity:number;sharpness:number;noise:number;faceLight:number;skinSmooth:number;angle:number;crop:Crop|null;ratio:string;zones?:Zones};
type Photo={id:string;name:string;path:string;width:number;height:number;recipe:Recipe;version:number;edited:boolean;autoIntensity?:number|null;autoBase?:Record<string,number>|null};
type Preset={id:string;name:string;groups:string[];recipe:Recipe};
type Job={kind:string;status:string;done:number;total:number;errors:string[];output?:string};
type State={revision:number;changed:boolean;photos:Photo[];presets:Preset[];job:Job;neutral:Recipe;features?:{zones:boolean;pro?:boolean}};
type Group='light'|'color'|'detail'|'portrait'|'crop'|'zones';
type Slider={key:keyof Recipe;label:string;min:number;max:number;step?:number;unit?:string};

const api=window.studio;
const call=(method:string,params:object={})=>api.request('retouch_'+method,params);
const CLE_COTE='profoto.retouche.cote';
const SECTIONS:{group:Group;title:string;sliders:Slider[]}[]=[
 {group:'light',title:'Lumière',sliders:[{key:'exposure',label:'Exposition',min:-3,max:3,step:.05,unit:' IL'},{key:'contrast',label:'Contraste',min:-100,max:100},{key:'highlights',label:'Hautes lumières',min:-100,max:100},{key:'shadows',label:'Ombres',min:-100,max:100},{key:'whites',label:'Blancs',min:-100,max:100},{key:'blacks',label:'Noirs',min:-100,max:100},{key:'curveShadows',label:'Courbe — ombres',min:-100,max:100},{key:'curveMidtones',label:'Courbe — tons moyens',min:-100,max:100},{key:'curveHighlights',label:'Courbe — hautes lumières',min:-100,max:100}]},
 {group:'color',title:'Couleur',sliders:[{key:'temperature',label:'Température',min:-100,max:100},{key:'tint',label:'Teinte',min:-100,max:100},{key:'vibrance',label:'Vibrance',min:-100,max:100},{key:'saturation',label:'Saturation',min:-100,max:100}]},
 {group:'portrait',title:'Portrait',sliders:[{key:'faceLight',label:'Éclairer les visages',min:0,max:100},{key:'skinSmooth',label:'Lisser la peau',min:0,max:100}]},
 {group:'detail',title:'Détails',sliders:[{key:'clarity',label:'Clarté',min:-100,max:100},{key:'sharpness',label:'Netteté',min:0,max:100},{key:'noise',label:'Réduction du bruit',min:0,max:100}]},
];
// Fonctions de Profoto Pro (abonnement) : sans engine/retouch_pro.py, elles restent visibles avec un cadenas.
const PRO_TITLE='Profoto Pro (abonnement) : non inclus dans la version gratuite';
const PRO_GROUPS:Group[]=['portrait','zones'];
const GROUP_LABELS:Record<Group,string>={light:'Lumière',color:'Couleur',portrait:'Portrait',detail:'Détails',zones:'Zones',crop:'Cadrage'};
// Réglages par zone (offre payante) : la découpe sépare le visage, toute la peau et le reste de la photo.
const ZONES:[ZoneName,string,string][]=[['face','Visage','Peau du visage seulement'],['skin','Peau','Visage, cou, bras et mains'],['rest','Reste','Tout sauf la peau : fond, vêtements, cheveux']];
const ZONE_SLIDERS:{key:ZoneKey;label:string;min:number;max:number;step?:number;unit?:string}[]=[{key:'exposure',label:'Exposition',min:-2,max:2,step:.05,unit:' IL'},{key:'contrast',label:'Contraste',min:-100,max:100},{key:'highlights',label:'Hautes lumières',min:-100,max:100},{key:'shadows',label:'Ombres',min:-100,max:100},{key:'temperature',label:'Température',min:-100,max:100},{key:'tint',label:'Teinte',min:-100,max:100},{key:'saturation',label:'Saturation',min:-100,max:100},{key:'clarity',label:'Clarté',min:-100,max:100},{key:'smooth',label:'Lisser',min:0,max:100}];
/** Zones sans valeurs nulles, comme le moteur les enregistre (sinon l'écho de l'enregistrement ne serait pas reconnu). */
const cleanZones=(z?:Zones):Zones|undefined=>{if(!z)return undefined;const out:Zones={};for(const [name,values] of Object.entries(z) as [ZoneName,Partial<Record<ZoneKey,number>>][]){const kept=Object.fromEntries(Object.entries(values||{}).filter(([,v])=>v));if(Object.keys(kept).length)out[name]=kept;}return Object.keys(out).length?out:undefined;};
const normal=(r:Recipe):Recipe=>{const {zones,...rest}=r;const base={...rest,curveShadows:rest.curveShadows??0,curveMidtones:rest.curveMidtones??0,curveHighlights:rest.curveHighlights??0};const z=cleanZones(zones);return z?{...base,zones:z}:base as Recipe;};
/** JSON à clés triées : deux recettes égales donnent le même texte quel que soit l'ordre des clés. */
const canon=(v:unknown):string=>v&&typeof v==='object'&&!Array.isArray(v)?'{'+Object.keys(v as object).sort().map(k=>JSON.stringify(k)+':'+canon((v as any)[k])).join(',')+'}':JSON.stringify(v);
const RATIOS:[string,string,number|null][]=[['original','Original',null],['free','Libre',null],['1:1','Carré',1],['4:5','4:5',4/5],['3:2','3:2',3/2],['2:3','2:3',2/3],['16:9','16:9',16/9],['9:16','9:16',9/16]];
const clean=(e:unknown)=>String(e).replace(/^Error: /,'');
const format=(s:Slider,v:number)=>s.key==='exposure'?(v>0?'+':'')+v.toFixed(2)+s.unit:(v>0&&s.min<0?'+':'')+Math.round(v);

// Aperçu graphique de la courbe de tons : même interpolation monotone que le moteur
// (engine/retouch.py, tone_curve_lut), pour que le dessin soit exactement le rendu.
const curvePoints=(r:Recipe):[number,number][]=>{
 const xs=[0,.25,.5,.75,1],off=[r.curveShadows,r.curveMidtones,r.curveHighlights].map(v=>Math.max(-100,Math.min(100,v||0))/100*.12);
 const ys=[0,.25+off[0],.5+off[1],.75+off[2],1],h=xs.slice(1).map((x,i)=>x-xs[i]),delta=h.map((v,i)=>(ys[i+1]-ys[i])/v);
 const slopes=[delta[0],0,0,0,delta[3]];
 for(let i=1;i<4;i++){if(delta[i-1]*delta[i]<=0)slopes[i]=0;else{const w1=2*h[i]+h[i-1],w2=h[i]+2*h[i-1];slopes[i]=(w1+w2)/(w1/delta[i-1]+w2/delta[i]);}}
 const pts:[number,number][]=[];
 for(let n=0;n<=64;n++){const x=n/64,seg=Math.min(3,Math.floor(x*4)),t=(x-xs[seg])/h[seg],t2=t*t,t3=t2*t;
  const y=(2*t3-3*t2+1)*ys[seg]+(t3-2*t2+t)*h[seg]*slopes[seg]+(-2*t3+3*t2)*ys[seg+1]+(t3-t2)*h[seg]*slopes[seg+1];
  pts.push([x,Math.max(0,Math.min(1,y))]);}
 return pts;
};
function ToneCurveGraph({recipe}:{recipe:Recipe}){
 const pts=curvePoints(recipe),line=pts.map(([x,y])=>`${(x*100).toFixed(1)},${((1-y)*100).toFixed(1)}`).join(' ');
 const anchors:[number,number][]=[[.25,.25+Math.max(-100,Math.min(100,recipe.curveShadows||0))/100*.12],[.5,.5+Math.max(-100,Math.min(100,recipe.curveMidtones||0))/100*.12],[.75,.75+Math.max(-100,Math.min(100,recipe.curveHighlights||0))/100*.12]];
 const label=`Courbe de tons : ombres ${Math.round(recipe.curveShadows||0)}, tons moyens ${Math.round(recipe.curveMidtones||0)}, hautes lumières ${Math.round(recipe.curveHighlights||0)}`;
 return <svg viewBox="0 0 100 100" role="img" aria-label={label} style={{display:'block',width:'100%',height:110,margin:'2px 0 8px',background:'var(--bg)',border:'1px solid var(--line)',borderRadius:6}}>
  {[25,50,75].map(v=><g key={v} stroke="var(--line)" strokeWidth=".4"><line x1={v} y1="0" x2={v} y2="100"/><line x1="0" y1={v} x2="100" y2={v}/></g>)}
  <line x1="0" y1="100" x2="100" y2="0" stroke="var(--muted)" strokeWidth=".6" strokeDasharray="2.5 2.5"/>
  <polyline points={line} fill="none" stroke="var(--yellow)" strokeWidth="1.8" strokeLinejoin="round"/>
  {anchors.map(([x,y],i)=><circle key={i} cx={x*100} cy={(1-y)*100} r="2.6" fill="var(--paper)" stroke="var(--bg)" strokeWidth=".8"/>)}
 </svg>;
}

/** Largest centred frame of the wanted ratio inside the (straightened) photo, in normalised coordinates. */
export function ratioFrame(ratio:number,imageAspect:number):Crop{
 const target=ratio/imageAspect;
 return target>=1?{x:0,y:(1-1/target)/2,w:1,h:1/target}:{x:(1-target)/2,y:0,w:target,h:1};
}

export function Retouch({onNavigate,initialIntent}:{onNavigate:Navigate;initialIntent?:string}){
 const [state,setState]=useState<State|null>(null);const pro=state?.features?.pro!==false;
 const [thumbs,setThumbs]=useState<Record<string,{version:number;src:string}>>({});
 const [selected,setSelected]=useState<string[]>([]),[active,setActive]=useState<string|null>(null);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[dialog,setDialog]=useState<'export'|'paste'|'preset'|null>(null);
 const [clipboard,setClipboard]=useState<Recipe|null>(null),[pasteGroups,setPasteGroups]=useState<Group[]>(['light','color','detail','portrait']);
 const revision=useRef(-1),polling=useRef(false),lastAnchor=useRef<string|null>(null);

 const refresh=useCallback(async()=>{if(polling.current)return;polling.current=true;try{const next:State=await call('state',{revision:revision.current});if(next.changed){revision.current=next.revision;setState(next);}else setState(s=>s?{...s,job:next.job}:s);}catch(e){setMessage(clean(e));}finally{polling.current=false;}},[]);
 useEffect(()=>{refresh();const t=setInterval(refresh,700);return()=>clearInterval(t);},[refresh]);
 // Depuis une sélection client confirmée : ses photos arrivent directement dans la retouche.
 useEffect(()=>{if(!initialIntent?.startsWith('gallery:'))return;const id=initialIntent.slice(8);api.request('gallery:list').then(async(d:{items:{id:string;title:string;selectionFolders?:string[]}[]})=>{const g=d.items.find(x=>x.id===id);if(!g?.selectionFolders?.length)throw Error('Le dossier de sélection de cette séance est introuvable.');const r=await call('import',{paths:g.selectionFolders});revision.current=-1;await refresh();setMessage(`Sélection « ${g.title} » : ${r.added} photo${r.added>1?'s':''} ajoutée${r.added>1?'s':''}.`);}).catch(e=>setMessage(clean(e)));},[initialIntent]);
 const photos=state?.photos||[];
 // Vignettes : uniquement celles dont la version a changé, par paquets.
 useEffect(()=>{const stale=photos.filter(p=>thumbs[p.id]?.version!==p.version).map(p=>p.id).slice(0,24);if(!stale.length)return;let alive=true;call('thumbs',{ids:stale}).then((r:Record<string,{version:number;src:string}>)=>{if(alive)setThumbs(t=>({...t,...r}));}).catch(()=>{});return()=>{alive=false;};},[photos,thumbs]);
 useEffect(()=>{if(!state)return;const ids=new Set(state.photos.map(p=>p.id));setSelected(s=>s.filter(id=>ids.has(id)));if(active&&!ids.has(active))setActive(null);if(!active&&state.photos.length)setActive(state.photos[0].id);},[state]);

 const job=state?.job;const running=job?.status==='running';
 const perform=async(fn:()=>Promise<any>)=>{setBusy(true);setMessage('');try{const r=await fn();revision.current=-1;await refresh();if(r?.message)setMessage(r.message);return r;}catch(e){setMessage(clean(e));return null;}finally{setBusy(false);}};
 const current=photos.find(p=>p.id===active)||null;
 const targets=selected.length?selected:(active?[active]:[]);
 const importPhotos=async(folder:boolean)=>{const paths=await(folder?api.chooseFolder():api.choosePhotos());if(paths.length)await perform(()=>call('import',{paths}));};
 const choose=(id:string,e:React.MouseEvent|React.KeyboardEvent)=>{
  if(e.shiftKey&&lastAnchor.current){const a=photos.findIndex(p=>p.id===lastAnchor.current),b=photos.findIndex(p=>p.id===id);const range=photos.slice(Math.min(a,b),Math.max(a,b)+1).map(p=>p.id);setSelected(s=>Array.from(new Set([...s,...range])));}
  else if(e.ctrlKey||e.metaKey){setSelected(s=>s.includes(id)?s.filter(x=>x!==id):[...s,id]);lastAnchor.current=id;}
  else{setActive(id);lastAnchor.current=id;}
 };
 const toggle=(id:string)=>{setSelected(s=>s.includes(id)?s.filter(x=>x!==id):[...s,id]);lastAnchor.current=id;};
 const copy=()=>{if(current){setClipboard(current.recipe);setMessage('Réglages de « '+current.name+' » copiés.');}};
 const paste=async()=>{if(!clipboard||!targets.length)return;await perform(()=>call('set',{ids:targets,recipe:clipboard,groups:pasteGroups}));setDialog(null);setMessage(`Réglages collés sur ${targets.length} photo${targets.length>1?'s':''}.`);};
 const drop=async(e:React.DragEvent)=>{e.preventDefault();if(running)return;const paths=api.filePaths(Array.from(e.dataTransfer.files));if(paths.length)await perform(()=>call('import',{paths}));};
 // Raccourcis : flèches pour naviguer, Ctrl+C / Ctrl+V pour copier-coller les réglages.
 useEffect(()=>{const key=(e:KeyboardEvent)=>{const t=e.target as HTMLElement;if(t&&(t.tagName==='INPUT'&&(t as HTMLInputElement).type!=='range'||t.tagName==='TEXTAREA'||t.tagName==='SELECT')||document.querySelector('.rt-dialog'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&current){e.preventDefault();copy();}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'&&clipboard){e.preventDefault();setDialog('paste');}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&t?.tagName!=='INPUT'){e.preventDefault();setSelected(photos.map(p=>p.id));}
  if((e.key==='ArrowRight'||e.key==='ArrowLeft')&&t?.tagName!=='INPUT'&&current){const i=photos.indexOf(current)+(e.key==='ArrowRight'?1:-1);if(photos[i]){e.preventDefault();setActive(photos[i].id);}}
 };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[current,clipboard,photos]);

 return <div className="home-screen retouch-screen" onDragOver={e=>e.preventDefault()} onDrop={drop}>
  <header className="topbar"><Navigation active="retouch" onNavigate={onNavigate}/><span className="sharing-state"><Layers size={13}/>{photos.length} photo{photos.length>1?'s':''}</span></header>
  <div className="rt-layout">
   <section className="rt-library" aria-label="Photos à retoucher">
    <div className="rt-library-head"><div><p className="eyebrow">RETOUCHE</p><h1 tabIndex={-1}>Retouche<span className="title-dot">.</span></h1></div>
     <div className="rt-import"><button className="button primary" disabled={busy||running} onClick={()=>importPhotos(false)}><ImagePlus size={15}/>Photos</button><button className="button secondary" disabled={busy||running} onClick={()=>importPhotos(true)}><FolderOpen size={15}/>Dossier</button></div></div>
    <div className="rt-batch" role="toolbar" aria-label="Actions sur la sélection">
     <span className="rt-count">{selected.length?`${selected.length} sélectionnée${selected.length>1?'s':''}`:'Photo affichée'}</span>
     <button title={pro?'Retouche automatique':PRO_TITLE} disabled={!pro||!targets.length||busy||running} onClick={()=>perform(()=>call('auto',{ids:targets}))}>{pro?<Sparkles size={14}/>:<Lock size={14}/>}Auto</button>
     <button title={pro?'Donner le même rendu à toute la série':PRO_TITLE} disabled={!pro||targets.length<2||busy||running} onClick={()=>perform(()=>call('harmonize',{ids:targets}))}>{pro?<Wand2 size={14}/>:<Lock size={14}/>}Harmoniser</button>
     <button title="Copier les réglages (Ctrl+C)" disabled={!current} onClick={copy}><Copy size={14}/>Copier</button>
     <button title="Coller les réglages (Ctrl+V)" disabled={!clipboard||!targets.length||busy||running} onClick={()=>setDialog('paste')}><ClipboardPaste size={14}/>Coller</button>
     <button title={pro?'Préréglages':PRO_TITLE} disabled={!pro||!photos.length} onClick={()=>setDialog('preset')}>{pro?<Bookmark size={14}/>:<Lock size={14}/>}Préréglages</button>
     <button title="Revenir à l’original" disabled={!targets.length||busy||running} onClick={()=>perform(()=>call('reset',{ids:targets}))}><RotateCcw size={14}/>Original</button>
    </div>
    <div className="rt-select-line">{photos.length>0&&<><button className="quiet" onClick={()=>setSelected(selected.length===photos.length?[]:photos.map(p=>p.id))}>{selected.length===photos.length?'Tout désélectionner':'Tout sélectionner'}</button>{selected.length>0&&<button className="quiet" disabled={busy||running} onClick={()=>perform(()=>call('remove',{ids:selected}))}><Trash2 size={13}/>Retirer de la liste</button>}</>}</div>
    <div className="rt-grid">{!photos.length?<div className="rt-empty"><ImagePlus size={40} strokeWidth={1}/><h2>Vos photos à retoucher</h2><p>Ajoutez une séance (un dossier entier ou quelques photos), ou glissez-les ici. Les originaux ne sont jamais modifiés.</p></div>:photos.map(p=>
     <div key={p.id} className={'rt-thumb'+(p.id===active?' active':'')+(selected.includes(p.id)?' selected':'')}>
      <button className="rt-thumb-image" aria-label={'Ouvrir '+p.name} aria-current={p.id===active?'true':undefined} onClick={e=>choose(p.id,e)}>{thumbs[p.id]?.src?<img src={thumbs[p.id].src} alt="" loading="lazy"/>:<Loader2 className="spin" size={18}/>}</button>
      <label className="rt-check" title="Sélectionner"><input type="checkbox" checked={selected.includes(p.id)} onChange={()=>toggle(p.id)} aria-label={'Sélectionner '+p.name}/></label>
      {p.edited&&<span className="rt-edited" title="Retouchée"><SlidersHorizontal size={11}/></span>}
      <span className="rt-name">{p.name}</span>
     </div>)}</div>
   </section>
   {current?<Editor key={current.id} photo={current} disabled={running} zonesAvailable={!!state?.features?.zones} pro={pro} onSaved={()=>{revision.current=-1;refresh();}} onError={setMessage}/>:<section className="rt-editor rt-editor-empty"><SlidersHorizontal size={34} strokeWidth={1}/><p>Choisissez une photo pour la retoucher.</p></section>}
  </div>
  <footer className="rt-status">{running?<><Loader2 className="spin" size={16}/><strong>{({auto:'Retouche automatique',harmonize:'Harmonisation de la série',export:'Export des photos'} as Record<string,string>)[job!.kind]||'Traitement'}</strong><progress max={job!.total||1} value={job!.done}/><span>{job!.done} / {job!.total}</span><button className="quiet" onClick={()=>call('cancel')}><X size={14}/>Annuler</button></>
   :job&&job.kind==='export'&&['done','partial'].includes(job.status)?<><Check size={16}/><strong>Export terminé</strong><span>{job.done-job.errors.length} photo{job.done-job.errors.length>1?'s':''}{job.errors.length?` · ${job.errors.length} erreur${job.errors.length>1?'s':''}`:''}</span><button className="quiet" onClick={()=>api.request('retouch_open_output')}><FolderOpen size={14}/>Ouvrir le dossier</button></>
   :job&&job.errors.length>0&&job.status!=='idle'?<><AlertCircle size={16}/><span className="rt-errors" title={job.errors.join('\n')}>{job.errors.length} point{job.errors.length>1?'s':''} à vérifier : {job.errors[0]}</span></>
   :<span className="rt-hint">Astuces : Ctrl+clic ou Maj+clic pour sélectionner plusieurs photos · Ctrl+C / Ctrl+V pour copier-coller des réglages · ← → pour passer d’une photo à l’autre.</span>}
   <button className="button primary rt-export" disabled={!photos.length||busy||running} onClick={()=>setDialog('export')}><Download size={15}/>Exporter</button>
  </footer>
  {message&&<div className="toast" role="alert"><AlertCircle size={17}/><span>{message}</span><button className="icon-button" onClick={()=>setMessage('')} aria-label="Fermer le message"><X size={14}/></button></div>}
  {dialog==='paste'&&<Dialog title="Coller les réglages" onClose={()=>setDialog(null)}><p>Sur {targets.length} photo{targets.length>1?'s':''}. Choisissez ce qui est collé :</p><GroupChoice value={pasteGroups} onChange={setPasteGroups} locked={pro?[]:PRO_GROUPS}/><div className="rt-dialog-actions"><button className="button secondary" onClick={()=>setDialog(null)}>Annuler</button><button className="button primary" disabled={!pasteGroups.length||busy} onClick={paste}><ClipboardPaste size={15}/>Coller</button></div></Dialog>}
  {dialog==='preset'&&<PresetDialog presets={state?.presets||[]} current={current} targets={targets} busy={busy} perform={perform} onClose={()=>setDialog(null)}/>}
  {dialog==='export'&&<ExportDialog all={photos.length} selected={selected} perform={perform} onClose={()=>setDialog(null)}/>}
 </div>;
}

function Dialog({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
 useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',k);return()=>window.removeEventListener('keydown',k);},[onClose]);
 return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section className="dialog rt-dialog" role="dialog" aria-modal="true" aria-label={title}><button className="close-button icon-button" onClick={onClose} aria-label="Fermer"><X size={18}/></button><h2>{title}</h2>{children}</section></div>;
}

function GroupChoice({value,onChange,locked=[]}:{value:Group[];onChange:(g:Group[])=>void;locked?:Group[]}){
 return <div className="rt-groups">{(Object.keys(GROUP_LABELS) as Group[]).map(g=>locked.includes(g)?<label key={g} className="rt-group-locked" title={PRO_TITLE}><input type="checkbox" checked={false} disabled/><Lock size={11}/>{GROUP_LABELS[g]}</label>:<label key={g}><input type="checkbox" checked={value.includes(g)} onChange={()=>onChange(value.includes(g)?value.filter(x=>x!==g):[...value,g])}/>{GROUP_LABELS[g]}</label>)}</div>;
}

function PresetDialog({presets,current,targets,busy,perform,onClose}:{presets:Preset[];current:Photo|null;targets:string[];busy:boolean;perform:(fn:()=>Promise<any>)=>Promise<any>;onClose:()=>void}){
 const [name,setName]=useState(''),[groups,setGroups]=useState<Group[]>(['light','color','detail','portrait']);
 return <Dialog title="Préréglages" onClose={onClose}>
  {presets.length?<ul className="rt-presets">{presets.map(p=><li key={p.id}><span><strong>{p.name}</strong><small>{p.groups.map(g=>GROUP_LABELS[g as Group]).join(' · ')}</small></span><button className="button secondary" disabled={!targets.length||busy} onClick={async()=>{if(await perform(()=>call('preset_apply',{ids:targets,preset:p.id})))onClose();}}>Appliquer à {targets.length} photo{targets.length>1?'s':''}</button><button className="icon-button" aria-label={'Supprimer '+p.name} onClick={()=>perform(()=>call('preset_delete',{id:p.id}))}><Trash2 size={14}/></button></li>)}</ul>:<p>Aucun préréglage pour l’instant. Enregistrez les réglages d’une photo réussie pour les réutiliser sur vos prochaines séances.</p>}
  {current&&<form className="rt-preset-new" onSubmit={async e=>{e.preventDefault();if(await perform(()=>call('preset_save',{name,groups,recipe:current.recipe})))setName('');}}><h3>Enregistrer les réglages de « {current.name} »</h3><input value={name} maxLength={60} onChange={e=>setName(e.target.value)} placeholder="Nom du préréglage (ex. Mariage soleil)" aria-label="Nom du préréglage"/><GroupChoice value={groups} onChange={setGroups}/><button className="button primary" disabled={!name.trim()||!groups.length||busy}><Bookmark size={15}/>Enregistrer</button></form>}
 </Dialog>;
}

function ExportDialog({all,selected,perform,onClose}:{all:number;selected:string[];perform:(fn:()=>Promise<any>)=>Promise<any>;onClose:()=>void}){
 const [scope,setScope]=useState<'selection'|'all'>(selected.length?'selection':'all'),[directory,setDirectory]=useState(''),[fmt,setFmt]=useState<'jpeg'|'png'>('jpeg'),[quality,setQuality]=useState(95);
 const count=scope==='selection'?selected.length:all;
 return <Dialog title="Exporter les photos" onClose={onClose}>
  <p>Les photos sans retouche sont copiées telles quelles, identiques à l’original. Les photos retouchées sont enregistrées en haute qualité, avec leur profil couleur et leurs informations d’appareil.</p>
  {selected.length>0&&<div className="segmented"><button className={scope==='selection'?'selected':''} onClick={()=>setScope('selection')}>Sélection ({selected.length})</button><button className={scope==='all'?'selected':''} onClick={()=>setScope('all')}>Toutes ({all})</button></div>}
  <label className="rt-field">Dossier de destination<span className="rt-folder"><input readOnly value={directory} placeholder="À côté des originaux"/><button className="button secondary" onClick={async()=>{const d=await api.chooseFolder();if(d[0])setDirectory(d[0]);}}><FolderOpen size={14}/>Choisir</button></span></label>
  <div className="segmented"><button className={fmt==='jpeg'?'selected':''} onClick={()=>setFmt('jpeg')}>JPEG</button><button className={fmt==='png'?'selected':''} onClick={()=>setFmt('png')}>PNG</button></div>
  {fmt==='jpeg'&&<label className="rt-field">Qualité JPEG : {quality}<input type="range" min={90} max={100} value={quality} onChange={e=>setQuality(Number(e.target.value))}/></label>}
  <p className="rt-note">Un nouveau dossier « Profoto_Retouche_… » est créé : rien n’est écrasé.</p>
  <div className="rt-dialog-actions"><button className="button secondary" onClick={onClose}>Annuler</button><button className="button primary" disabled={!count} onClick={async()=>{if(await perform(()=>call('export',{ids:scope==='selection'?selected:undefined,directory:directory||undefined,format:fmt,quality})))onClose();}}><Download size={15}/>Exporter {count} photo{count>1?'s':''}</button></div>
 </Dialog>;
}

// Intensité de l'automatique : même calcul que le moteur (apply_intensity), pour un aperçu immédiat pendant le glissement.
const shiftAuto=(recipe:Recipe,base:Record<string,number>,from:number,to:number):Recipe=>{const share=(k:string,pct:number)=>{const v=(base[k]||0)*pct/100;return k==='exposure'?Math.round(v*100)/100:Math.round(v);};const out:any={...recipe};for(const k of Object.keys(base))if(base[k])out[k]=Math.round(((out[k]||0)-share(k,from)+share(k,to))*100)/100;return out;};
function Editor({photo,disabled,zonesAvailable,pro,onSaved,onError}:{photo:Photo;disabled:boolean;zonesAvailable:boolean;pro:boolean;onSaved:()=>void;onError:(m:string)=>void}){
 const [draft,setDraft]=useState<Recipe>(normal(photo.recipe)),[src,setSrc]=useState(''),[before,setBefore]=useState(''),[showBefore,setShowBefore]=useState(false),[faces,setFaces]=useState<number|null>(null),[loading,setLoading]=useState(false),[cropMode,setCropMode]=useState(false),[frame,setFrame]=useState<{src:string;w:number;h:number}|null>(null);
 const [amount,setAmount]=useState(photo.autoIntensity??100);const applied=useRef(photo.autoIntensity??100),amountTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(amountTimer.current)clearTimeout(amountTimer.current);},[]);
 useEffect(()=>{if(amountTimer.current||saving.current)return;setAmount(photo.autoIntensity??100);applied.current=photo.autoIntensity??100;},[photo.version]);
 const [zone,setZone]=useState<ZoneName>('face'),[showZone,setShowZone]=useState(false);const showRef=useRef<ZoneName|null>(null);
 // Côte à côte : à gauche l'original, au même cadrage que la retouche (recette neutre, cadrage gardé). Le choix est retenu d'une photo à l'autre.
 const [cote,setCote]=useState(()=>localStorage.getItem(CLE_COTE)==='1'),[avant,setAvant]=useState<{src:string;w:number;h:number}|null>(null);const cadre=JSON.stringify([draft.angle,draft.crop,draft.ratio]);
 useEffect(()=>{if(!cote||cropMode)return;let actif=true;const t=setTimeout(()=>call('preview',{id:photo.id,recipe:{angle:draft.angle,crop:draft.crop,ratio:draft.ratio}}).then(r=>{if(actif)setAvant({src:r.src,w:r.width,h:r.height});}).catch(e=>{if(actif)onError(clean(e));}),avant?150:0);return()=>{actif=false;clearTimeout(t);};},[cote,cropMode,cadre]);
 const basculerCote=()=>{localStorage.setItem(CLE_COTE,cote?'0':'1');setShowBefore(false);setCote(!cote);};
 const inflight=useRef(false),queued=useRef<{recipe:Recipe;live:boolean}|null>(null),latest=useRef(draft),sent=useRef(canon(normal(photo.recipe))),saving=useRef(0),mounted=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|null>(null),area=useRef<HTMLDivElement>(null),drag=useRef<{mode:'move'|'size';x:number;y:number;crop:Crop}|null>(null);
 // Une recette changée ailleurs (auto, lot, préréglage) remplace le brouillon ; l'écho de nos propres enregistrements est ignoré.
 useEffect(()=>{const incoming=canon(normal(photo.recipe));if(mounted.current&&incoming===sent.current)return;mounted.current=true;if(timer.current){clearTimeout(timer.current);timer.current=null;}sent.current=incoming;setDraft(normal(photo.recipe));latest.current=normal(photo.recipe);request(normal(photo.recipe),false);},[photo.version]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 useEffect(()=>{call('preview',{id:photo.id,before:true}).then(r=>setBefore(r.src)).catch(()=>{});},[photo.id]);
 const request=(recipe:Recipe,live:boolean)=>{
  if(inflight.current){queued.current={recipe,live};return;}
  inflight.current=true;setLoading(true);
  call('preview',{id:photo.id,recipe,live,withFaces:faces===null,showZone:showRef.current||undefined}).then(r=>{setSrc(r.src);if(typeof r.faces==='number'&&(recipe.faceLight||recipe.skinSmooth||faces===null))setFaces(r.faces);}).catch(e=>onError(clean(e))).finally(()=>{inflight.current=false;const next=queued.current;queued.current=null;if(next)request(next.recipe,next.live);else setLoading(false);});
 };
 const update=(changes:Partial<Recipe>,live=true)=>{const next={...latest.current,...changes};latest.current=next;setDraft(next);request(next,live);};
 // Enregistrement regroupé : plusieurs appuis rapides ne font qu'un seul envoi, avec la dernière valeur.
 const save=(changes:Partial<Recipe>={})=>{const next={...latest.current,...changes};latest.current=next;setDraft(next);request(next,false);if(timer.current)clearTimeout(timer.current);
  timer.current=setTimeout(async()=>{timer.current=null;const recipe=normal(latest.current);sent.current=canon(recipe);saving.current++;try{await call('set',{ids:[photo.id],recipe});onSaved();}catch(e){onError(clean(e));}finally{saving.current--;}},250);};
 // Remet à zéro tous les réglages d'un groupe ; le moteur en connaît la liste. Un réglage pas encore enregistré part d'abord, pour ne rien perdre dans les autres sections.
 const resetGroup=async(group:Group)=>{saving.current++;try{if(timer.current){clearTimeout(timer.current);timer.current=null;await call('set',{ids:[photo.id],recipe:normal(latest.current)});}await call('reset',{ids:[photo.id],groups:[group]});}catch(e){onError(clean(e));}finally{saving.current--;onSaved();}};
 const slideAmount=(v:number)=>{if(!photo.autoBase)return;setAmount(v);const next=shiftAuto(latest.current,photo.autoBase,applied.current,v);applied.current=v;latest.current=next;setDraft(next);request(next,true);};
 // Comme pour les curseurs, plusieurs appuis rapides ne font qu'un envoi, avec la dernière intensité.
 const commitAmount=()=>{if(timer.current){clearTimeout(timer.current);timer.current=null;}request(latest.current,false);if(amountTimer.current)clearTimeout(amountTimer.current);
  amountTimer.current=setTimeout(async()=>{amountTimer.current=null;sent.current=canon(normal(latest.current));saving.current++;try{await call('autoIntensity',{ids:[photo.id],intensity:applied.current});}catch(e){onError(clean(e));}finally{saving.current--;onSaved();}},250);};
 // Zones : un réglage modifié met à jour la zone choisie ; « Voir la zone » la surligne sur l'aperçu.
 const zoneValue=(key:ZoneKey)=>draft.zones?.[zone]?.[key]??0;
 const zoneChanges=(key:ZoneKey,value:number):Partial<Recipe>=>({zones:{...(latest.current.zones||{}),[zone]:{...(latest.current.zones?.[zone]||{}),[key]:value}}});
 const toggleShow=(on:boolean,name:ZoneName=zone)=>{setShowZone(on);showRef.current=on?name:null;request(latest.current,false);};
 const pickZone=(name:ZoneName)=>{setZone(name);if(showRef.current){showRef.current=name;request(latest.current,false);}};
 const zoneEdited=(name:ZoneName)=>!!cleanZones({[name]:draft.zones?.[name]})?.[name];
 useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key==='\\'&&!cote&&!(e.target as HTMLElement)?.closest('input[type=text]')){e.preventDefault();setShowBefore(b=>!b);}};window.addEventListener('keydown',k);return()=>window.removeEventListener('keydown',k);},[cote]);

 // Cadrage : on montre la photo redressée entière et un cadre que l'on déplace ou agrandit.
 const openCrop=async()=>{setCropMode(true);try{const r=await call('preview',{id:photo.id,recipe:{...latest.current,crop:null},live:false});setFrame({src:r.src,w:r.width,h:r.height});}catch(e){onError(clean(e));setCropMode(false);}};
 const aspect=frame?frame.w/frame.h:photo.width/photo.height;
 const crop=draft.crop||{x:0,y:0,w:1,h:1};
 const setRatio=(key:string,value:number|null)=>{const c=key==='original'?null:value?ratioFrame(value,aspect):draft.crop;const next={...latest.current,ratio:key,crop:c};latest.current=next;setDraft(next);};
 const onPointer=(e:React.PointerEvent)=>{const d=drag.current;if(!d||!area.current)return;const r=area.current.getBoundingClientRect();const dx=(e.clientX-d.x)/r.width,dy=(e.clientY-d.y)/r.height;let c={...d.crop};
  if(d.mode==='move'){c.x=Math.max(0,Math.min(1-c.w,c.x+dx));c.y=Math.max(0,Math.min(1-c.h,c.y+dy));}
  else{const ratio=RATIOS.find(x=>x[0]===draft.ratio)?.[2];let w=Math.max(.08,Math.min(1-c.x,c.w+dx)),h=ratio?w*aspect/ratio:Math.max(.08,Math.min(1-c.y,c.h+dy));if(c.y+h>1){h=1-c.y;if(ratio)w=h*ratio/aspect;}c.w=w;c.h=h;}
  const next={...latest.current,crop:c,ratio:draft.ratio==='original'?'free':draft.ratio};latest.current=next;setDraft(next);};
 const closeCrop=(apply:boolean)=>{setCropMode(false);setFrame(null);if(apply)save();else{latest.current=normal(photo.recipe);setDraft(normal(photo.recipe));request(normal(photo.recipe),false);}};

 const shown=showBefore&&before?before:src,ratio=avant?avant.w/avant.h:photo.width/photo.height;
 return <section className="rt-editor" aria-label={'Retouche de '+photo.name}>
  <div className="rt-stage">
   <div className="rt-stage-head"><strong title={photo.path}>{photo.name}</strong><span>{photo.width} × {photo.height}</span>{loading&&<Loader2 className="spin" size={14}/>}
    <button className={'quiet'+(cote?' on':'')} aria-pressed={cote} disabled={cropMode} title={cote?'Revenir à la photo seule':'Voir l’original et la retouche côte à côte'} onClick={basculerCote}><SquareSplitHorizontal size={15}/>Côte à côte</button>
     <button className={'quiet'+(showBefore?' on':'')} aria-pressed={showBefore} disabled={cote} title="Avant / après (touche \)" onPointerDown={()=>setShowBefore(true)} onPointerUp={()=>setShowBefore(false)} onPointerLeave={()=>setShowBefore(false)}><Columns2 size={15}/>Avant</button></div>
   <div className={'rt-canvas'+(cote&&!cropMode?' cote':'')}>{cropMode?(frame?<div className="rt-crop-area" ref={area} style={{aspectRatio:`${frame.w} / ${frame.h}`,width:`min(100%, calc((100vh - 340px) * ${(frame.w/frame.h).toFixed(4)}))`}} onPointerMove={onPointer} onPointerUp={()=>{drag.current=null;}}><img src={frame.src} alt=""/><div className="rt-crop-frame" style={{left:crop.x*100+'%',top:crop.y*100+'%',width:crop.w*100+'%',height:crop.h*100+'%'}} onPointerDown={e=>{(e.target as HTMLElement).setPointerCapture?.(e.pointerId);drag.current={mode:'move',x:e.clientX,y:e.clientY,crop};}}><span className="rt-crop-handle" onPointerDown={e=>{e.stopPropagation();(e.target as HTMLElement).setPointerCapture?.(e.pointerId);drag.current={mode:'size',x:e.clientX,y:e.clientY,crop};}}/></div></div>:<Loader2 className="spin" size={28}/>)
    :cote?<div className={'rt-compare'+(ratio>1?' large':'')} role="group" aria-label="Comparaison avant et après" style={{'--ratio':ratio.toFixed(4)} as React.CSSProperties}><figure>{avant?<img src={avant.src} alt="Original"/>:<Loader2 className="spin" size={28}/>}<figcaption className="rt-badge">Avant</figcaption></figure><figure>{src?<img src={src} alt="Aperçu retouché"/>:<Loader2 className="spin" size={28}/>}<figcaption className="rt-badge">Après</figcaption></figure></div>
    :shown?<img src={shown} alt={showBefore?'Original':'Aperçu retouché'}/>:<Loader2 className="spin" size={28}/>}
    {showBefore&&!cropMode&&!cote&&<span className="rt-badge">Original</span>}</div>
  </div>
  <aside className="rt-panel" aria-label="Réglages">
   <div className="rt-panel-scroll">
    <button className="button primary rt-auto" disabled={disabled||!pro} title={pro?undefined:PRO_TITLE} onClick={async()=>{try{await call('auto',{ids:[photo.id]});onSaved();}catch(e){onError(clean(e));}}}>{pro?<Sparkles size={15}/>:<Lock size={15}/>}Retouche automatique{!pro&&<small className="rt-pro">PRO</small>}</button>
    {pro&&photo.autoIntensity!=null&&photo.autoBase&&<div className="rt-slider rt-auto-amount"><label htmlFor="rt-auto-amount" onDoubleClick={()=>{slideAmount(100);commitAmount();}} title="Double-clic pour revenir à 100 %">Intensité de l’automatique<output className={amount!==100?'changed':''}>{amount} %</output></label>
     <input id="rt-auto-amount" type="range" min={0} max={150} step={5} value={amount} disabled={disabled} style={{'--fill':(amount/150*100)+'%','--zero':'0%'} as React.CSSProperties} onChange={e=>slideAmount(Number(e.target.value))} onPointerUp={commitAmount} onKeyUp={e=>{if(e.key.startsWith('Arrow')||e.key==='Home'||e.key==='End'||e.key.startsWith('Page'))commitAmount();}}/>
     <small>Vos réglages faits à la main sont gardés.</small></div>}
    {SECTIONS.map(section=><details key={section.group} open={section.group!=='detail'||!!(draft.clarity||draft.sharpness||draft.noise)} className="rt-section"><summary>{section.title}{section.group==='portrait'&&!pro&&<small className="rt-pro" title={PRO_TITLE}>PRO</small>}{section.group==='portrait'&&pro&&faces!==null&&<small><ScanFace size={12}/>{faces?`${faces} visage${faces>1?'s':''}`:'aucun visage'}</small>}<button className="quiet rt-reset" aria-label={'Remettre à zéro : '+section.title} title={'Remet à zéro les réglages de « '+section.title+' »'} disabled={disabled||(section.group==='portrait'&&!pro)||!section.sliders.some(s=>draft[s.key])} onClick={e=>{e.preventDefault();resetGroup(section.group);}}><RotateCcw size={12}/>Remettre à zéro</button></summary>
     {section.sliders.map(s=>{const v=draft[s.key] as number;return <div className="rt-slider" key={s.key}><label htmlFor={'rt-'+s.key} onDoubleClick={()=>save({[s.key]:0} as Partial<Recipe>)} title="Double-clic pour remettre à zéro">{s.label}<output className={v?'changed':''}>{format(s,v)}</output></label>
      <input id={'rt-'+s.key} type="range" min={s.min} max={s.max} step={s.step||1} value={v} disabled={disabled||(section.group==='portrait'&&(faces===0||!pro))} style={{'--fill':((v-s.min)/(s.max-s.min)*100)+'%','--zero':((0-s.min)/(s.max-s.min)*100)+'%'} as React.CSSProperties} onChange={e=>update({[s.key]:Number(e.target.value)} as Partial<Recipe>)} onPointerUp={()=>save()} onKeyUp={e=>{if(e.key.startsWith('Arrow')||e.key==='Home'||e.key==='End'||e.key.startsWith('Page'))save();}}/></div>;})}
     {section.group==='light'&&<ToneCurveGraph recipe={draft}/>}
    </details>)}
    <details className="rt-section rt-zones" open={!!cleanZones(draft.zones)} onToggle={e=>{if(!(e.target as HTMLDetailsElement).open&&showZone)toggleShow(false);}}><summary>Visage, peau et reste<small className="rt-pro" title="Offre payante">PRO</small></summary>
     {!zonesAvailable?<p className="rt-locked"><Lock size={13}/>{pro?'Le module de découpe des portraits n’est pas installé. Il fait partie de l’offre payante.':'Régler séparément le visage, la peau et le reste fait partie de Profoto Pro (abonnement).'}</p>:<>
      <div className="rt-zone-tabs" role="tablist" aria-label="Zone à régler">{ZONES.map(([name,label,hint])=><button key={name} role="tab" aria-selected={zone===name} title={hint} onClick={()=>pickZone(name)}>{label}{zoneEdited(name)&&<span className="rt-dot" aria-label="(modifiée)"/>}</button>)}</div>
      <div className="rt-zone-tools"><button className={'quiet'+(showZone?' on':'')} aria-pressed={showZone} disabled={disabled} onClick={()=>toggleShow(!showZone)}><Eye size={14}/>{showZone?'Masquer la zone':'Voir la zone'}</button>{zoneEdited(zone)&&<button className="quiet" disabled={disabled} onClick={()=>save({zones:{...(latest.current.zones||{}),[zone]:{}}})}><RotateCcw size={13}/>Zone à zéro</button>}</div>
      {faces===0&&zone==='face'&&<p className="rt-note">Aucun visage détecté sur cette photo : la zone Visage peut être vide.</p>}
      {ZONE_SLIDERS.filter(s=>!(zone==='rest'&&s.key==='smooth')).map(s=>{const v=zoneValue(s.key);const slider={...s,key:s.key as keyof Recipe};return <div className="rt-slider" key={zone+s.key}><label htmlFor={'rt-zone-'+s.key} onDoubleClick={()=>save(zoneChanges(s.key,0))} title="Double-clic pour remettre à zéro">{s.label}<output className={v?'changed':''}>{format(slider,v)}</output></label>
       <input id={'rt-zone-'+s.key} type="range" min={s.min} max={s.max} step={s.step||1} value={v} disabled={disabled} style={{'--fill':((v-s.min)/(s.max-s.min)*100)+'%','--zero':((0-s.min)/(s.max-s.min)*100)+'%'} as React.CSSProperties} onChange={e=>update(zoneChanges(s.key,Number(e.target.value)))} onPointerUp={()=>save()} onKeyUp={e=>{if(e.key.startsWith('Arrow')||e.key==='Home'||e.key==='End'||e.key.startsWith('Page'))save();}}/></div>;})}
     </>}
    </details>
    <details className="rt-section" open={cropMode||!!draft.crop||!!draft.angle}><summary>Cadrage</summary>
     <div className="rt-slider"><label htmlFor="rt-angle" onDoubleClick={()=>save({angle:0})} title="Double-clic pour remettre à zéro">Redresser<output className={draft.angle?'changed':''}>{draft.angle>0?'+':''}{draft.angle.toFixed(1)}°</output></label><input id="rt-angle" type="range" min={-15} max={15} step={.1} value={draft.angle} disabled={disabled||cropMode} style={{'--fill':((draft.angle+15)/30*100)+'%','--zero':'50%'} as React.CSSProperties} onChange={e=>update({angle:Number(e.target.value)})} onPointerUp={()=>save()} onKeyUp={()=>save()}/></div>
     <div className="rt-ratios" role="group" aria-label="Format">{RATIOS.map(([key,label,value])=><button key={key} disabled={disabled||(!cropMode&&key!=='original')} aria-pressed={draft.ratio===key} onClick={()=>setRatio(key,value)}>{label}</button>)}</div>
     {cropMode?<div className="rt-crop-actions"><button className="button secondary" onClick={()=>closeCrop(false)}>Annuler</button><button className="button primary" onClick={()=>closeCrop(true)}><Check size={14}/>Appliquer le cadrage</button></div>
      :<div className="rt-crop-actions"><button className="button secondary" disabled={disabled} onClick={openCrop}><Crop size={14}/>Recadrer</button>{(draft.crop||draft.angle!==0)&&<button className="quiet" disabled={disabled} onClick={()=>save({crop:null,angle:0,ratio:'original'})}><RotateCcw size={13}/>Annuler le cadrage</button>}</div>}
    </details>
   </div>
   <div className="rt-panel-foot"><button className="quiet" disabled={disabled} onClick={async()=>{try{await call('reset',{ids:[photo.id]});onSaved();}catch(e){onError(clean(e));}}}><RotateCcw size={14}/>Revenir à l’original</button></div>
  </aside>
 </section>;
}
