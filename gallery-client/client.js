const base=location.pathname.replace(/\/$/,''),$=id=>document.getElementById(id);let state,busy=false,onlySelected=false,zoomIndex=-1;
// Animation d'ouverture : une fois par visite, passable au toucher ou au clavier ; jamais si le système demande de réduire
// les animations, ni sous un outil de test. localStorage profoto.intro = force la rejoue à chaque chargement (démonstration).
(()=>{const layer=$('intro'),root=document.documentElement;if(!layer)return;let seen=false,forced=false;try{forced=localStorage.getItem('profoto.intro')==='force';seen=sessionStorage.getItem('profoto.intro.jouee')==='1';}catch{}
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||(!forced&&(seen||navigator.webdriver))){layer.remove();return;}
 try{sessionStorage.setItem('profoto.intro.jouee','1');}catch{}
 const end=()=>{layer.remove();root.classList.remove('intro-play');removeEventListener('keydown',end,true);};
 layer.addEventListener('animationend',e=>{if(e.target===layer)end();});layer.addEventListener('click',end);addEventListener('keydown',end,true);
 root.classList.add('intro-play');setTimeout(end,parseFloat(getComputedStyle(layer).getPropertyValue('--intro'))*1000+2500);})(); // filet de sécurité large : la première image peut tarder, la fin normale est animationend
const message=text=>{$('message').textContent=text;};
const money=n=>Math.round(n).toLocaleString('fr-FR').replace(/ | /g,' ')+' F';
const plural=(n,word)=>n+' '+word+(n>1?'s':'');
// Same rule as the server: the package covers retouched photos first, then raw ones.
function quote(){const pr=state.pricing||{extras:false,retouch:0,raw:0},sel=state.selected,modes=state.modes||{},raw=sel.filter(id=>modes[id]==='raw').length,retouch=sel.length-raw,extraRetouch=Math.max(0,retouch-state.limit),extraRaw=Math.max(0,raw-Math.max(0,state.limit-retouch));return {total:sel.length,retouch,raw,included:Math.min(state.limit,sel.length),extraRetouch,extraRaw,amount:pr.extras?extraRetouch*pr.retouch+extraRaw*pr.raw:0,pr};}
const extras=()=>!!state.pricing?.extras;
const canAdd=()=>extras()||state.selected.length<state.limit;
async function api(action,data){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const r=await fetch(base+'/'+action,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,signal:controller.signal});let b;try{b=await r.json();}catch{throw Error('Connexion indisponible. Réessayez dans quelques instants.');}if(!r.ok){const e=Error(b.error||'Une erreur est survenue.');e.status=r.status;throw e;}return b;}catch(error){if(error.name==='AbortError')throw Error('La connexion prend trop de temps. Réessayez.');if(error instanceof TypeError)throw Error('Connexion interrompue. Vos choix déjà enregistrés sont conservés.');throw error;}finally{clearTimeout(timer);}}
async function load(){try{state=await api('state');state.modes=state.modes||{};$('login').hidden=true;$('gallery').hidden=false;document.title=state.title+' · Profoto';render();return true;}catch(e){if(e.status!==401||state)message(e.name==='AbortError'?'La connexion prend trop de temps. Réessayez.':e.message);if(e.status===401){$('login').hidden=false;$('gallery').hidden=true;}return false;}}
async function save(selected,modes,done){busy=true;render();const before={selected:state.selected,modes:state.modes};state.selected=selected;state.modes=modes;render();try{await api('selection',{selected,modes});message(done);}catch(e){state.selected=before.selected;state.modes=before.modes;message(e.message);}finally{busy=false;render();}}
async function toggle(id){if(busy||state.locked||state.delivery)return;const chosen=state.selected.includes(id);if(!chosen&&!canAdd()){message('Votre forfait permet '+state.limit+' photos au maximum.');return;}const modes={...state.modes};if(chosen)delete modes[id];const selected=chosen?state.selected.filter(x=>x!==id):[...state.selected,id];
 let done='Sélection enregistrée.';if(!chosen&&extras()&&selected.length===state.limit+1)done='Vous dépassez votre forfait : les photos suivantes sont en supplément (voir le total en bas).';
 await save(selected,modes,done);if(!$('zoom').open)document.querySelector('button[data-choice="'+id+'"]')?.focus({preventScroll:true});}
async function setMode(id,mode){if(busy||state.locked||!state.selected.includes(id)||(state.modes[id]||'retouch')===mode)return;const modes={...state.modes};if(mode==='raw')modes[id]='raw';else delete modes[id];await save(state.selected,modes,mode==='raw'?'Photo marquée « brute » : livrée sans retouche.':'Photo marquée « retouchée ».');}
function modeSwitch(id){const wrap=document.createElement('div');wrap.className='mode';wrap.setAttribute('role','group');wrap.setAttribute('aria-label','Type de livraison');const current=state.modes[id]==='raw'?'raw':'retouch';
 for(const [value,label] of [['retouch','Retouchée'],['raw','Brute']]){const b=document.createElement('button');b.type='button';b.className='mode-'+value;b.textContent=label;b.setAttribute('aria-pressed',current===value);b.disabled=busy||state.locked;b.title=value==='raw'?'Fichier original, sans retouche'+(extras()?' · '+money(state.pricing.raw)+' hors forfait':''):'Photo retouchée par le photographe'+(extras()?' · '+money(state.pricing.retouch)+' hors forfait':'');b.onclick=e=>{e.stopPropagation();setMode(id,value);};wrap.append(b);}
 return wrap;}
