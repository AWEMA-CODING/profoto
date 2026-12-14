import React,{useEffect,useState} from 'react';
import {Download,Loader2,RefreshCw,X} from 'lucide-react';
import './update.css';

// Bandeau de mise à jour : vérifie au démarrage (au plus une fois par jour) auprès de Profoto Online.
// Silencieux si le site est injoignable ou si l'app est à jour.
type Latest={version:string;notes:string;bytes:number;required:boolean};
type Status={status:'idle'|'checking'|'uptodate'|'available'|'downloading'|'ready'|'error';current:string;latest:Latest|null;done:number;total:number;error:string;supported:boolean};
const studio=window.studio as typeof window.studio&{installUpdate:()=>Promise<string>};
const call=(m:string,p:object={})=>studio.request('update:'+m,p) as Promise<Status>;
const mo=(b:number)=>Math.round(b/1048576).toLocaleString('fr-FR')+' Mo';

export function UpdateBanner(){
 const [s,setS]=useState<Status|null>(null),[hidden,setHidden]=useState(false),[installing,setInstalling]=useState(false),[failure,setFailure]=useState('');
 useEffect(()=>{const t=setTimeout(()=>{call('check').then(setS).catch(()=>{});},8000);return()=>clearTimeout(t);},[]);
 useEffect(()=>{if(s?.status!=='downloading')return;const t=setInterval(()=>{call('status').then(setS).catch(()=>{});},800);return()=>clearInterval(t);},[s?.status]);
 if(!s||hidden||!s.latest||!['available','downloading','ready','error'].includes(s.status))return null;
 const v=s.latest.version,pct=s.total?Math.floor(s.done*100/s.total):0;
 const start=async()=>{setFailure('');try{setS(await call('download'));}catch(e){setFailure(String(e).replace(/^Error: (Error invoking remote method '[^']+': )?(Error: )?/,''));}};
 const install=async()=>{setInstalling(true);try{await studio.installUpdate();}catch(e){setInstalling(false);setFailure(String(e).replace(/^Error: (Error invoking remote method '[^']+': )?(Error: )?/,''));}};
 return <aside className="update-banner" role="status" aria-live="polite">
  <div className="update-text">
   <strong>Profoto {v} est disponible</strong>
   <span>{s.status==='downloading'?`Téléchargement… ${pct} % (${mo(s.done)} / ${mo(s.total)})`:s.status==='ready'?'Prête à installer. Profoto se fermera quelques secondes puis se rouvrira ; votre version actuelle reste en secours.':s.status==='error'?`La mise à jour n'a pas pu être téléchargée : ${s.error}`:`Vous avez la version ${s.current}. Téléchargement de ${mo(s.latest.bytes)}.`}</span>
   {s.latest.notes&&s.status==='available'&&<small>{s.latest.notes}</small>}
   {failure&&<small className="update-error">{failure}</small>}
   {s.status==='downloading'&&<progress max={100} value={pct}/>}
  </div>
  <div className="update-actions">
   {(s.status==='available'||s.status==='error')&&<button className="button primary" onClick={start}><Download size={16}/>{s.status==='error'?'Réessayer':'Télécharger'}</button>}
   {s.status==='downloading'&&<Loader2 className="spin" size={18} aria-label="Téléchargement en cours"/>}
   {s.status==='ready'&&<button className="button primary" disabled={installing} onClick={install}><RefreshCw size={16}/>{installing?'Installation…':'Installer et redémarrer'}</button>}
   {!s.latest.required&&s.status!=='downloading'&&<button className="update-close" aria-label="Plus tard" title="Plus tard" onClick={()=>setHidden(true)}><X size={16}/></button>}
  </div>
 </aside>;
}
