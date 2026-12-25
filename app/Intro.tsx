import React,{useEffect,useRef,useState} from 'react';
import {chronologie,freiner,lancer,lineaire,type Chrono,type Piste} from './introChrono';
import './intro.css';

// Animation d'ouverture (3 s) : l'appareil tourne, flash, plongée dans l'objectif, arrivée dans l'application.
// Toujours passable (clic, Échap), désactivable (« Ne plus afficher », recherche rapide), absente si le système
// demande de réduire les animations ou si un outil de test pilote la fenêtre. Voir docs/design-system.md.
const REGLAGE='profoto.intro',JOUEE='profoto.intro.jouee';
export const introActive=()=>localStorage.getItem(REGLAGE)!=='off';
export const reglerIntro=(active:boolean)=>{if(active)localStorage.removeItem(REGLAGE);else localStorage.setItem(REGLAGE,'off');};
function doitJouer(){
 const reglage=localStorage.getItem(REGLAGE);
 if(reglage==='off'||sessionStorage.getItem(JOUEE)||matchMedia('(prefers-reduced-motion: reduce)').matches)return false; // « réduire les animations » l'emporte toujours
 if(reglage==='force')return true; // tests et démonstrations : joue même sous un outil de test
 return !navigator.webdriver;
}
// Version à plat : la même image, sans 3D. Utilisée si la scène 3D ne peut pas démarrer.
// L'image tourne et grossit autour du centre de l'objectif, placé au milieu de la fenêtre.
const pistesPlat=(image:HTMLImageElement,centre:{x:number;y:number}):Piste[]=>{
 const etat={tourY:0,tourX:0,taille:1},tour=freiner(4);
 const poser=(cle:keyof typeof etat)=>(v:number)=>{etat[cle]=v;image.style.transform=`translate(${-centre.x}%,${-centre.y}%) rotateY(${etat.tourY}deg) rotateX(${etat.tourX}deg) scale(${etat.taille})`;};
 image.style.transformOrigin=centre.x+'% '+centre.y+'%';
 return [[0,1.5,-540,0,tour,poser('tourY')],[0,1.5,14,0,tour,poser('tourX')],[0,1.5,.78,1,tour,poser('taille')],[1.75,.7,1,46,lancer(3),poser('taille')]];
};
export function Intro(){
 // mode : « attente » pendant le chargement, puis « 3d », ou « plat » si la 3D échoue.
 const [visible,setVisible]=useState(doitJouer),[mode,setMode]=useState<'attente'|'3d'|'plat'>('attente');
 const couche=useRef<HTMLDivElement>(null),voile=useRef<HTMLDivElement>(null),toile=useRef<HTMLCanvasElement>(null),dessin=useRef<HTMLImageElement>(null),marque=useRef<HTMLDivElement>(null),eclair=useRef<HTMLDivElement>(null),actions=useRef<HTMLDivElement>(null),chrono=useRef<Chrono|null>(null);
 const passer=()=>{if(chrono.current)chrono.current.finir();else setVisible(false);};
 useEffect(()=>{
  if(!visible)return;
  sessionStorage.setItem(JOUEE,'1');
  let vivant=true,liberer=()=>{};
  // Plein écran le temps de l'animation : la barre de titre disparaît, et ne revient qu'à la fin (ou dès que l'animation est passée).
  const immersion=(active:boolean)=>{window.studio?.immersion?.(active)?.catch(()=>{});};
  immersion(true);
  const avant=document.activeElement as HTMLElement|null;couche.current?.focus(); // le clavier va à la couche, pas à l'application cachée dessous ; il retrouve sa place à la fin
  import('./introScene').then(async({creerScene3d,urlAppareil,CENTRE})=>{
   if(!vivant)return;
   let pistes:Piste[],rendre=()=>{};
   try{const scene=await creerScene3d(toile.current!);if(!vivant){scene.liberer();return;}liberer=scene.liberer;pistes=scene.pistes;rendre=scene.rendre;setMode('3d');}
   catch(e){
    if(!vivant)return;
    console.warn('Intro : scène 3D indisponible, version à plat.',e);
    const url=urlAppareil();liberer=()=>URL.revokeObjectURL(url);dessin.current!.src=url;
    pistes=pistesPlat(dessin.current!,CENTRE);setMode('plat');
   }
   const rayon=Math.hypot(innerWidth,innerHeight)/2*1.04;
   // Autour de la scène, en secondes : le nom apparaît puis s'efface, éclair, puis la couche s'ouvre en rond sur l'application, d'abord floue.
   const m=marque.current!.style,e=eclair.current!.style,a=actions.current!.style,v=voile.current!.style,c=couche.current!.style,douce=freiner(3);
   chrono.current=chronologie(3,[...pistes,
    [.25,.6,0,1,douce,x=>{m.opacity=''+x;}],[.25,.6,14,0,douce,x=>{m.transform='translateY('+x+'px)';}],[1.46,.22,1,0,lancer(2),x=>{m.opacity=''+x;}],
    [1.6,.06,0,1,lineaire,x=>{e.opacity=''+x;}],[1.66,.42,1,0,douce,x=>{e.opacity=''+x;}],
    [2.2,.15,1,0,lineaire,x=>{a.opacity=''+x;}],
    [2.38,0,0,1,lineaire,x=>{v.visibility=x?'visible':'hidden';}],[2.4,.58,10,0,douce,x=>{v.setProperty('--flou',x+'px');}],
    [2.42,.55,0,rayon,douce,x=>{c.setProperty('--trou',x+'px');}],
   ],rendre,()=>{if(vivant)setVisible(false);});
  }).catch(e=>{console.warn('Intro : animation abandonnée.',e);if(vivant)setVisible(false);}); // module introuvable ou erreur imprévue : on ouvre l'application sans animation
  // Pendant l'animation, aucune touche n'atteint l'application : Échap passe, Tab alterne entre la couche et « Ne plus afficher ».
  const touche=(e:KeyboardEvent)=>{e.stopPropagation();if(e.key==='Tab'){e.preventDefault();const bouton=couche.current?.querySelector('button');(document.activeElement===bouton?couche.current:bouton)?.focus();}else if(e.key==='Escape'){e.preventDefault();passer();}};
  window.addEventListener('keydown',touche,true);
  return()=>{vivant=false;immersion(false);window.removeEventListener('keydown',touche,true);chrono.current?.arreter();chrono.current=null;liberer();avant?.focus?.();};
 },[visible]);
 if(!visible)return null;
 return <>
  <div className="intro-voile" ref={voile}/>
  <div className="intro" ref={couche} tabIndex={-1} data-mode={mode} role="dialog" aria-modal="true" aria-label="Animation d’ouverture" onClick={passer}>
   <canvas ref={toile}/>
   <div className="intro-plat"><img ref={dessin} alt=""/></div>
   <div className="intro-marque" ref={marque}><b>Profoto</b><small>LE STUDIO PHOTO</small></div>
   <div className="intro-eclair" ref={eclair}/>
   <div className="intro-actions" ref={actions}><span>Cliquer ou Échap pour passer</span><button onClick={e=>{e.stopPropagation();reglerIntro(false);passer();}}>Ne plus afficher</button></div>
  </div>
 </>;
}