function showZoom(index){zoomIndex=index;const p=state.photos[index];if(!p)return;const chosen=state.selected.includes(p.id);const large=$('large');large.src=base+'/preview/'+p.id;large.alt=p.name;large.dataset.quality='apercu';if(state.delivery){const full=new Image(),url=base+'/full/'+p.id;full.onload=()=>{if(zoomIndex===index){large.src=url;large.dataset.quality='originale';$('zoom-quality').textContent='Qualité originale';}};full.onerror=()=>{if(zoomIndex===index)$('zoom-quality').textContent='Aperçu (le fichier original reste disponible avec « Télécharger »)';};full.src=url;}$('zoom-quality').hidden=!state.delivery;$('zoom-quality').textContent=state.delivery?'Chargement de la qualité originale…':'';$('zoom-download').hidden=!state.delivery;if(state.delivery)$('zoom-download').href=base+'/download/'+p.id;$('zoom-name').textContent=p.name;$('zoom-counter').textContent=(index+1)+' / '+state.photos.length;$('previous').disabled=index===0;$('next').disabled=index===state.photos.length-1;$('zoom-select').hidden=state.delivery;$('zoom-select').textContent=chosen?'✓ Photo sélectionnée':'Sélectionner cette photo';$('zoom-select').disabled=state.locked||busy||(!chosen&&!canAdd());$('zoom-mode').replaceChildren(...(chosen&&!state.delivery?[modeSwitch(p.id)]:[]));if(!$('zoom').open)$('zoom').showModal();}
function renderOffer(){const o=$('offer');if(state.delivery){o.hidden=true;return;}o.hidden=false;const pr=state.pricing||{};
 $('offer-included').textContent=plural(state.limit,'photo')+' incluse'+(state.limit>1?'s':'');
 $('offer-extra').hidden=!pr.extras;$('price-retouch').textContent=money(pr.retouch||0);$('price-raw').textContent=money(pr.raw||0);
 $('offer-note').textContent=pr.extras?'Pour chaque photo choisie, indiquez « Retouchée » ou « Brute ». Les photos incluses couvrent d’abord les retouchées.':'Vous pouvez choisir jusqu’à '+plural(state.limit,'photo')+'.';}
function renderSummary(){const q=quote(),pr=q.pr;
 if(state.delivery){$('counter').textContent=plural(state.photos.length,'photo finale');$('summary-extra').textContent='';$('quote-toggle').hidden=true;$('quote').hidden=true;return;}
 $('counter').textContent=q.total+(extras()?' choisie'+(q.total>1?'s':'')+' · '+q.included+' / '+state.limit+' incluse'+(state.limit>1?'s':''):' / '+state.limit+' sélectionnées');
 const over=q.extraRetouch+q.extraRaw;$('summary-extra').textContent=extras()?(over?'+ '+plural(over,'photo')+' en supplément · '+money(q.amount):'Aucun supplément'):'';$('summary-extra').classList.toggle('due',q.amount>0);
 $('quote-toggle').hidden=!extras()||!q.total;
 $('q-retouch').textContent=q.retouch;$('q-raw').textContent=q.raw;$('q-included').textContent=q.included+' / '+state.limit;
 $('q-extra-retouch').textContent=q.extraRetouch+' × '+money(pr.retouch);$('q-extra-retouch-total').textContent=money(q.extraRetouch*pr.retouch);
 $('q-extra-raw').textContent=q.extraRaw+' × '+money(pr.raw);$('q-extra-raw-total').textContent=money(q.extraRaw*pr.raw);
 $('q-total').textContent=money(q.amount);}
// Une image par photo, réutilisée à chaque affichage : déplacée dans la nouvelle grille, elle n'est pas retéléchargée.
const images=new Map();
function gridImage(p){let img=images.get(p.id);if(!img){img=document.createElement('img');img.loading='lazy';img.decoding='async';img.alt=p.name;
 img.onerror=()=>{if(!img.dataset.repli){img.dataset.repli='1';img.src=base+'/preview/'+p.id;}};img.src=base+'/thumb/'+p.id;images.set(p.id,img);}return img;}
