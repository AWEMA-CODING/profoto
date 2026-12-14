import React,{useEffect,useRef,useState} from 'react';
import {Cloud,CloudUpload,Download,Loader2,LogOut,RefreshCw,ExternalLink} from 'lucide-react';
import {Navigation,Navigate} from './Navigation';
import {Gallery} from './GalleryViews';
import {clientMessage,messageKind,messageSubject} from './clientMessage';
import './online.css';

// Profoto Online (version payante) : le jeton reste dans le processus principal, l'interface n'en voit rien.
type Status={connected:boolean;email:string;baseUrl:string;job:null|{kind:string;id:string;done:number;total:number;finished:boolean}};
type Account={planName:string;active:boolean;paidUntil:number;quotaBytes:number;usedBytes:number;activeGalleries:number;maxActive:number|null;maxDays:number};
const studio=window.studio as typeof window.studio&{openOnlineAccount:(page?:'compte'|'inscription'|'tarifs')=>Promise<void>};
const call=(method:string,params:object={})=>studio.request('online:'+method,params);
const clean=(e:unknown)=>String(e).replace(/^Error: (Error invoking remote method '[^']+': )?(Error: )?/,'');
const size=(b:number)=>b>=1073741824?(b/1073741824).toLocaleString('fr-FR',{maximumFractionDigits:1})+' Go':Math.round(b/1048576)+' Mo';
const day=(t:number)=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
// Codes d'accès des galeries en ligne : en mémoire seulement, comme pour la version gratuite.
const onlineCodes=new Map<string,string>();

export function useOnlineStatus(){
 const [status,setStatus]=useState<Status|null>(null);
 const refresh=async()=>{try{setStatus(await call('status'));}catch{/* service indisponible */}};
 useEffect(()=>{refresh();},[]);
 return {status,refresh};
}

export function OnlineScreen({onNavigate}:{onNavigate:Navigate}){
 const {status,refresh}=useOnlineStatus();
 const [account,setAccount]=useState<Account|null>(null),[form,setForm]=useState({email:'',password:'',baseUrl:''}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{requestAnimationFrame(()=>heading.current?.focus());},[]);
 useEffect(()=>{if(status&&!form.baseUrl)setForm(f=>({...f,baseUrl:status.baseUrl}));if(status?.connected)loadAccount();},[status?.connected]);
 const loadAccount=async()=>{try{setAccount(await call('account'));setError('');}catch(e){setError(clean(e));await refresh();}};
 const login=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');setNotice('');try{const r=await call('login',form);setAccount(r.account);setForm(f=>({...f,password:''}));setNotice('Ce PC est connecté à Profoto Online.');await refresh();}catch(e){setError(clean(e));}finally{setBusy(false);}};
 const logout=async()=>{if(!confirm('Déconnecter ce PC de Profoto Online ? Vos galeries en ligne restent en ligne.'))return;setBusy(true);try{await call('logout');setAccount(null);setNotice('Ce PC est déconnecté.');await refresh();}catch(e){setError(clean(e));}finally{setBusy(false);}};
 const open=async(page:'compte'|'inscription'|'tarifs')=>{setError('');try{await studio.openOnlineAccount(page);}catch(e){setError(clean(e));}};
 const pct=account&&account.quotaBytes?Math.min(100,Math.round(account.usedBytes*100/account.quotaBytes)):0;
 return <div className="home-screen guided-gallery online-screen"><header className="topbar"><Navigation active="online" onNavigate={onNavigate}/><span className={'sharing-state '+(status?.connected?'online':'')}>{status?.connected?'Profoto Online connecté':'Version gratuite'}</span></header><main className="guide-main">
  <section className="guide-heading"><p className="eyebrow">PROFOTO ONLINE</p><h1 ref={heading} tabIndex={-1}>Vos galeries, toujours en ligne.</h1><p>Avec Profoto Online, vos clients choisissent depuis leur téléphone même quand votre PC est éteint, avec un lien qui ne change jamais. La version gratuite reste disponible : galeries servies depuis ce PC, lien temporaire.</p></section>
  {error&&<p className="guide-feedback error" role="alert">{error}</p>}{notice&&<p className="guide-feedback" role="status">{notice}</p>}
  {!status?<p className="hint">Chargement…</p>:status.connected?<section className="online-card">
   <h2><Cloud size={20}/>Connecté : {status.email}</h2>
   {account?<><p>Formule <strong>{account.planName}</strong> — {account.active?'active jusqu’au '+day(account.paidUntil):'inactive : choisissez une formule pour publier en ligne.'}</p>
    {account.active&&<><meter min={0} max={100} low={70} high={90} optimum={0} value={pct} aria-label="Espace utilisé">{pct} %</meter><p className="hint">{size(account.usedBytes)} utilisés sur {size(account.quotaBytes)} · {account.activeGalleries} galerie(s) active(s){account.maxActive?' sur '+account.maxActive:''} · liens jusqu’à {account.maxDays} jours</p></>}</>:<p className="hint">Lecture du compte…</p>}
   <div className="online-actions"><button className="button primary" onClick={()=>open('compte')}><ExternalLink size={15}/>{account?.active?'Gérer mon abonnement':'Choisir une formule'}</button><button className="button secondary" disabled={busy} onClick={loadAccount}><RefreshCw size={15}/>Actualiser</button><button className="quiet" disabled={busy} onClick={logout}><LogOut size={15}/>Déconnecter ce PC</button></div>
   <p className="hint">Serveur : {status.baseUrl}. Pour publier une séance, ouvrez-la dans « Galeries clients » puis « Profoto Online » → « Publier en ligne ».</p>
  </section>:<form className="online-card guide-form" onSubmit={login}>
   <h2>Connecter ce PC à votre compte</h2>
   <div className="guide-two"><label>E-mail<input type="email" required autoComplete="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>Mot de passe<input type="password" required autoComplete="current-password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label></div>
   <details open={!status.baseUrl}><summary>Adresse du serveur</summary><label>Adresse Profoto Online<input type="url" required placeholder="https://galerie.mondomaine.com" value={form.baseUrl} onChange={e=>setForm({...form,baseUrl:e.target.value})}/></label><p className="hint">Fournie par AWEMA. Elle doit commencer par https://.</p></details>
   <div className="online-actions"><button className="button primary" disabled={busy}>{busy?<Loader2 size={15} className="spin"/>:<Cloud size={15}/>}Se connecter</button><button type="button" className="quiet" disabled={!form.baseUrl&&!status.baseUrl} onClick={()=>open('inscription')}>Pas encore de compte ? Créer un compte</button><button type="button" className="quiet" disabled={!form.baseUrl&&!status.baseUrl} onClick={()=>open('tarifs')}>Voir les tarifs</button></div>
   <p className="hint">Votre mot de passe n’est pas enregistré : ce PC garde seulement une clé de connexion dans votre profil Windows.</p>
  </form>}
 </main></div>;
}

// Bloc « Profoto Online » d'une séance : publier, partager le lien permanent, récupérer la sélection, livrer.
export function OnlineGalleryPanel({gallery:g,onChanged,onNavigate,disabled=false}:{gallery:Gallery&{online?:any;finals?:any[]};onChanged:()=>void;onNavigate:Navigate;disabled?:boolean}){
 const {status,refresh}=useOnlineStatus();
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[code,setCode]=useState(onlineCodes.get(g.id)||g.onlineCode||''),[progress,setProgress]=useState('');
 const online=g.online;
 useEffect(()=>{setCode(onlineCodes.get(g.id)||g.onlineCode||'');setError('');setNotice('');},[g.id]);
 const run=async(label:string,method:string,done?:(r:any)=>void)=>{setBusy(label);setError('');setNotice('');const timer=setInterval(async()=>{try{const s:Status=await call('status');if(s.job&&!s.job.finished&&s.job.total)setProgress(s.job.done+' / '+s.job.total);}catch{}},800);try{const r=await call(method,{id:g.id});done?.(r);if(r?.message)setNotice(r.message);onChanged();return r;}catch(e){setError(clean(e));await refresh();return null;}finally{clearInterval(timer);setBusy('');setProgress('');}};
 const keepCode=(c:string)=>{onlineCodes.set(g.id,c);setCode(c);};
 const delivery=!!online?.deliveryUrl;
 const url=delivery?online.deliveryUrl:online?.url;
 const input={kind:messageKind(delivery,online?.selected||0),client:g.client,title:g.title,url:url||'',code,limit:g.limit,selected:online?.selected||0,expires:online?.expires||g.expires,signature:localStorage.getItem('profoto.message.signature')||'',extras:!!g.pricing?.extras,retouch:g.pricing?.retouch,raw:g.pricing?.raw};
 const send=async(channel:'copy'|'whatsapp')=>{setError('');try{const ok=await window.studio.shareClientMessage(channel,messageSubject(input),clientMessage(input,'whatsapp'));if(channel==='copy'&&!ok)throw Error('Le presse-papiers n’a pas confirmé la copie.');setNotice(channel==='copy'?'Message copié (lien permanent + code).':'WhatsApp ouvert avec le message.');}catch(e){setError(clean(e));}};
 const canDeliver=!!online&&!!g.delivered&&!!g.finals?.length&&(!online.delivered||online.delivered<(g.delivered||0));
 const off=disabled||!!busy;
 return <details className="online-panel" open={!!online}><summary><CloudUpload size={16}/>{online?'Profoto Online · '+(delivery?'livraison en ligne':online.locked?'sélection confirmée en ligne':'galerie en ligne'):'Profoto Online · lien permanent, PC éteint possible'}</summary>
  {error&&<p className="guide-feedback error" role="alert">{error}</p>}{notice&&<p className="guide-feedback" role="status">{notice}</p>}
  {!status?null:!status.connected?<><p className="hint">Publiez cette séance sur Profoto Online : le client choisit même quand ce PC est éteint, avec un lien qui ne change jamais.</p><button type="button" className="button secondary" onClick={()=>onNavigate('online')}><Cloud size={15}/>Connecter mon compte Profoto Online</button></>
  :!online?<><p className="hint">Les {g.photos.length} aperçus filigranés seront envoyés (pas les originaux). Le forfait et les prix des photos supplémentaires sont repris tels quels.</p><button type="button" className="button primary" disabled={off||g.locked} onClick={()=>run('Publication…','publish',r=>keepCode(r.code))}>{busy?<Loader2 size={15} className="spin"/>:<CloudUpload size={15}/>}{busy?'Envoi des aperçus '+progress:'Publier en ligne'}</button>{g.locked&&<p className="hint">La sélection de cette séance est déjà confirmée sur ce PC.</p>}</>
  :<>
   <label className="online-link">{delivery?'Lien de livraison permanent':'Lien de sélection permanent'}<input readOnly value={url} onFocus={e=>e.currentTarget.select()}/></label>
   {code?<p className="online-code">Code d’accès : <strong>{code}</strong></p>:<p className="hint">Le code n’est affiché qu’une fois. Créez-en un nouveau si vous ne l’avez plus (l’ancien cessera de fonctionner).</p>}
   <div className="online-actions">
    <button type="button" className="button primary" disabled={off||code.length!==6} onClick={()=>send('copy')}>Copier le message client</button>
    <button type="button" className="button secondary" disabled={off||code.length!==6} onClick={()=>send('whatsapp')}>Envoyer par WhatsApp</button>
    <button type="button" className="quiet" disabled={off} onClick={()=>{if(!code||confirm('Créer un nouveau code ? L’ancien cessera de fonctionner.'))run('Nouveau code…','code',r=>{keepCode(r.code);setNotice('Nouveau code créé.');});}}>{code?'Renouveler le code':'Créer un nouveau code'}</button>
   </div>
   {!delivery&&<div className="online-actions"><button type="button" className="button secondary" disabled={off} onClick={()=>run('Lecture de la sélection…','sync')}>{busy==='Lecture de la sélection…'?<Loader2 size={15} className="spin"/>:<Download size={15}/>}Récupérer la sélection</button><span className="hint">{online.locked?'Confirmée en ligne · les originaux choisis sont copiés dans un sous-dossier, les brutes dans « Brutes ».':(online.selected||0)+' photo(s) choisie(s) en ligne'+(online.checked?' (vérifié le '+new Date(online.checked).toLocaleString('fr-FR')+')':'')}</span></div>}
   {canDeliver&&<div className="online-actions"><button type="button" className="button primary" disabled={off} onClick={()=>run('Envoi de la livraison…','deliver')}>{busy?<Loader2 size={15} className="spin"/>:<CloudUpload size={15}/>}{busy?'Envoi '+progress:'Livrer en ligne ('+g.finals!.length+' photos + ZIP)'}</button></div>}
   {!delivery&&g.locked&&!g.delivered&&<p className="hint">Après vos retouches, préparez la livraison sur ce PC (« photos finales ») : le bouton « Livrer en ligne » apparaîtra ici.</p>}
   <details className="online-more"><summary>Plus d’options en ligne</summary><div className="online-actions"><button type="button" className="quiet" disabled={off||!!g.delivered} onClick={()=>run('Mise à jour…','offer',()=>setNotice('Forfait et prix mis à jour en ligne.'))}>Renvoyer le forfait et les prix</button><button type="button" className="quiet danger-text" disabled={off} onClick={()=>{if(confirm('Retirer cette séance de Profoto Online ? Le lien permanent cessera de fonctionner et l’espace sera libéré. La séance reste sur ce PC.'))run('Retrait…','unpublish');}}>Retirer de Profoto Online</button></div></details>
  </>}
  {busy&&<p className="guide-busy" role="status">{busy} {progress}</p>}
 </details>;
}
