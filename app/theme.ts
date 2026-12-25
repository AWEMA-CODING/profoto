export type Mode='sombre'|'clair'|'systeme';
const CLE='profoto.theme',abonnes=new Set<(m:Mode)=>void>();let ecoute=false;
const systeme=()=>typeof matchMedia==='function'?matchMedia('(prefers-color-scheme: light)'):null;
// Lit le réglage mémorisé : toute valeur inconnue ou absente = sombre.
export function lireMode():Mode{try{const v=localStorage.getItem(CLE);return v==='clair'||v==='systeme'?v:'sombre';}catch{return 'sombre';}}
// Pose data-theme="clair" ou retire l'attribut (sombre = rendu d'origine). Branche l'écoute du système une seule fois.
// Au lancement, public/theme-initial.js a déjà posé l'attribut avant le premier affichage ; la fenêtre retient le mode pour son fond.
export function appliquerTheme():void{
 const m=lireMode(),mq=systeme();
 if(!ecoute&&mq){ecoute=true;mq.addEventListener('change',()=>{if(lireMode()==='systeme')appliquerTheme();});}
 const clair=m==='clair'||(m==='systeme'&&!!mq?.matches),h=document.documentElement;
 if(clair)h.dataset.theme='clair';else delete h.dataset.theme;
 window.studio?.theme?.(clair)?.catch(()=>{});
}
export function reglerMode(m:Mode):void{try{if(m==='sombre')localStorage.removeItem(CLE);else localStorage.setItem(CLE,m);}catch{}appliquerTheme();abonnes.forEach(f=>f(m));}
// Abonnement : garde rail et palette synchronisés. Renvoie le désabonnement.
export function suivreMode(f:(m:Mode)=>void):()=>void{abonnes.add(f);return()=>{abonnes.delete(f);};}