function render(){
 $('title').textContent=state.title;$('client').textContent=state.client;
 $('instructions').textContent=state.delivery?'Vos photos finales sont prêtes. Téléchargez-les à l’unité ou toutes ensemble.':state.locked?'Votre sélection est confirmée. Votre photographe peut commencer les retouches.':'Choisissez vos images favorites, puis confirmez votre sélection.';
 renderOffer();renderSummary();
 $('confirm').hidden=state.delivery||state.locked;$('confirm').disabled=busy||!state.selected.length;$('zip').hidden=!state.delivery;$('zip').href=base+'/zip';$('filter-selected').hidden=state.delivery;$('filter-selected').setAttribute('aria-pressed',onlySelected);$('filter-selected').textContent=onlySelected?'Voir toutes les photos':'Voir ma sélection';
 $('cover-wrap').hidden=!state.photos.length;if(state.photos[0]){const url=base+'/preview/'+state.photos[0].id;if($('cover').getAttribute('src')!==url)$('cover').src=url;}
 $('grid').replaceChildren();for(const [index,p] of state.photos.entries()){if(onlySelected&&!state.selected.includes(p.id))continue;
 const chosen=state.selected.includes(p.id),raw=state.modes[p.id]==='raw',card=document.createElement('article');card.className='photo'+(chosen?' chosen'+(raw?' raw':''):'');
 const image=document.createElement('button');image.className='image';image.setAttribute('aria-label','Agrandir '+p.name);image.append(gridImage(p));
 if(chosen&&!state.delivery){const tag=document.createElement('span');tag.className='tag';tag.textContent=raw?'Brute':'Retouchée';image.append(tag);}
 image.onclick=()=>showZoom(index);card.append(image);
 const details=document.createElement('div');details.className='details';const label=document.createElement('span');label.textContent=p.name;details.append(label);
 if(state.delivery){const a=document.createElement('a');a.className='download';a.textContent='Télécharger';a.href=base+'/download/'+p.id;details.append(a);}
 else{const b=document.createElement('button');b.textContent=chosen?'✓ Sélectionnée':'Sélectionner';b.dataset.choice=p.id;b.setAttribute('aria-pressed',chosen);b.disabled=state.locked||busy||(!chosen&&!canAdd());b.onclick=()=>toggle(p.id);details.append(b);}card.append(details);
 if(chosen&&!state.delivery)card.append(modeSwitch(p.id));
 $('grid').append(card);
 }
 if($('zoom').open&&zoomIndex>=0)showZoom(zoomIndex);
}
$('auth').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('auth',{code:$('code').value});if(await load())message('');}catch(e){message(e.name==='AbortError'?'La connexion prend trop de temps. Réessayez.':e.message);}finally{b.disabled=false;}};
$('confirm').onclick=async()=>{const q=quote();const cost=extras()?'\n\n'+plural(q.total,'photo')+' : '+plural(q.retouch,'retouchée')+', '+plural(q.raw,'brute')+'.\nSupplément à régler : '+money(q.amount)+'.':'';if(!window.confirm('Confirmer votre sélection ? Elle sera transmise au photographe et ne pourra plus être modifiée.'+cost))return;busy=true;render();try{await api('selection',{selected:state.selected,modes:state.modes,confirm:true});await load();message('Votre choix a été transmis au photographe.'+(q.amount?' Supplément : '+money(q.amount)+'.':''));}catch(e){message(e.message);}finally{busy=false;render();}};
$('quote-toggle').onclick=()=>{const open=$('quote').hidden;$('quote').hidden=!open;$('quote-toggle').setAttribute('aria-expanded',open);$('quote-toggle').textContent=open?'Masquer le détail':'Voir le détail';};
$('filter-selected').onclick=()=>{onlySelected=!onlySelected;render();};$('close').onclick=()=>$('zoom').close();$('zoom').addEventListener('close',()=>zoomIndex=-1);$('previous').onclick=()=>showZoom(Math.max(0,zoomIndex-1));$('next').onclick=()=>showZoom(Math.min(state.photos.length-1,zoomIndex+1));$('zoom-select').onclick=()=>{if(state.photos[zoomIndex])toggle(state.photos[zoomIndex].id);};$('zoom').addEventListener('keydown',e=>{if(e.key==='ArrowLeft'&&zoomIndex>0){e.preventDefault();showZoom(zoomIndex-1);}if(e.key==='ArrowRight'&&zoomIndex<state.photos.length-1){e.preventDefault();showZoom(zoomIndex+1);}});load();
// Mode clair/sombre choisi par le visiteur : sombre par défaut, choix mémorisé si le navigateur le permet (sinon valable pour la visite).
(()=>{const root=document.documentElement,btn=document.getElementById('theme'),KEY='profoto.theme';const set=light=>{if(light)root.dataset.theme='clair';else delete root.dataset.theme;btn.setAttribute('aria-pressed',light);};
 let saved=null;try{saved=localStorage.getItem(KEY);}catch{}set(saved==='clair');
 btn.onclick=()=>{const light=root.dataset.theme!=='clair';set(light);try{if(light)localStorage.setItem(KEY,'clair');else localStorage.removeItem(KEY);}catch{}};})();
